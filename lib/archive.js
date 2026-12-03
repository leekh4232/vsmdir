// 압축 파일 안을 폴더처럼 탐색한다 (zip, tar, tgz·tar.gz, 7z·rar).
// 7z·rar 는 직접 읽지 않고 운영체제의 bsdtar(Windows tar.exe, macOS tar)로 임시 폴더에 통째로 풀어 그 폴더를 읽는다
// 경로는 "압축파일경로 + 구분자 + 안쪽 경로" 꼴의 가상 경로를 쓴다. 예: C:\a\b.zip\docs\c.txt
// tar.exe 목록 출력은 운영체제 코드 페이지·지역 형식에 따라 달라서, 목록과 꺼내기를 직접 읽어 처리한다
const fs = require('fs');
const fsp = fs.promises;
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const ops = require('./fsops');

const kindOf = f => (/\.zip$/i.test(f) ? 'zip' : /\.tar$/i.test(f) ? 'tar' : /\.(tgz|tar\.gz)$/i.test(f) ? 'tgz' : /\.(7z|rar)$/i.test(f) ? 'ext' : null);
const canBrowse = f => !!kindOf(f);
const TGZ_MAX = 512 * 1024 * 1024;     // tgz 는 통째로 풀어 읽으므로 크기를 제한한다
const EXT_MAX = 2 * 1024 * 1024 * 1024; // 7z·rar 는 임시 폴더에 통째로 풀므로 크기를 제한한다

// 가상 경로를 { file: 압축 파일, inner: 'docs/c.txt' } 로 나눈다. 압축 파일 안이 아니면 null
function split(p) {
  let cur = path.resolve(p);
  const rest = [];
  for (;;) {
    let st = null;
    try { st = fs.statSync(cur); } catch { /* 없는 경로: 압축 파일 안일 수 있다 */ }
    if (st) {
      if (st.isFile() && canBrowse(cur)) return { file: cur, inner: rest.reverse().join('/') };
      return null;
    }
    const up = path.dirname(cur);
    if (up === cur) return null;
    rest.push(path.basename(cur));
    cur = up;
  }
}
const inside = p => !!split(p);

// 파일 이름 해독: UTF-8 표시가 없고 UTF-8로 읽히지 않으면 한국어 Windows 압축(CP949)으로 본다
function decodeName(buf, utf8) {
  const s = buf.toString('utf8');
  if (utf8 || !s.includes('\uFFFD')) return s;
  try { return new TextDecoder('euc-kr').decode(buf); } catch { return buf.toString('latin1'); }
}

// ---------- zip ----------
async function readZip(file) {
  const fh = await fsp.open(file, 'r');
  try {
    const { size } = await fh.stat();
    const tailLen = Math.min(size, 65557 + 22);
    const tail = Buffer.alloc(tailLen);
    await fh.read(tail, 0, tailLen, size - tailLen);
    let eocd = -1;
    for (let i = tailLen - 22; i >= 0; i--) if (tail.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new Error('zip 형식이 아닙니다');
    let count = tail.readUInt16LE(eocd + 10), cdSize = tail.readUInt32LE(eocd + 12), cdOff = tail.readUInt32LE(eocd + 16);
    // ZIP64: 항목 수나 위치가 넘치면 ZIP64 끝 레코드에서 읽는다
    if (eocd >= 20 && tail.readUInt32LE(eocd - 20) === 0x07064b50) {
      const z64 = Number(tail.readBigUInt64LE(eocd - 20 + 8));
      const b = Buffer.alloc(56);
      await fh.read(b, 0, 56, z64);
      if (b.readUInt32LE(0) === 0x06064b50) {
        count = Number(b.readBigUInt64LE(32)); cdSize = Number(b.readBigUInt64LE(40)); cdOff = Number(b.readBigUInt64LE(48));
      }
    }
    const cd = Buffer.alloc(cdSize);
    await fh.read(cd, 0, cdSize, cdOff);
    const out = [];
    let o = 0;
    for (let n = 0; n < count && o + 46 <= cd.length && cd.readUInt32LE(o) === 0x02014b50; n++) {
      const flags = cd.readUInt16LE(o + 8), method = cd.readUInt16LE(o + 10);
      const dtime = cd.readUInt16LE(o + 12), ddate = cd.readUInt16LE(o + 14);
      let csize = cd.readUInt32LE(o + 20), usize = cd.readUInt32LE(o + 24);
      const nlen = cd.readUInt16LE(o + 28), xlen = cd.readUInt16LE(o + 30), clen = cd.readUInt16LE(o + 32);
      let lho = cd.readUInt32LE(o + 42);
      const name = decodeName(cd.subarray(o + 46, o + 46 + nlen), flags & 0x800);
      let mtime = new Date(1980 + (ddate >> 9), ((ddate >> 5) & 15) - 1, ddate & 31, dtime >> 11, (dtime >> 5) & 63, (dtime & 31) * 2).getTime();
      // 덧붙임 필드: ZIP64 크기·위치, 확장 시각
      for (let x = o + 46 + nlen, end = x + xlen; x + 4 <= end;) {
        const id = cd.readUInt16LE(x), len = cd.readUInt16LE(x + 2);
        let v = x + 4;
        if (id === 0x0001) {
          if (usize === 0xffffffff) { usize = Number(cd.readBigUInt64LE(v)); v += 8; }
          if (csize === 0xffffffff) { csize = Number(cd.readBigUInt64LE(v)); v += 8; }
          if (lho === 0xffffffff) { lho = Number(cd.readBigUInt64LE(v)); }
        } else if (id === 0x5455 && len >= 5 && (cd[v] & 1)) {
          mtime = cd.readUInt32LE(v + 1) * 1000;
        }
        x += 4 + len;
      }
      out.push({ name: name.replace(/\\/g, '/'), isDir: name.endsWith('/'), size: usize, csize, method, lho, mtime, encrypted: !!(flags & 1) });
      o += 46 + nlen + xlen + clen;
    }
    return out;
  } finally { await fh.close(); }
}

async function zipData(file, e) {
  if (e.encrypted) throw new Error(`암호가 걸린 항목은 꺼낼 수 없습니다: ${e.name}`);
  const fh = await fsp.open(file, 'r');
  try {
    const h = Buffer.alloc(30);
    await fh.read(h, 0, 30, e.lho);
    if (h.readUInt32LE(0) !== 0x04034b50) throw new Error('zip 항목을 읽을 수 없습니다');
    const start = e.lho + 30 + h.readUInt16LE(26) + h.readUInt16LE(28);
    const raw = Buffer.alloc(e.csize);
    await fh.read(raw, 0, e.csize, start);
    if (e.method === 0) return raw;
    if (e.method === 8) return zlib.inflateRawSync(raw);
    throw new Error(`지원하지 않는 압축 방식(${e.method})입니다: ${e.name}`);
  } finally { await fh.close(); }
}

// ---------- tar ----------
function parseTar(buf) {
  const out = [];
  let o = 0, longName = null, pax = {};
  const str = (a, b) => { const s = buf.subarray(a, b); const z = s.indexOf(0); return (z < 0 ? s : s.subarray(0, z)).toString('utf8'); };
  const oct = (a, b) => parseInt(str(a, b).trim() || '0', 8) || 0;
  while (o + 512 <= buf.length) {
    if (buf[o] === 0) break;                                   // 끝 표시(빈 블록)
    const type = String.fromCharCode(buf[o + 156] || 48);
    let name = str(o, o + 100);
    if (str(o + 257, o + 262) === 'ustar') { const pre = str(o + 345, o + 500); if (pre) name = pre + '/' + name; }
    let size = oct(o + 124, o + 136);
    const mtime = oct(o + 136, o + 148) * 1000;
    const data = o + 512;
    if (type === 'L') { longName = str(data, data + size); }
    else if (type === 'x') {
      pax = {};
      for (const line of buf.subarray(data, data + size).toString('utf8').split('\n')) {
        const m = line.match(/^\d+ ([^=]+)=(.*)$/);
        if (m) pax[m[1]] = m[2];
      }
    } else if (type !== 'g') {
      if (longName) { name = longName; longName = null; }
      if (pax.path) name = pax.path;
      if (pax.size) size = Number(pax.size);
      pax = {};
      const isDir = type === '5' || name.endsWith('/');
      if (type === '0' || type === '\0' || type === '7' || isDir) out.push({ name, isDir, size: isDir ? 0 : size, mtime, data });
    }
    o = data + Math.ceil(size / 512) * 512;
  }
  return out;
}

async function tarBuffer(file, kind) {
  const st = await fsp.stat(file);
  if (kind === 'tgz' && st.size > TGZ_MAX) throw new Error('tgz 파일이 너무 커서 안을 볼 수 없습니다. 압축을 풀어서 보세요');
  const raw = await fsp.readFile(file);
  return kind === 'tgz' ? zlib.gunzipSync(raw) : raw;
}

// ---------- 7z·rar (bsdtar로 임시 폴더에 풀기) ----------
async function readExt(file, mtime) {
  const st = await fsp.stat(file);
  if (st.size > EXT_MAX) throw new Error('압축 파일이 너무 커서 안을 볼 수 없습니다. 압축을 풀어서 보세요');
  const dir = path.join(os.tmpdir(), 'vsmdir', 'x-' + path.basename(file) + '-' + Math.round(mtime));
  const done = path.join(dir, '.vsmdir-done');
  if (!fs.existsSync(done)) {
    await fsp.rm(dir, { recursive: true, force: true });
    try { await ops.extract(file, path.join(dir, 'x')); }
    catch (e) { await fsp.rm(dir, { recursive: true, force: true }); throw new Error(`압축 파일을 읽지 못했습니다 (암호가 걸렸거나 이 운영체제의 tar가 지원하지 않는 형식일 수 있음): ${e.message}`); }
    await fsp.writeFile(done, '');
  }
  const root = path.join(dir, 'x'), out = [];
  const walk = async (d, rel) => {
    for (const ent of await fsp.readdir(d, { withFileTypes: true })) {
      const src = path.join(d, ent.name), name = rel ? rel + '/' + ent.name : ent.name;
      const s = await fsp.stat(src);
      out.push({ name, isDir: ent.isDirectory(), size: ent.isDirectory() ? 0 : s.size, mtime: s.mtimeMs, src });
      if (ent.isDirectory()) await walk(src, name);
    }
  };
  await walk(root, '');
  return out;
}

// ---------- 공통 ----------
const cache = new Map();     // 압축 파일 → { mtime, entries, buf? }
async function load(file) {
  const st = await fsp.stat(file);
  const c = cache.get(file);
  if (c && c.mtime === st.mtimeMs) return c;
  const kind = kindOf(file);
  let entries, buf = null;
  if (kind === 'zip') entries = await readZip(file);
  else if (kind === 'ext') entries = await readExt(file, st.mtimeMs);
  else { buf = await tarBuffer(file, kind); entries = parseTar(buf); }
  // 목록에 따로 없는 중간 폴더를 채운다
  const norm = entries.map(e => ({ ...e, name: e.name.replace(/^\.?\//, '').replace(/\/+$/, '') })).filter(e => e.name);
  const have = new Set(norm.map(e => e.name));
  for (const e of [...norm]) {
    const parts = e.name.split('/');
    for (let i = 1; i < parts.length; i++) {
      const d = parts.slice(0, i).join('/');
      if (!have.has(d)) { have.add(d); norm.push({ name: d, isDir: true, size: 0, mtime: e.mtime }); }
    }
  }
  const v = { mtime: st.mtimeMs, entries: norm, buf, kind };
  cache.set(file, v);
  if (cache.size > 8) cache.delete(cache.keys().next().value);
  return v;
}

const childrenOf = (entries, inner) => {
  const pre = inner ? inner + '/' : '';
  return entries.filter(e => e.name.startsWith(pre) && e.name.length > pre.length && !e.name.slice(pre.length).includes('/'));
};

async function list(p) {
  const { file, inner } = split(p);
  const a = await load(file);
  if (inner && !a.entries.some(e => e.isDir && e.name === inner)) throw new Error(`압축 파일 안에 폴더가 없습니다: ${inner}`);
  const entries = childrenOf(a.entries, inner).map(e => ({ name: e.name.split('/').pop(), isDir: e.isDir, size: e.size, mtime: e.mtime }));
  const vp = path.resolve(p);
  return { path: vp, parent: path.dirname(vp), entries, archive: file };
}

async function subdirs(p) {
  const { file, inner } = split(p);
  const a = await load(file);
  return childrenOf(a.entries, inner).filter(e => e.isDir).map(e => ({ name: e.name.split('/').pop(), hidden: false, system: false }))
    .sort((x, y) => x.name.localeCompare(y.name, 'ko', { sensitivity: 'base', numeric: true }));
}

async function dataOf(file, a, e) {
  if (a.kind === 'zip') return zipData(file, e);
  if (a.kind === 'ext') return fsp.readFile(e.src);
  return a.buf.subarray(e.data, e.data + e.size);
}

// 가상 경로들을 실제 폴더 dest 로 꺼낸다. 폴더면 안까지 모두. ask(name) 는 이름이 겹칠 때 묻는다
async function extractTo(vpaths, dest, ask, onItem) {
  let all = null;
  for (let i = 0; i < vpaths.length; i++) {
    const { file, inner } = split(vpaths[i]);
    const a = await load(file);
    const top = inner.split('/').pop();
    onItem && onItem(top, i, vpaths.length);
    const target = path.join(dest, top);
    if (fs.existsSync(target)) {
      const r = all || await ask(top);
      if (r === 'cancel') return;
      if (r === 'overwriteAll' || r === 'skipAll') all = r;
      if (r === 'skip' || r === 'skipAll') continue;
    }
    for (const e of a.entries.filter(x => x.name === inner || x.name.startsWith(inner + '/'))) {
      const out = path.join(target, ...e.name.slice(inner.length).split('/').filter(Boolean));
      if (e.isDir) { await fsp.mkdir(out, { recursive: true }); continue; }
      await fsp.mkdir(path.dirname(out), { recursive: true });
      await fsp.writeFile(out, await dataOf(file, a, e));
      if (e.mtime) await fsp.utimes(out, new Date(), new Date(e.mtime)).catch(() => {});
    }
  }
}

// 파일 하나를 임시 폴더에 꺼내 그 경로를 돌려준다 (열기·미리보기용)
async function extractTemp(vpath) {
  const { file, inner } = split(vpath);
  const a = await load(file);
  const e = a.entries.find(x => x.name === inner && !x.isDir);
  if (!e) throw new Error(`압축 파일 안에 파일이 없습니다: ${inner}`);
  const dir = path.join(os.tmpdir(), 'vsmdir', path.basename(file) + '-' + Math.round(a.mtime));
  const out = path.join(dir, ...inner.split('/'));
  if (!fs.existsSync(out)) {
    await fsp.mkdir(path.dirname(out), { recursive: true });
    await fsp.writeFile(out, await dataOf(file, a, e));
  }
  return out;
}

// 압축 파일 안의 파일 정보 (미리보기용)
async function stat(vpath) {
  const { file, inner } = split(vpath);
  const a = await load(file);
  return a.entries.find(x => x.name === inner) || null;
}

module.exports = { canBrowse, split, inside, list, subdirs, extractTo, extractTemp, stat };
