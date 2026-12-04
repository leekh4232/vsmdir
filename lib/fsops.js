// 파일 시스템 작업 (vscode API에 의존하지 않는 부분)
const fs = require('fs');
const fsp = fs.promises;
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');

const isWin = process.platform === 'win32';
const isMac = process.platform === 'darwin';

function run(cmd, args, opts = {}) {
  return new Promise((resolve, reject) =>
    execFile(cmd, args, { windowsHide: true, maxBuffer: 64 << 20, ...opts }, (err, out, errOut) =>
      err ? reject(new Error(String(errOut || err.message).trim())) : resolve(String(out))));
}

// Windows의 기본 tar.exe(bsdtar)는 zip을 만들고 풀 수 있다. Git의 GNU tar가 PATH에 먼저 있어도 이것을 쓴다
const TAR = isWin ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe') : 'tar';
const ARCHIVE_EXT = ['.zip', '.tar', '.gz', '.tgz', '.bz2', '.xz', '.7z', '.rar'];
const isArchive = name => ARCHIVE_EXT.includes(path.extname(name).toLowerCase());

const norm = p => (isWin || isMac ? path.resolve(p).toLowerCase() : path.resolve(p));
const samePath = (a, b) => norm(a) === norm(b);
function isInside(child, parent) {
  const rel = path.relative(norm(parent), norm(child));
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

async function list(dir) {
  const names = await fsp.readdir(dir);
  const { hidden, system } = await attrSets(dir, names);
  const entries = await Promise.all(names.map(async name => {
    const flags = { hidden: hidden.has(name), system: system.has(name) };
    try {
      const st = await fsp.stat(path.join(dir, name));
      // ro: 읽기 전용 파일 (Windows 읽기 전용 속성도 쓰기 권한 없음으로 나타남)
      return { name, isDir: st.isDirectory(), size: st.size, mtime: st.mtimeMs, ctime: st.birthtimeMs, ro: st.isFile() && !(st.mode & 0o200), ...flags };
    } catch {
      return { name, isDir: false, size: 0, mtime: 0, ...flags };   // 사용 중인 시스템 파일 등
    }
  }));
  const parent = path.dirname(dir);
  return { path: dir, parent: parent !== dir ? parent : null, entries };
}

// 폴더 안에서 숨김(h)·시스템(s) 속성이 있는 이름들
function dirAttr(dir, flag) {
  // cmd /u 는 내부 명령 출력을 UTF-16으로 내보내 한글 이름이 깨지지 않는다
  return new Promise(res => execFile('cmd', ['/d', '/u', '/c', 'dir', '/a:' + flag, '/b', path.resolve(dir)],
    { windowsHide: true, encoding: 'utf16le' }, (e, out) => res(new Set(e ? [] : String(out).split(/\r?\n/).filter(Boolean)))));
}
// Windows가 아니면 '.'으로 시작하는 이름을 숨김으로 본다 (시스템 속성은 없음)
async function attrSets(dir, names) {
  if (!isWin) return { hidden: new Set(names.filter(n => n.startsWith('.'))), system: new Set() };
  const [hidden, system] = await Promise.all([dirAttr(dir, 'h'), dirAttr(dir, 's')]);
  return { hidden, system };
}

// 폴더 트리·경로 드롭다운에 쓸 하위 폴더. 연결(심볼릭 링크·정션)은 탐색기·Finder처럼 뺀다
async function subdirs(dir) {
  const ents = await fsp.readdir(dir, { withFileTypes: true });
  const names = ents.filter(e => e.isDirectory() && !e.isSymbolicLink()).map(e => e.name);
  const { hidden, system } = await attrSets(dir, names);
  return names.sort((a, b) => a.localeCompare(b, 'ko', { sensitivity: 'base', numeric: true }))
    .map(name => ({ name, hidden: hidden.has(name), system: system.has(name) }));
}

// 사이드바 트리에 쓸 하위 항목: 폴더 먼저, 그다음 파일. 연결은 subdirs 처럼 뺀다
async function children(dir) {
  const ents = (await fsp.readdir(dir, { withFileTypes: true })).filter(e => e.isDirectory() || e.isFile());
  const { hidden, system } = await attrSets(dir, ents.map(e => e.name));
  return ents.map(e => ({ name: e.name, isDir: e.isDirectory(), hidden: hidden.has(e.name), system: system.has(e.name) }))
    .sort((a, b) => b.isDir - a.isDir || a.name.localeCompare(b.name, 'ko', { sensitivity: 'base', numeric: true }));
}

function drives() {
  if (isWin) {
    const out = [];
    for (let c = 65; c <= 90; c++) {
      const d = String.fromCharCode(c) + ':\\';
      try { fs.accessSync(d); out.push(d); } catch { /* 없는 드라이브 */ }
    }
    return out;
  }
  const out = ['/', os.homedir()];
  if (isMac) {
    try { for (const v of fs.readdirSync('/Volumes')) out.push('/Volumes/' + v); } catch { /* 무시 */ }
  }
  return out;
}

// 같은 폴더에 복사할 때 붙일 이름 (Windows: "이름 - 복사본", Mac: "이름 복사본")
function uniqueCopyName(dir, name) {
  const ext = path.extname(name), base = name.slice(0, name.length - ext.length);
  for (let n = 1; ; n++) {
    const tag = isWin ? (n === 1 ? ' - 복사본' : ` - 복사본 (${n})`) : (n === 1 ? ' 복사본' : ` 복사본 ${n}`);
    const cand = base + tag + ext;
    if (!fs.existsSync(path.join(dir, cand))) return cand;
  }
}

// 복사·이동. ask(name)은 'overwrite'|'skip'|'overwriteAll'|'skipAll'|'cancel' 을 돌려준다
// log 를 주면 옮긴 항목마다 { src, dest, merged, replaced } 를 넣는다 (실행 취소용)
async function transfer(srcs, destDir, move, ask, report, token, log) {
  let policy = null, done = 0;
  for (const src of srcs) {
    if (token && token.isCancellationRequested) break;
    const name = path.basename(src);
    report(name, done, srcs.length);
    let dest = path.join(destDir, name);
    if (samePath(path.dirname(src), destDir)) {
      if (move) { done++; continue; }
      dest = path.join(destDir, uniqueCopyName(destDir, name));
    } else if (isInside(destDir, src)) {
      throw new Error(`'${name}'을(를) 자기 안쪽 폴더로 ${move ? '옮길' : '복사할'} 수 없습니다`);
    }
    const srcIsDir = (await fsp.stat(src)).isDirectory();
    let merge = false, replaced = false;
    if (fs.existsSync(dest)) {
      let ans = policy || await ask(name);
      if (ans === 'cancel') break;
      if (ans === 'overwriteAll' || ans === 'skipAll') { policy = ans; }
      if (ans === 'skip' || ans === 'skipAll') { done++; continue; }
      const destIsDir = (await fsp.stat(dest)).isDirectory();
      if (srcIsDir && destIsDir) merge = true;            // 폴더끼리는 탐색기처럼 합친다
      else { await fsp.rm(dest, { recursive: true, force: true }); replaced = true; }
    }
    if (!move) {
      await fsp.cp(src, dest, { recursive: true, force: true, preserveTimestamps: true });
    } else if (merge) {
      await fsp.cp(src, dest, { recursive: true, force: true, preserveTimestamps: true });
      await fsp.rm(src, { recursive: true, force: true });
    } else {
      try { await fsp.rename(src, dest); }
      catch (e) {
        if (e.code !== 'EXDEV' && e.code !== 'EPERM') throw e;   // 다른 드라이브로 옮길 때
        await fsp.cp(src, dest, { recursive: true, force: true, preserveTimestamps: true });
        await fsp.rm(src, { recursive: true, force: true });
      }
    }
    if (log) log.push({ src, dest, merged: merge, replaced });
    done++;
  }
  return done;
}

// ---------- 속성 ----------
async function getAttrs(p) {
  if (isWin) {
    const line = (await run('attrib', [p])).split(/\r?\n/)[0];
    const idx = line.toLowerCase().indexOf(p.toLowerCase().slice(0, 2));
    return (idx > 0 ? line.slice(0, idx) : '').replace(/\s/g, '').split('');
  }
  const st = await fsp.stat(p);
  const out = [];
  if (!(st.mode & 0o200)) out.push('R');
  if (isMac) {
    const flags = parseInt(await run('stat', ['-f', '%f', p]), 10);
    if (flags & 0x8000) out.push('H');
  }
  return out;
}

async function setAttrs(p, on) {
  if (isWin) {
    // 숨김·시스템 파일은 네 속성을 함께 지정해야 attrib가 거부하지 않는다
    await run('attrib', [...['R', 'H', 'S', 'A'].map(k => (on.includes(k) ? '+' : '-') + k), p]);
    return;
  }
  const st = await fsp.stat(p);
  await fsp.chmod(p, on.includes('R') ? st.mode & ~0o222 : st.mode | 0o200);
  if (isMac) await run('chflags', [on.includes('H') ? 'hidden' : 'nohidden', p]);
}

// ---------- 압축 ----------
async function compress(cwd, names, outPath) {
  // 한글 이름이 Mac 등 다른 환경에서 깨지지 않도록 zip 안 파일 이름을 UTF-8로 저장한다
  const utf8 = outPath.toLowerCase().endsWith('.zip') ? ['--options', 'zip:hdrcharset=UTF-8'] : [];
  await run(TAR, ['-a', '-c', '-f', outPath, ...utf8, '-C', cwd, ...names]);
}

async function extract(archive, dest) {
  await fsp.mkdir(dest, { recursive: true });
  await run(TAR, ['-x', '-f', archive, '-C', dest]);
}

// ---------- 찾기 ----------
const SKIP = new Set(['node_modules', '.git', '$recycle.bin', 'system volume information', 'winsxs']);

function toMatcher(pattern) {
  const p = pattern.trim();
  if (!/[*?]/.test(p)) return n => n.toLowerCase().includes(p.toLowerCase());
  const re = new RegExp('^' + p.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$', 'i');
  return n => re.test(n);
}

// 너비 우선으로 폴더를 돌며 onBatch를 부른다. 위쪽 폴더가 먼저 나온다
async function walk(root, token, onEntry, limit) {
  const queue = [root];
  let count = 0;
  while (queue.length) {
    if (token.isCancellationRequested || count >= limit) return;
    const dir = queue.shift();
    let ents;
    try { ents = await fsp.readdir(dir, { withFileTypes: true }); } catch { continue; }
    for (const e of ents) {
      const full = path.join(dir, e.name);
      const isDir = e.isDirectory();
      if (onEntry(e.name, full, dir, isDir)) count++;
      if (isDir && !SKIP.has(e.name.toLowerCase()) && !e.name.startsWith('.')) queue.push(full);
    }
  }
}

async function findFiles(root, pattern, token, onFound, limit = 2000) {
  const match = toMatcher(pattern);
  await walk(root, token, (name, full, dir, isDir) => {
    if (!match(name)) return false;
    onFound({ name, dir, full, isDir });
    return true;
  }, limit);
}

async function scanDirs(root, token, onFound, limit = 30000) {
  await walk(root, token, (name, full, dir, isDir) => {
    if (!isDir) return false;
    onFound(full);
    return true;
  }, limit);
}

async function folderSize(p, token, limit = 200000) {
  let size = 0, files = 0, dirs = 0;
  const queue = [p];
  while (queue.length && files < limit && !token.isCancellationRequested) {
    const dir = queue.shift();
    let ents;
    try { ents = await fsp.readdir(dir, { withFileTypes: true }); } catch { continue; }
    for (const e of ents) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) { dirs++; queue.push(full); }
      else { files++; try { size += (await fsp.stat(full)).size; } catch { /* 무시 */ } }
    }
  }
  return { size, files, dirs, partial: queue.length > 0 };
}

// ---------- 운영체제 클립보드 (탐색기·Finder와 파일 주고받기) ----------
// 경로는 환경 변수로 넘겨 따옴표·한글 문제를 피한다
const PS = ['-NoProfile', '-NonInteractive', '-Command'];
const JXA_SET = `ObjC.import('AppKit');
const paths = JSON.parse($.NSProcessInfo.processInfo.environment.objectForKey('VSMDIR_PATHS').js);
const pb = $.NSPasteboard.generalPasteboard; pb.clearContents;
const arr = $.NSMutableArray.alloc.init;
paths.forEach(p => arr.addObject($.NSURL.fileURLWithPath(p)));
pb.writeObjects(arr);`;
const JXA_GET = `ObjC.import('AppKit');
const urls = $.NSPasteboard.generalPasteboard.readObjectsForClassesOptions($([$.NSURL]), $({}));
const out = []; if (urls) for (let i = 0; i < urls.count; i++) { const u = urls.objectAtIndex(i); if (u.isFileURL) out.push(u.path.js); }
out.join('\\n');`;

// Mac: 파일을 열 수 있는 앱 경로들. 첫 번째가 기본 앱 (macOS 12 이상)
const JXA_APPS = `ObjC.import('AppKit');
const url = $.NSURL.fileURLWithPath($.NSProcessInfo.processInfo.environment.objectForKey('VSMDIR_FILE').js);
const ws = $.NSWorkspace.sharedWorkspace, out = [];
const def = ws.URLForApplicationToOpenURL(url); if (def && !def.isNil()) out.push(def.path.js);
const all = ws.URLsForApplicationsToOpenURL(url);
if (all) for (let i = 0; i < all.count; i++) { const p = all.objectAtIndex(i).path.js; if (!out.includes(p)) out.push(p); }
out.join('\\n');`;
async function appsFor(file) {
  const out = await run('osascript', ['-l', 'JavaScript', '-e', JXA_APPS], { env: { ...process.env, VSMDIR_FILE: file } });
  return out.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
}

async function setClipboardFiles(paths) {
  const env = { ...process.env, VSMDIR_PATHS: JSON.stringify(paths) };
  if (isWin) await run('powershell', [...PS, 'Set-Clipboard -LiteralPath ($env:VSMDIR_PATHS | ConvertFrom-Json)'], { env });
  else if (isMac) await run('osascript', ['-l', 'JavaScript', '-e', JXA_SET], { env });
}

async function getClipboardFiles() {
  let out = '';
  if (isWin) out = await run('powershell', [...PS, '[Console]::OutputEncoding = [Text.Encoding]::UTF8; Get-Clipboard -Format FileDropList | ForEach-Object { $_.FullName }']);
  else if (isMac) out = await run('osascript', ['-l', 'JavaScript', '-e', JXA_GET]);
  return out.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
}

// 같은 드라이브(볼륨)인지. 끌어다 놓을 때 탐색기처럼 같으면 이동, 다르면 복사한다
function sameVolume(a, b) {
  if (isWin) return path.parse(a).root.toLowerCase() === path.parse(b).root.toLowerCase();
  try { return fs.statSync(a).dev === fs.statSync(b).dev; } catch { return false; }
}

module.exports = {
  setClipboardFiles, getClipboardFiles, sameVolume, appsFor,
  isWin, isMac, isArchive, samePath, list, subdirs, children, drives, transfer, getAttrs, setAttrs,
  compress, extract, findFiles, scanDirs, folderSize, uniqueCopyName,
};
