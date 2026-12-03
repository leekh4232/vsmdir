const vscode = require('vscode');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const ops = require('./lib/fsops');
const iconTheme = require('./lib/icontheme');
const { effectiveKeys } = require('./lib/keypresets');
const arc = require('./lib/archive');
const git = require('./lib/git');
const keys = () => effectiveKeys(cfg());

const VIEW = 'vsmdir';
let panel, ext;
// 웹뷰가 알려 주는 현재 상태: 활성 패널 번호, 패널별 경로·커서·표시한 파일
let state = { active: 0, panes: [] };
let clip = null;                    // { move: bool, paths: [] }
const terminals = new Map();        // 폴더별 VSMdir 터미널
const mcdCache = new Map();

const cfg = () => vscode.workspace.getConfiguration('vsmdir');
const pane = (i = state.active) => state.panes[i];
const cwd = () => pane()?.path;
const post = m => panel && panel.webview.postMessage(m);
const isBg = arg => arg && arg.webviewSection === 'background';
const err = e => vscode.window.showErrorMessage('VSMdir: ' + (e.message || e));

function selection() {
  const p = pane();
  if (!p) return [];
  if (p.marked.length) return p.marked;
  return p.cur && !p.cur.up ? [p.cur.path] : [];
}

const refresh = focus => post({ type: 'refresh', focus });
const go = (dir, i = state.active, focusName) => post({ type: 'go', pane: i, path: dir, focusName });

// ---------------------------------------------------------------- 실행 계열
function expandVars(cmd) {
  const p = pane(), q = s => `"${s}"`;
  return cmd
    .replace(/%F/g, p?.cur && !p.cur.up ? q(p.cur.path) : '')
    .replace(/%N/g, p?.cur?.name || '')
    .replace(/%D/g, q(cwd() || ''))
    .replace(/%S/g, selection().map(q).join(' '));
}

function terminalAt(dir) {
  let t = terminals.get(dir);
  if (!t || t.exitStatus) {
    t = vscode.window.createTerminal({ name: 'VSMdir: ' + (path.basename(dir) || dir), cwd: dir });
    terminals.set(dir, t);
  }
  return t;
}

function runInTerminal(cmd, dir = cwd()) {
  const t = terminalAt(dir);
  t.show();
  t.sendText(cmd);
}

const EXEC_WIN = ['.exe', '.com', '.msi'];
const SCRIPT = ops.isWin ? ['.bat', '.cmd', '.ps1'] : ['.sh', '.command'];

async function openItem(p) {
  // 압축 파일 안의 파일은 임시 폴더에 꺼내서 연다
  if (arc.inside(p)) { try { p = await arc.extractTemp(p); } catch (e2) { return err(e2); } }
  const e = path.extname(p).toLowerCase();
  const dir = path.dirname(p);
  try {
    if (ops.isWin && EXEC_WIN.includes(e)) {
      spawn('cmd', ['/d', '/s', '/c', `start "" "${p}"`], { cwd: dir, detached: true, stdio: 'ignore', windowsVerbatimArguments: true, windowsHide: true }).unref();
    } else if (SCRIPT.includes(e)) {
      runInTerminal(ops.isWin && e === '.ps1' ? `& "${p}"` : `"${p}"`, dir);
    } else if (ops.isMac && e === '.app') {
      spawn('open', [p], { detached: true, stdio: 'ignore' }).unref();
    } else if (cfg().get('openInVSCode', []).includes(e) || e === '') {
      await vscode.commands.executeCommand('vscode.open', vscode.Uri.file(p), { preview: true, viewColumn: vscode.ViewColumn.Beside });
    } else {
      await vscode.env.openExternal(vscode.Uri.file(p));
    }
  } catch (e2) { err(e2); }
}

// ---------------------------------------------------------------- 대상 폴더 고르기
async function pickFolder(title, extra = []) {
  const items = [...extra];
  const other = pane(1 - state.active);
  if (cfg().get('layout') === 'dual' && other) items.push({ label: '$(split-horizontal) 반대쪽 패널', description: other.path, dest: other.path });
  ext.globalState.get('qcd', []).forEach((p, i) => p && items.push({ label: `$(bookmark) QCD ${(i + 1) % 10}`, description: p, dest: p }));
  items.push({ label: '$(folder-opened) 폴더 찾아보기…', browse: true }, { label: '$(edit) 경로 직접 입력…', type: true });
  const pick = await vscode.window.showQuickPick(items, { title, placeHolder: '대상 폴더를 고르세요' });
  if (!pick) return;
  if (pick.dest) return pick.dest;
  if (pick.browse) {
    const r = await vscode.window.showOpenDialog({ canSelectFolders: true, canSelectFiles: false, defaultUri: vscode.Uri.file(cwd()), openLabel: '선택' });
    return r && r[0].fsPath;
  }
  const typed = await vscode.window.showInputBox({ title, prompt: '대상 폴더 경로', value: cwd() });
  if (typed && !fs.existsSync(typed)) { err(`폴더가 없습니다: ${typed}`); return; }
  return typed;
}

async function askConflict(name) {
  const items = [
    { label: '덮어쓰기', v: 'overwrite' }, { label: '건너뛰기', v: 'skip' },
    { label: '모두 덮어쓰기', v: 'overwriteAll' }, { label: '모두 건너뛰기', v: 'skipAll' }, { label: '취소', v: 'cancel' },
  ];
  const pick = await vscode.window.showQuickPick(items, { title: `'${name}'이(가) 대상 폴더에 이미 있습니다`, ignoreFocusOut: true });
  return pick ? pick.v : 'cancel';
}

async function transfer(srcs, dest, move) {
  if (!srcs.length || !dest) return;
  if (arc.inside(dest)) return err('압축 파일 안으로는 복사·이동할 수 없습니다 (읽기 전용)');
  // 압축 파일 안의 항목은 꺼내서 복사한다 (이동이어도 원본 압축 파일은 그대로 둔다)
  if (srcs.some(arc.inside)) {
    try {
      await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: '압축 파일에서 꺼내는 중' },
        progress => arc.extractTo(srcs.filter(arc.inside), dest, askConflict, (name, i, n) => progress.report({ message: `${i + 1}/${n}  ${name}` })));
      const rest = srcs.filter(p => !arc.inside(p));
      if (rest.length) await ops.transfer(rest, dest, move, askConflict, () => {});
    } catch (e) { err(e); }
    return refresh();
  }
  try {
    await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: move ? '이동' : '복사', cancellable: true },
      (progress, token) => ops.transfer(srcs, dest, move, askConflict,
        (name, i, n) => progress.report({ message: `${i + 1}/${n}  ${name}`, increment: 100 / n }), token));
  } catch (e) { err(e); }
  refresh();
}

// ---------------------------------------------------------------- 동작 목록
const A = {};

A.open = () => { const c = pane()?.cur; if (c) post({ type: 'enter', pane: state.active }); };
A.view = async () => {
  const c = pane()?.cur;
  if (!c || c.isDir) return;
  let p = c.path;
  if (arc.inside(p)) { try { p = await arc.extractTemp(p); } catch (e) { return err(e); } }
  vscode.commands.executeCommand('vscode.open', vscode.Uri.file(p), { preview: true, viewColumn: vscode.ViewColumn.Beside });
};
// 옆에 열기: 표시한 파일(없으면 커서의 파일)을 모두 편집기 옆 칸에 고정 탭으로 연다
A.openBeside = async () => {
  const files = selection().filter(p => !isDirPath(p));
  if (!files.length) return vscode.window.setStatusBarMessage('VSMdir: 열 파일을 고르세요', 3000);
  for (let p of files) {
    if (arc.inside(p)) { try { p = await arc.extractTemp(p); } catch (e) { err(e); continue; } }
    await vscode.commands.executeCommand('vscode.open', vscode.Uri.file(p), { preview: false, viewColumn: vscode.ViewColumn.Beside, preserveFocus: true });
  }
};
function isDirPath(p) {
  if (arc.inside(p)) return false;
  try { return fs.statSync(p).isDirectory(); } catch { return false; }
}
A.openExternal = () => selection().forEach(p => vscode.env.openExternal(vscode.Uri.file(p)));

A.copy = async () => { const s = selection(); if (s.length) transfer(s, await pickFolder(`복사 - ${s.length}개 항목`), false); };
A.move = async () => { const s = selection(); if (s.length) transfer(s, await pickFolder(`이동 - ${s.length}개 항목`), true); };

A.delete = async () => {
  const s = selection();
  if (!s.length) return;
  if (cfg().get('confirmDelete')) {
    const what = s.length === 1 ? `'${path.basename(s[0])}'을(를)` : `${s.length}개 항목을`;
    const ok = await vscode.window.showWarningMessage(`${what} 휴지통으로 옮길까요?`, { modal: true }, '삭제');
    if (ok !== '삭제') return;
  }
  for (const p of s) {
    try { await vscode.workspace.fs.delete(vscode.Uri.file(p), { recursive: true, useTrash: true }); }
    catch (e) { err(e); break; }
  }
  refresh();
};

A.rename = async () => {
  let last;
  for (const p of selection()) {
    const name = path.basename(p), extLen = path.extname(name).length;
    const to = await vscode.window.showInputBox({
      title: '이름 바꾸기', value: name, valueSelection: [0, name.length - extLen],
      validateInput: v => !v.trim() ? '이름을 입력하세요' : /[\\/]/.test(v) ? '이름에 \\ / 를 쓸 수 없습니다'
        : (v !== name && fs.existsSync(path.join(path.dirname(p), v)) && !ops.samePath(path.join(path.dirname(p), v), p)) ? '같은 이름이 이미 있습니다' : null,
    });
    if (!to || to === name) continue;
    try { await fs.promises.rename(p, path.join(path.dirname(p), to)); last = to; } catch (e) { err(e); }
  }
  refresh(last && { pane: state.active, name: last });
};

async function create(isDir, arg) {
  const dir = cwd();
  const base = isDir ? '새 폴더' : '새 파일.txt';
  let def = base;
  for (let n = 2; fs.existsSync(path.join(dir, def)); n++) def = isDir ? `${base} (${n})` : `새 파일 (${n}).txt`;
  const name = await vscode.window.showInputBox({
    title: isDir ? '새 폴더' : '새 파일', value: def,
    validateInput: v => !v.trim() ? '이름을 입력하세요' : fs.existsSync(path.join(dir, v)) ? '같은 이름이 이미 있습니다' : null,
  });
  if (!name) return;
  try {
    if (isDir) await fs.promises.mkdir(path.join(dir, name));
    else await fs.promises.writeFile(path.join(dir, name), '', { flag: 'wx' });
    refresh({ pane: state.active, name });
  } catch (e) { err(e); }
}
A.mkdir = arg => create(true, arg);
A.newFile = arg => create(false, arg);

A.attrib = async () => {
  const s = selection();
  if (!s.length) return;
  const defs = ops.isWin ? [['R', '읽기 전용'], ['H', '숨김'], ['S', '시스템'], ['A', '보관']]
    : ops.isMac ? [['R', '읽기 전용'], ['H', '숨김']] : [['R', '읽기 전용']];
  let cur = [];
  try { cur = await ops.getAttrs(s[0]); } catch (e) { return err(e); }
  const pick = await vscode.window.showQuickPick(
    defs.map(([k, l]) => ({ label: l, description: k, k, picked: cur.includes(k) })),
    { canPickMany: true, title: `속성 - ${s.length === 1 ? path.basename(s[0]) : s.length + '개 항목'}`, placeHolder: '켤 속성을 고르고 Enter' });
  if (!pick) return;
  const on = pick.map(x => x.k);
  for (const p of s) { try { await ops.setAttrs(p, on); } catch (e) { err(e); break; } }
  refresh();
};

// 클립보드: VSMdir 안에서 잘라내기·복사를 기억하고, 운영체제 클립보드에도 파일로 올려
// 탐색기·Finder에서 붙여넣을 수 있게 한다
async function setClip(move) {
  const paths = selection();
  if (!paths.length) return;
  clip = { move, paths };
  try { await ops.setClipboardFiles(paths); } catch { /* 운영체제 클립보드는 실패해도 VSMdir 안에서는 동작 */ }
  vscode.window.setStatusBarMessage(`VSMdir: ${paths.length}개 항목을 ${move ? '잘라냈습니다' : '복사했습니다'}`, 3000);
}
A.clipCopy = () => setClip(false);
A.clipCut = () => setClip(true);
A.paste = async arg => {
  const c = pane()?.cur;
  const dest = arg && !isBg(arg) && c?.isDir && !c.up ? c.path : cwd();
  let osFiles = [];
  try { osFiles = await ops.getClipboardFiles(); } catch { /* 무시 */ }
  // 운영체제 클립보드가 VSMdir가 올린 것과 같으면 잘라내기(이동) 여부를 살린다. 다르면 탐색기·Finder에서 복사한 파일이다
  const sameAsClip = clip && (!osFiles.length || (osFiles.length === clip.paths.length && osFiles.every(f => clip.paths.some(p => ops.samePath(p, f)))));
  if (sameAsClip) {
    await transfer(clip.paths, dest, clip.move);
    if (clip.move) clip = null;
  } else if (osFiles.length) {
    await transfer(osFiles, dest, false);
  } else {
    vscode.window.setStatusBarMessage('VSMdir: 붙여넣을 항목이 없습니다', 3000);
  }
};

// 끌어다 놓기: mode가 auto면 탐색기처럼 같은 드라이브는 이동, 다른 드라이브는 복사
async function drop(paths, dest, mode) {
  // 자기 자신이나 이미 그 폴더에 있는 항목은 뺀다
  paths = paths.filter(p => !ops.samePath(p, dest) && !ops.samePath(path.dirname(p), dest));
  if (!paths.length) return;
  const move = mode === 'move' || (mode === 'auto' && ops.sameVolume(paths[0], dest));
  await transfer(paths, dest, move);
}

// 경로를 알 수 없는 파일(탐색기·Finder에서 끌어온 경우 등)은 내용을 받아 새로 쓴다
async function dropData(files, dest) {
  let all = null;
  try {
    for (const f of files) {
      const target = path.join(dest, ...f.rel.split('/'));
      if (fs.existsSync(target)) {
        const a = all || await askConflict(f.rel);
        if (a === 'cancel') break;
        if (a === 'overwriteAll' || a === 'skipAll') all = a;
        if (a === 'skip' || a === 'skipAll') continue;
      }
      await fs.promises.mkdir(path.dirname(target), { recursive: true });
      await fs.promises.writeFile(target, Buffer.from(f.data));
    }
    vscode.window.setStatusBarMessage(`VSMdir: ${files.length}개 파일을 복사했습니다`, 3000);
  } catch (e) { err(e); }
  refresh();
}
A.copyPath = arg => {
  const s = arg?.path ? [arg.path] : selection();     // 트리에서 우클릭했으면 그 폴더
  vscode.env.clipboard.writeText(s.map(p => (ops.isWin ? `"${p}"` : p)).join(os.EOL));
  vscode.window.setStatusBarMessage(`VSMdir: 경로 ${s.length}개를 복사했습니다`, 3000);
};

// 탐색기·Finder에서 열기
//  - 목록의 항목: 지금 폴더를 열고 그 항목을 선택한다 (목록과 같은 위치)
//  - 목록의 빈 곳·상위 폴더(..): 지금 폴더 자체를 연다
//  - 트리의 폴더: 그 폴더 자체를 연다
// revealFileInOS 는 폴더를 넘기면 그 상위 폴더를 열고 선택하므로, 폴더 자체를 열 때는 쓰지 않는다
function openFolderInOS(dir) {
  if (ops.isWin) spawn('explorer.exe', [dir], { detached: true, windowsHide: false }).unref();
  else if (ops.isMac) spawn('open', [dir], { detached: true }).unref();
  else vscode.env.openExternal(vscode.Uri.file(dir));
}
A.reveal = arg => {
  if (arg?.path) return openFolderInOS(arg.path);
  const s = isBg(arg) ? [] : selection();
  if (!s.length) return openFolderInOS(cwd());
  vscode.commands.executeCommand('revealFileInOS', vscode.Uri.file(s[0]));
};
A.openTerminalHere = arg => {
  const c = pane()?.cur;
  const dir = arg?.path || (!isBg(arg) && arg && c?.isDir && !c.up ? c.path : cwd());
  terminalAt(dir).show();
};
A.terminal = () => terminalAt(cwd()).show();

A.props = async arg => {
  const p = isBg(arg) ? cwd() : selection()[0] || cwd();
  try {
    const st = await fs.promises.stat(p);
    const fmt = t => new Date(t).toLocaleString('ko-KR');
    let size = st.size, extra = '';
    if (st.isDirectory()) {
      const r = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: '폴더 크기 계산 중', cancellable: true },
        (_, token) => ops.folderSize(p, token));
      size = r.size;
      extra = `\n내용: 파일 ${r.files.toLocaleString()}개, 폴더 ${r.dirs.toLocaleString()}개${r.partial ? ' (일부만 계산)' : ''}`;
    }
    let attrs = [];
    try { attrs = await ops.getAttrs(p); } catch { /* 무시 */ }
    const names = { R: '읽기 전용', H: '숨김', S: '시스템', A: '보관' };
    const detail = [
      `종류: ${st.isDirectory() ? '파일 폴더' : (path.extname(p).slice(1).toUpperCase() || '') + ' 파일'}`,
      `위치: ${path.dirname(p)}`,
      `크기: ${size.toLocaleString()} 바이트 (${(size / 1048576).toFixed(2)} MB)${extra}`,
      `만든 날짜: ${fmt(st.birthtimeMs)}`,
      `수정한 날짜: ${fmt(st.mtimeMs)}`,
      `액세스한 날짜: ${fmt(st.atimeMs)}`,
      `특성: ${attrs.map(a => names[a] || a).join(', ') || '없음'}`,
    ].join('\n');
    vscode.window.showInformationMessage(path.basename(p) || p, { modal: true, detail });
  } catch (e) { err(e); }
};

A.refresh = () => refresh();
A.toggleLayout = () => cfg().update('layout', cfg().get('layout') === 'dual' ? 'single' : 'dual', vscode.ConfigurationTarget.Global);
A.toggleHidden = () => cfg().update('showHidden', !cfg().get('showHidden'), vscode.ConfigurationTarget.Global);
A.toggleGrid = () => cfg().update('showGrid', !cfg().get('showGrid'), vscode.ConfigurationTarget.Global);
A.toggleSystem = () => cfg().update('showSystem', !cfg().get('showSystem'), vscode.ConfigurationTarget.Global);
// 화면 안에서만 처리하는 기능 (메뉴에서 고르면 웹뷰로 넘긴다)
const LOCAL = ['toggleTree', 'editPath', 'back', 'forward', 'newTab', 'openInNewTab', 'closeTab', 'nextTab', 'prevTab',
  'filter', 'togglePreview', 'compare'];
for (const k of LOCAL) A[k] = () => post({ type: 'local', name: k });
for (const k of ['name', 'mtime', 'type', 'size']) A['sort_' + k] = () => post({ type: 'sort', key: k });

// F11 QCD: 자주 가는 폴더 10칸
A.qcd = () => {
  const slots = ext.globalState.get('qcd', Array(10).fill(''));
  const here = cwd();
  const qp = vscode.window.createQuickPick();
  qp.title = 'QCD - 자주 가는 폴더 (F11)';
  qp.placeholder = '번호를 고르면 이동합니다. 빈 칸을 고르면 현재 폴더를 저장합니다';
  const pin = { iconPath: new vscode.ThemeIcon('pin'), tooltip: '현재 폴더로 지정' };
  const del = { iconPath: new vscode.ThemeIcon('close'), tooltip: '지우기' };
  const build = () => { qp.items = slots.map((p, i) => ({ label: `${(i + 1) % 10}`, description: p || '(비어 있음)', i, buttons: p ? [pin, del] : [pin] })); };
  const save = () => { ext.globalState.update('qcd', slots); build(); };
  qp.onDidTriggerItemButton(e => { slots[e.item.i] = e.button === del ? '' : here; save(); });
  qp.onDidAccept(() => {
    const it = qp.selectedItems[0];
    if (!it) return;
    if (slots[it.i]) { go(slots[it.i]); qp.hide(); }
    else { slots[it.i] = here; save(); vscode.window.setStatusBarMessage(`VSMdir: QCD ${(it.i + 1) % 10}에 저장했습니다`, 3000); }
  });
  qp.onDidHide(() => qp.dispose());
  build();
  qp.show();
};

// F10 MCD: 드라이브 전체의 폴더를 훑어 이름으로 찾아 이동
A.mcd = () => {
  const here = cwd();
  const root = path.parse(here).root;
  const qp = vscode.window.createQuickPick();
  qp.title = `MCD - ${root}`;
  qp.placeholder = '폴더 이름 일부를 입력하세요';
  qp.matchOnDescription = true;
  const reload = { iconPath: new vscode.ThemeIcon('refresh'), tooltip: '폴더 목록 다시 읽기' };
  qp.buttons = [reload];
  const src = new vscode.CancellationTokenSource();
  let dirs = [];
  const show = () => {
    qp.items = dirs.map(d => ({ label: '$(folder) ' + (path.basename(d) || d), description: d, dest: d }));
    const curItem = qp.items.find(x => ops.samePath(x.dest, here));
    if (curItem && !qp.value) qp.activeItems = [curItem];
  };
  const scan = async () => {
    dirs = [root];
    qp.busy = true;
    let last = 0;
    await ops.scanDirs(root, src.token, d => { dirs.push(d); if (dirs.length - last >= 3000) { last = dirs.length; show(); } });
    if (!src.token.isCancellationRequested) mcdCache.set(root, dirs);
    qp.busy = false;
    show();
  };
  qp.onDidTriggerButton(() => { mcdCache.delete(root); scan(); });
  qp.onDidAccept(() => { const it = qp.selectedItems[0]; if (it) { go(it.dest); qp.hide(); } });
  qp.onDidHide(() => { src.cancel(); qp.dispose(); });
  qp.show();
  if (mcdCache.has(root)) { dirs = mcdCache.get(root); show(); } else scan();
};

// Ctrl+I 파일 찾기
A.find = async () => {
  const pattern = await vscode.window.showInputBox({ title: '파일 찾기', prompt: `${cwd()} 아래에서 찾습니다. * ? 사용 가능`, value: ext.globalState.get('lastFind', '') });
  if (!pattern) return;
  ext.globalState.update('lastFind', pattern);
  const qp = vscode.window.createQuickPick();
  qp.title = `찾기: ${pattern}`;
  qp.placeholder = '결과를 고르면 그 폴더로 이동합니다';
  qp.matchOnDescription = true;
  qp.busy = true;
  qp.show();
  const src = new vscode.CancellationTokenSource();
  qp.onDidHide(() => { src.cancel(); qp.dispose(); });
  const found = [];
  let timer;
  const show = () => { qp.items = found.map(f => ({ label: `$(${f.isDir ? 'folder' : 'file'}) ${f.name}`, description: f.dir, f })); };
  qp.onDidAccept(() => { const it = qp.selectedItems[0]; if (it) { go(it.f.dir, state.active, it.f.name); qp.hide(); } });
  await ops.findFiles(cwd(), pattern, src.token, f => { found.push(f); clearTimeout(timer); timer = setTimeout(show, 150); });
  clearTimeout(timer);
  show();
  qp.busy = false;
  qp.title = `찾기: ${pattern} - ${found.length}개`;
};

// '/' 명령행
A.cmdline = () => {
  const hist = ext.globalState.get('cmdHistory', []);
  const qp = vscode.window.createQuickPick();
  qp.title = `명령 실행 - ${cwd()}`;
  qp.placeholder = '명령을 입력하고 Enter. %F 현재 파일, %S 표시한 파일, %D 현재 폴더';
  qp.items = hist.map(h => ({ label: h }));
  qp.onDidAccept(() => {
    const cmd = (qp.value || qp.selectedItems[0]?.label || '').trim();
    qp.hide();
    if (!cmd) return;
    ext.globalState.update('cmdHistory', [cmd, ...hist.filter(h => h !== cmd)].slice(0, 30));
    runInTerminal(expandVars(cmd));
  });
  qp.onDidHide(() => qp.dispose());
  qp.show();
};

// F2~F9 사용자 기능키
A.fkey = n => {
  const def = (cfg().get('functionKeys') || {})['F' + n];
  if (!def || !def.command) {
    vscode.window.showInformationMessage(`F${n}에 지정된 명령이 없습니다.`, '설정 열기')
      .then(b => b && vscode.commands.executeCommand('workbench.action.openSettings', 'vsmdir.functionKeys'));
    return;
  }
  runInTerminal(expandVars(def.command));
};

for (let n = 2; n <= 9; n++) A['fkey' + n] = () => A.fkey(n);

// Ctrl+A 압축, Ctrl+M 압축 후 원본 삭제
async function compress(removeOriginals) {
  const s = selection(), dir = cwd();
  if (!s.length) return;
  const def = (s.length === 1 ? path.parse(s[0]).name : path.basename(dir)) + '.zip';
  const name = await vscode.window.showInputBox({ title: removeOriginals ? '압축 후 원본 삭제' : 'ZIP 파일로 압축', value: def, valueSelection: [0, def.length - 4] });
  if (!name) return;
  const out = path.join(dir, name);
  if (fs.existsSync(out) && await vscode.window.showWarningMessage(`'${name}'이(가) 이미 있습니다. 덮어쓸까요?`, { modal: true }, '덮어쓰기') !== '덮어쓰기') return;
  try {
    await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: `압축 중: ${name}` },
      async () => { if (fs.existsSync(out)) await fs.promises.rm(out); await ops.compress(dir, s.map(p => path.basename(p)), out); });
    if (removeOriginals) for (const p of s) await vscode.workspace.fs.delete(vscode.Uri.file(p), { recursive: true, useTrash: true });
  } catch (e) { err(e); }
  refresh({ pane: state.active, name });
}
A.compress = () => compress(false);
A.compressMove = () => compress(true);

// Ctrl+X 압축 풀기
A.extract = async () => {
  const c = pane()?.cur;
  if (!c || c.isDir || !ops.isArchive(c.name)) { vscode.window.setStatusBarMessage('VSMdir: 압축 파일에서 사용하세요', 3000); return; }
  const dir = cwd(), base = path.parse(c.name).name.replace(/\.tar$/i, '');
  const dest = await pickFolder(`압축 풀기 - ${c.name}`, [
    { label: '$(folder) 여기에 풀기', description: dir, dest: dir },
    { label: `$(new-folder) '${base}' 폴더에 풀기`, description: path.join(dir, base), dest: path.join(dir, base) },
  ]);
  if (!dest) return;
  try {
    await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: `압축 푸는 중: ${c.name}` }, () => ops.extract(c.path, dest));
  } catch (e) { err(e); }
  refresh(ops.samePath(path.dirname(dest), dir) ? { pane: state.active, name: path.basename(dest) } : undefined);
};

// ---------------------------------------------------------------- 일괄 이름 바꾸기
// 패턴: [N] 원래 이름(확장자 뺀), [E] 확장자(점 포함), [C] 번호, [C3] 세 자리 번호
// 찾아 바꾸기: 정규식. 바꿀 말에 $1 처럼 묶음을 쓸 수 있다
function applyPattern(pat, name, i) {
  const ext = path.extname(name), base = name.slice(0, name.length - ext.length);
  return pat.replace(/\[N\]/gi, base).replace(/\[E\]/gi, ext)
    .replace(/\[C(\d?)\]/gi, (_, w) => String(i + 1).padStart(+w || 1, '0'));
}
A.batchRename = async () => {
  const srcs = selection();
  if (!srcs.length) return vscode.window.setStatusBarMessage('VSMdir: 이름을 바꿀 항목을 표시하세요', 3000);
  const names = srcs.map(p => path.basename(p));
  const mode = await vscode.window.showQuickPick([
    { label: '$(symbol-string) 패턴으로 바꾸기', description: '[N] 이름 · [E] 확장자 · [C] 번호 · [C3] 세 자리 번호', v: 'pattern' },
    { label: '$(regex) 찾아 바꾸기', description: '정규식, 바꿀 말에 $1 사용 가능', v: 'regex' },
  ], { title: `일괄 이름 바꾸기 - ${srcs.length}개 항목` });
  if (!mode) return;
  let make;
  if (mode.v === 'pattern') {
    const pat = await vscode.window.showInputBox({
      title: '패턴', value: '[N][E]', prompt: '예: 사진_[C3][E] → 사진_001.jpg',
      validateInput: v => (!v.trim() ? '패턴을 입력하세요' : { message: `${names[0]} → ${applyPattern(v, names[0], 0)}`, severity: vscode.InputBoxValidationSeverity.Info }),
    });
    if (!pat) return;
    make = (n, i) => applyPattern(pat, n, i);
  } else {
    let re;
    const find = await vscode.window.showInputBox({
      title: '찾을 말 (정규식)', prompt: '예: \\s+ (공백), ^IMG_',
      validateInput: v => { try { new RegExp(v); return v ? null : '찾을 말을 입력하세요'; } catch (e) { return e.message; } },
    });
    if (!find) return;
    re = new RegExp(find, 'g');
    const to = await vscode.window.showInputBox({
      title: '바꿀 말', value: '',
      validateInput: v => ({ message: `${names[0]} → ${names[0].replace(re, v)}`, severity: vscode.InputBoxValidationSeverity.Info }),
    });
    if (to === undefined) return;
    make = n => n.replace(re, to);
  }
  const plan = srcs.map((p, i) => ({ from: p, to: path.join(path.dirname(p), make(names[i], i)) })).filter(x => x.from !== x.to);
  if (!plan.length) return vscode.window.setStatusBarMessage('VSMdir: 바뀌는 이름이 없습니다', 3000);
  const bad = plan.find(x => /[\\/:*?"<>|]/.test(path.basename(x.to)) && ops.isWin || !path.basename(x.to).trim());
  if (bad) return err(`쓸 수 없는 이름입니다: ${path.basename(bad.to)}`);
  const dup = plan.find((x, i) => plan.findIndex(y => ops.samePath(y.to, x.to)) !== i);
  if (dup) return err(`같은 이름이 둘 이상 생깁니다: ${path.basename(dup.to)}`);
  const clash = plan.find(x => fs.existsSync(x.to) && !srcs.some(s => ops.samePath(s, x.to)));
  if (clash) return err(`같은 이름의 파일이 이미 있습니다: ${path.basename(clash.to)}`);
  const ok = await vscode.window.showQuickPick(
    [{ label: '$(check) 이름 바꾸기 실행', go: true }, ...plan.map(x => ({ label: `${path.basename(x.from)}  →  ${path.basename(x.to)}` }))],
    { title: `미리보기 - ${plan.length}개 이름이 바뀝니다` });
  if (!ok?.go) return;
  // 서로 이름을 맞바꾸는 경우를 위해 임시 이름을 거쳐 바꾼다
  try {
    const tmp = plan.map((x, i) => path.join(path.dirname(x.from), `.vsmdir-rename-${Date.now()}-${i}`));
    for (let i = 0; i < plan.length; i++) await fs.promises.rename(plan[i].from, tmp[i]);
    for (let i = 0; i < plan.length; i++) await fs.promises.rename(tmp[i], plan[i].to);
  } catch (e) { err(e); }
  refresh({ pane: state.active, name: path.basename(plan[0].to) });
};

// ---------------------------------------------------------------- 폴더 크기 계산
A.folderSizes = async () => {
  const p = pane(), dir = cwd();
  if (!dir || arc.inside(dir)) return;
  let names = [];
  try { names = (await fs.promises.readdir(dir, { withFileTypes: true })).filter(d => d.isDirectory() && !d.isSymbolicLink()).map(d => d.name); }
  catch (e) { return err(e); }
  await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: '폴더 크기 계산 중', cancellable: true }, async (progress, token) => {
    let done = 0;
    const queue = [...names];
    const worker = async () => {
      while (queue.length && !token.isCancellationRequested) {
        const n = queue.shift(), full = path.join(dir, n);
        try { const r = await ops.folderSize(full, token); post({ type: 'dirSize', path: full, size: r.size }); } catch { /* 열 수 없는 폴더 */ }
        progress.report({ message: `${++done}/${names.length}  ${n}`, increment: 100 / names.length });
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
  });
};

// 압축 파일 안에서는 바꾸는 작업을 막는다 (읽기 전용)
for (const k of ['delete', 'rename', 'mkdir', 'newFile', 'attrib', 'compress', 'compressMove', 'clipCut', 'batchRename', 'paste', 'extract', 'folderSizes']) {
  const fn = A[k];
  A[k] = (...a) => (arc.inside(cwd() || '') ? vscode.window.setStatusBarMessage('VSMdir: 압축 파일 안에서는 할 수 없습니다 (읽기 전용)', 3000) : fn(...a));
}

// ---------------------------------------------------------------- 미리보기
const IMG = ['.png', '.jpg', '.jpeg', '.gif', '.bmp', '.webp', '.svg', '.ico', '.avif'];
const MEDIA = { '.mp4': 'video', '.webm': 'video', '.mov': 'video', '.mp3': 'audio', '.wav': 'audio', '.ogg': 'audio', '.m4a': 'audio', '.flac': 'audio' };
async function preview(p) {
  const info = { name: path.basename(p), path: p };
  try {
    if (arc.inside(p)) {
      const e = await arc.stat(p);
      if (!e) return { ...info, kind: 'none' };
      Object.assign(info, { size: e.size, mtime: e.mtime, isDir: e.isDir });
      if (e.isDir || e.size > 20 * 1024 * 1024) return { ...info, kind: 'info' };
      p = await arc.extractTemp(p);
    }
    const st = await fs.promises.stat(p);
    Object.assign(info, { size: info.size ?? st.size, mtime: info.mtime ?? st.mtimeMs, isDir: st.isDirectory() });
    if (st.isDirectory()) {
      const ents = await fs.promises.readdir(p, { withFileTypes: true }).catch(() => []);
      return { ...info, kind: 'dir', dirs: ents.filter(d => d.isDirectory()).length, files: ents.filter(d => !d.isDirectory()).length };
    }
    const x = path.extname(p).toLowerCase();
    const uri = () => panel.webview.asWebviewUri(vscode.Uri.file(p)).toString();
    if (IMG.includes(x)) return { ...info, kind: 'image', uri: uri() };
    if (MEDIA[x]) return { ...info, kind: MEDIA[x], uri: uri() };
    if (x === '.pdf') return { ...info, kind: 'pdf', uri: uri() };      // 웹뷰에서 pdf.js 로 그린다
    // 글 파일: 앞부분 64KB만 읽고, NUL 문자가 있으면 이진 파일로 본다
    const fh = await fs.promises.open(p, 'r');
    const buf = Buffer.alloc(Math.min(st.size, 65536));
    await fh.read(buf, 0, buf.length, 0);
    await fh.close();
    if (buf.subarray(0, 8000).includes(0)) return { ...info, kind: 'info' };
    let text = buf.toString('utf8');
    if (text.includes('�')) { try { text = new TextDecoder('euc-kr').decode(buf); } catch { /* 그대로 */ } }
    return { ...info, kind: 'text', text, cut: st.size > buf.length };
  } catch (e) { return { ...info, kind: 'error', message: e.message }; }
}

// F12 메뉴, F1 도움말: 모든 동작과 단축키
const MENU = [
  ['open', 'go-to-file', '열기·실행'], ['view', 'eye', '편집기로 보기'],
  ['copy', 'copy', '복사'], ['move', 'arrow-right', '이동'], ['delete', 'trash', '삭제'],
  ['rename', 'edit', '이름 바꾸기'], ['mkdir', 'new-folder', '새 폴더'], ['newFile', 'new-file', '새 파일'],
  ['attrib', 'symbol-property', '속성 바꾸기'],
  ['clipCopy', 'files', '클립보드에 복사'], ['clipCut', 'scissors', '잘라내기'], ['paste', 'clippy', '붙여넣기'],
  ['compress', 'file-zip', 'ZIP 파일로 압축'], ['compressMove', 'file-zip', '압축 후 원본 삭제'], ['extract', 'package', '압축 풀기'],
  ['mcd', 'list-tree', 'MCD - 폴더 찾아 이동'], ['qcd', 'bookmark', 'QCD - 자주 가는 폴더'], ['find', 'search', '파일 찾기'],
  ['cmdline', 'terminal-cmd', '명령 실행'], ['terminal', 'terminal', '터미널 보기'],
  ['openWorkspace', 'root-folder', 'VS Code 작업 영역으로 열기'], ['revealActive', 'target', '편집 중인 파일 위치로 이동'],
  ['searchInFolder', 'search-fuzzy', '이 폴더에서 검색'], ['openBeside', 'split-horizontal', '옆에 열기'],
  ['gitDiff', 'git-compare', 'Git 변경 내용 보기'], ['gitStage', 'add', 'Git 스테이징'], ['gitDiscard', 'discard', 'Git 변경 되돌리기'],
  ['copyPath', 'link', '경로 복사'], ['reveal', 'folder-opened', ops.isMac ? 'Finder에서 보기' : '파일 탐색기에서 표시'],
  ['props', 'info', ops.isMac ? '정보 가져오기' : '속성'], ['toggleLayout', 'split-horizontal', '단일·듀얼 패널 전환'],
  ['refresh', 'refresh', '새로 고침'], ['addFavorite', 'star-add', '즐겨찾기에 추가'], ['toggleGrid', 'table', '격자 보이기 켜기·끄기'], ['toggleTree', 'layout-sidebar-left', '폴더 트리 열기·닫기'],
  ['editPath', 'edit', '경로 직접 입력'], ['toggleHidden', 'eye', '숨김 항목 표시 켜기·끄기'],
  ...(ops.isWin ? [['toggleSystem', 'shield', '시스템 항목 표시 켜기·끄기']] : []),
  ['back', 'arrow-left', '뒤로'], ['forward', 'arrow-right', '앞으로'],
  ['newTab', 'add', '새 탭'], ['openInNewTab', 'link-external', '새 탭에서 열기'], ['closeTab', 'close', '탭 닫기'],
  ['nextTab', 'chevron-right', '다음 탭'], ['prevTab', 'chevron-left', '이전 탭'],
  ['filter', 'filter', '목록 필터'], ['togglePreview', 'open-preview', '미리보기 창 열기·닫기'],
  ['compare', 'diff', '폴더 비교 (듀얼)'], ['batchRename', 'replace-all', '일괄 이름 바꾸기'], ['folderSizes', 'database', '폴더 크기 계산'],
];
const keyOf = id => String(keys()[id] || '').replace(/\bMod\b/gi, ops.isMac ? 'Cmd' : 'Ctrl');
A.menu = async () => {
  const items = MENU.map(([id, icon, label]) => ({ label: `$(${icon}) ${label}`, description: keyOf(id), id }));
  const k = id => keyOf(id) || '없음';
  items.push({ label: '', kind: vscode.QuickPickItemKind.Separator },
    { label: '$(info) 이동 키', description: `↑↓ PgUp PgDn Home End · 상위 폴더 ${k('parent')} · 표시 ${k('mark')} · 패널 전환 ${k('switchPane')} · 글자 입력 빠른 이동`, id: '' },
    { label: '$(keyboard) 키 바꾸기', description: 'VSMdir › Keys 설정', id: 'keys' },
    { label: '$(settings-gear) 설정 열기', description: 'F2~F9 사용자 명령, 레이아웃 등', id: 'settings' });
  const pick = await vscode.window.showQuickPick(items, { title: 'VSMdir 메뉴', placeHolder: '실행할 기능을 고르세요', matchOnDescription: true });
  if (!pick || !pick.id) return;
  if (pick.id === 'settings') return vscode.commands.executeCommand('workbench.action.openSettings', 'vsmdir');
  if (pick.id === 'keys') return vscode.commands.executeCommand('workbench.action.openSettings', 'vsmdir.keys');
  A[pick.id]();
};
// 명령 팔레트의 '단축키·메뉴 보기': 창이 닫혀 있으면 먼저 연다
A.help = async () => { if (!panel) await openPanel(); return A.menu(); };

// ---------------------------------------------------------------- 웹뷰
function activate(context) {
  ext = context;
  const reg = (id, fn) => context.subscriptions.push(vscode.commands.registerCommand(id, fn));
  reg('vsmdir.show', () => openPanel());
  // 앞에 떠 있으면 닫고, 아니면 연다
  reg('vsmdir.toggle', () => (panel && panel.active ? panel.dispose() : openPanel()));
  for (const k of Object.keys(A)) reg('vsmdir.' + k, (...a) => A[k](...a));
  // 우클릭 메뉴에서 운영체제마다 이름만 다른 항목
  reg('vsmdir.trash', a => A.delete(a));
  reg('vsmdir.revealMac', a => A.reveal(a));
  reg('vsmdir.propsMac', a => A.props(a));
  // VS Code 탐색기 우클릭: VSMdir에서 열기
  reg('vsmdir.openInVSMdir', uri => (uri?.fsPath ? revealPath(uri.fsPath) : A.revealActive()));

  // Git 상태가 바뀌면 보고 있는 폴더의 표시를 다시 보낸다
  git.init(() => {
    if (!panel) return;
    state.panes.forEach((p, i) => p?.path && !arc.inside(p.path) && post({ type: 'git', pane: i, path: p.path, git: git.statusOf(p.path) }));
  });
  context.subscriptions.push({ dispose: git.dispose });

  context.subscriptions.push(
    // 아이콘 테마나 색 테마(밝은·어두운)가 바뀌면 아이콘을 다시 보낸다
    vscode.window.onDidChangeActiveColorTheme(() => panel && post({ type: 'iconTheme', theme: iconTheme.load(panel.webview) })),
    vscode.workspace.onDidChangeConfiguration(e => {
      if (e.affectsConfiguration('workbench.iconTheme') && panel) post({ type: 'iconTheme', theme: iconTheme.load(panel.webview) });
      if (e.affectsConfiguration('vsmdir.layout')) post({ type: 'layout', layout: cfg().get('layout') });
      if (e.affectsConfiguration('vsmdir.keys') || e.affectsConfiguration('vsmdir.keyPreset')) post({ type: 'keys', keys: keys() });
      if (e.affectsConfiguration('vsmdir.showGrid') || e.affectsConfiguration('vsmdir.fonts')) post({ type: 'look', ...look() });
      if (e.affectsConfiguration('vsmdir.showHidden') || e.affectsConfiguration('vsmdir.showSystem')) post({ type: 'view', ...viewOpts() });
    }),
    vscode.window.onDidChangeActiveTextEditor(ed => { if (ed?.document.uri.scheme === 'file') lastEditorFile = ed.document.uri.fsPath; }),
    vscode.window.onDidCloseTerminal(t => { for (const [k, v] of terminals) if (v === t) terminals.delete(k); }),
  );
}

async function openPanel() {
  if (panel) {
    panel.reveal(panel.viewColumn || vscode.ViewColumn.One);
  } else {
    const media = vscode.Uri.joinPath(ext.extensionUri, 'media');
    const codicons = vscode.Uri.joinPath(ext.extensionUri, 'media', 'codicons');      // npm run vendor 로 복사
    panel = vscode.window.createWebviewPanel(VIEW, 'VSMdir', vscode.ViewColumn.One, {
      enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [media, codicons, ...iconTheme.extensionRoots(), ...ops.drives().map(d => vscode.Uri.file(d)), vscode.Uri.file(os.tmpdir())],
    });
    panel.iconPath = vscode.Uri.joinPath(media, 'vsmdir.svg');
    panel.webview.html = html(panel.webview, media, codicons);
    panel.webview.onDidReceiveMessage(onMessage);
    panel.onDidDispose(() => { panel = undefined; vscode.commands.executeCommand('setContext', 'vsmdir.inputFocus', false); });
  }
}

const viewOpts = () => ({ showHidden: !!cfg().get('showHidden'), showSystem: !!cfg().get('showSystem') });
// 화면 모양: 격자, 영역별 글꼴·크기
const AREAS = ['toolbar', 'pathbar', 'tree', 'list', 'status'];
const look = () => ({
  grid: !!cfg().get('showGrid'),
  fonts: Object.fromEntries(AREAS.map(a => [a, { family: String(cfg().get(`fonts.${a}.family`) || '').trim(), size: Number(cfg().get(`fonts.${a}.size`)) || 0 }])),
});

// 폴더 트리 맨 위: 자주 쓰는 폴더, 그 아래 드라이브(볼륨)
// ---------------------------------------------------------------- 즐겨찾기
// 처음에는 홈·바탕 화면·문서·다운로드·사진을 넣어 두고, 사용자가 더하고 뺀다
const SPECIAL = [['홈', 'home', ''], ['바탕 화면', 'device-desktop', 'Desktop'], ['문서', 'file-text', 'Documents'],
  ['다운로드', 'cloud-download', 'Downloads'], ['사진', 'file-media', 'Pictures']];
function favorites() {
  const saved = ext.globalState.get('favorites');
  return saved || SPECIAL.map(([, , rel]) => path.join(os.homedir(), rel)).filter(p => fs.existsSync(p));
}
async function setFavorites(list) {
  await ext.globalState.update('favorites', list);
  post({ type: 'roots', roots: treeRoots() });
}
// 대상: 트리에서 우클릭한 폴더 → 목록에서 우클릭한 폴더 → 커서의 폴더 → 지금 폴더
function folderArg(arg) {
  if (arg?.path) return arg.path;
  const c = pane()?.cur;
  if (!isBg(arg) && c?.isDir && !c.up) return c.path;
  return cwd();
}
A.addFavorite = async arg => {
  const p = folderArg(arg);
  if (!p) return;
  const list = favorites();
  if (list.some(x => ops.samePath(x, p))) return vscode.window.setStatusBarMessage(`VSMdir: 이미 즐겨찾기에 있습니다 - ${p}`, 3000);
  await setFavorites([...list, p]);
  vscode.window.setStatusBarMessage(`VSMdir: 즐겨찾기에 추가했습니다 - ${p}`, 3000);
};
// VS Code 작업 영역으로 열기: 대상은 folderArg 와 같다(트리 폴더 → 커서의 폴더 → 지금 폴더)
A.openWorkspace = async arg => {
  const dir = folderArg(arg);
  if (!dir) return;
  if (arc.inside(dir)) return vscode.window.setStatusBarMessage('VSMdir: 압축 파일 안의 폴더는 작업 영역으로 열 수 없습니다', 3000);
  const uri = vscode.Uri.file(dir);
  const folders = vscode.workspace.workspaceFolders || [];
  const added = folders.some(f => ops.samePath(f.uri.fsPath, dir));
  const pick = await vscode.window.showQuickPick([
    { label: '$(window) 이 창에서 열기', description: '지금 창의 작업 영역을 이 폴더로 바꿉니다', id: 'here' },
    { label: '$(empty-window) 새 창에서 열기', description: '지금 창은 그대로 둡니다', id: 'new' },
    ...(added ? [] : [{ label: '$(root-folder) 지금 작업 영역에 추가', description: '여러 폴더 작업 영역으로 만듭니다', id: 'add' }]),
  ], { title: `VS Code 작업 영역으로 열기 - ${dir}`, placeHolder: '어디에서 열지 고르세요' });
  if (!pick) return;
  if (pick.id === 'add') {
    if (!vscode.workspace.updateWorkspaceFolders(folders.length, 0, { uri })) err('작업 영역에 폴더를 추가하지 못했습니다');
    return;
  }
  vscode.commands.executeCommand('vscode.openFolder', uri, { forceNewWindow: pick.id === 'new' });
};
// 폴더 안에서 검색: VS Code '파일에서 찾기'를 이 폴더로 범위를 좁혀 연다 (작업 영역 밖 폴더도 절대 경로로 찾는다)
A.searchInFolder = arg => {
  const dir = folderArg(arg);
  if (!dir) return;
  if (arc.inside(dir)) return vscode.window.setStatusBarMessage('VSMdir: 압축 파일 안에서는 검색할 수 없습니다', 3000);
  vscode.commands.executeCommand('workbench.action.findInFiles', { filesToInclude: dir, triggerSearch: false });
};

// 편집 중인 파일 위치로 이동. VSMdir 창이 앞에 있으면 activeTextEditor 가 없으므로 마지막 편집기 파일을 기억해 둔다
let lastEditorFile = null, pendingReveal = null;
function editorFile() {
  const ed = vscode.window.activeTextEditor;
  if (ed && ed.document.uri.scheme === 'file') return ed.document.uri.fsPath;
  if (lastEditorFile && fs.existsSync(lastEditorFile)) return lastEditorFile;
  for (const g of vscode.window.tabGroups.all) {
    const u = g.activeTab?.input?.uri;
    if (u?.scheme === 'file' && fs.existsSync(u.fsPath)) return u.fsPath;
  }
  return null;
}
// 폴더면 그 폴더로, 파일이면 그 파일이 든 폴더로 가서 커서를 그 파일에 둔다
async function revealPath(p) {
  const dir = isDirPath(p) ? p : path.dirname(p), name = dir === p ? undefined : path.basename(p);
  if (panel) { go(dir, state.active, name); panel.reveal(panel.viewColumn); return; }
  pendingReveal = { dir, name };          // 창을 새로 열면 init 에서 이 폴더로 시작한다
  await openPanel();
}
A.revealActive = () => {
  const f = editorFile();
  if (!f) return vscode.window.setStatusBarMessage('VSMdir: 편집기에 열린 파일이 없습니다', 3000);
  return revealPath(f);
};

// Git: 변경 내용 보기·스테이징·변경 되돌리기 (VS Code 내장 Git 확장 API)
A.gitDiff = async () => {
  const c = pane()?.cur;
  if (!c || c.up || isDirPath(c.path) || arc.inside(c.path)) return;
  const d = git.diffOf(c.path);
  const opts = { preview: true, viewColumn: vscode.ViewColumn.Beside };
  if (d) vscode.commands.executeCommand('vscode.diff', d.left, d.right, d.title, opts);
  else vscode.commands.executeCommand('vscode.open', vscode.Uri.file(c.path), opts);     // 새 파일은 비교할 원본이 없다
};
A.gitStage = async () => {
  const groups = git.changesUnder(selection()).filter(g => g.work.length);
  if (!groups.length) return vscode.window.setStatusBarMessage('VSMdir: 스테이징할 변경이 없습니다', 3000);
  try { for (const g of groups) await g.repo.add(g.work); } catch (e) { return err(e); }
  vscode.window.setStatusBarMessage(`VSMdir: ${groups.reduce((n, g) => n + g.work.length, 0)}개 파일을 스테이징했습니다`, 3000);
};
A.gitDiscard = async () => {
  const groups = git.changesUnder(selection()).filter(g => g.work.length);
  if (!groups.length) return vscode.window.setStatusBarMessage('VSMdir: 되돌릴 변경이 없습니다', 3000);
  const files = groups.flatMap(g => g.work);
  const list = files.slice(0, 10).map(f => path.basename(f)).join(', ') + (files.length > 10 ? ` 외 ${files.length - 10}개` : '');
  const ok = await vscode.window.showWarningMessage(`파일 ${files.length}개의 변경을 되돌릴까요?`,
    { modal: true, detail: `${list}\n\n되돌린 변경은 복구할 수 없습니다. 아직 Git에 없는 새 파일은 삭제됩니다.` }, '변경 되돌리기');
  if (ok !== '변경 되돌리기') return;
  try { for (const g of groups) await g.repo.clean(g.work); } catch (e) { return err(e); }
  refresh();
};

A.removeFavorite = async arg => {
  const p = arg?.path || cwd();
  await setFavorites(favorites().filter(x => !ops.samePath(x, p)));
};

function treeRoots() {
  const home = os.homedir();
  // 지금 창의 작업 폴더(workspace)는 늘 맨 위에 둔다. 저장하지 않고 창마다 바뀐다
  const ws = (vscode.workspace.workspaceFolders || []).map(w => ({ label: w.name, icon: 'root-folder', path: w.uri.fsPath, group: 'quick', ws: true }));
  const fav = favorites().filter(p => fs.existsSync(p) && !ws.some(w => ops.samePath(w.path, p))).map(p => {
    const k = SPECIAL.find(([, , rel]) => ops.samePath(path.join(home, rel), p));
    return { label: k ? k[0] : path.basename(p) || p, icon: k ? k[1] : 'star-full', path: p, group: 'quick', fav: true };
  });
  const quick = [...ws, ...fav];
  const seen = new Set();
  const drives = ops.drives().filter(d => {
    if (ops.samePath(d, home)) return false;
    let real = d;
    try { real = fs.realpathSync(d); } catch { /* 무시 */ }
    if (seen.has(real)) return false;             // Mac의 /Volumes/Macintosh HD 는 / 와 같다
    seen.add(real);
    return true;
  }).map(d => ({
    label: ops.isWin ? `${d.slice(0, 2)} 드라이브` : d === '/' ? (ops.isMac ? 'Macintosh HD' : '/') : path.basename(d),
    icon: 'server', path: d, group: 'drive',
  }));
  return [...quick, ...drives];
}

async function onMessage(m) {
  switch (m.type) {
    case 'ready': {
      const ws = vscode.workspace.workspaceFolders;
      const start = ws ? ws[0].uri.fsPath : os.homedir();
      const saved = ext.globalState.get('paths', []);
      // 마지막으로 보던 폴더에서 다시 연다. 그 폴더가 없어졌으면 작업 폴더(없으면 홈)에서 연다
      const ok = p => p && fs.existsSync(p);
      const left = ok(saved[0]) ? saved[0] : start;
      const paths = [left, ok(saved[1]) ? saved[1] : left];
      const focus = pendingReveal?.name;
      if (pendingReveal) { paths[0] = pendingReveal.dir; pendingReveal = null; }
      // 패널별 탭: 없어진 폴더는 뺀다 (압축 파일 안 경로는 압축 파일이 있으면 둔다)
      const okv = p => ok(p) || !!arc.split(p);
      const tabs = (ext.globalState.get('tabs') || []).map(t => t && Array.isArray(t.list) ? { list: t.list.filter(okv), cur: t.cur } : null);
      post({
        type: 'init', layout: cfg().get('layout'), keys: keys(), paths, tabs, drives: ops.drives(), roots: treeRoots(),
        sep: path.sep, platform: process.platform, ...viewOpts(), look: look(), iconTheme: panel && iconTheme.load(panel.webview),
        focus, pdfjs: panel && panel.webview.asWebviewUri(vscode.Uri.joinPath(ext.extensionUri, 'media', 'pdfjs')).toString(),
      });
      break;
    }
    case 'subdirs': {
      let dirs = [];
      try { dirs = arc.inside(m.path) ? await arc.subdirs(m.path) : await ops.subdirs(m.path); } catch { /* 열 수 없는 폴더 */ }
      post({ type: 'subdirs', id: m.id, path: m.path, dirs });
      break;
    }
    case 'drop': drop(m.paths, m.dest, m.mode); break;
    case 'dropData': dropData(m.files, m.dest); break;
    case 'list':
      try {
        const p = path.resolve(m.path);
        const r = arc.inside(p) ? await arc.list(p) : await ops.list(p);
        post({ type: 'list', pane: m.pane, focusName: m.focusName, git: r.archive ? null : git.statusOf(r.path), ...r });
      }
      catch (e) { post({ type: 'error', pane: m.pane, message: e.message }); }
      break;
    case 'state':
      state = m;
      ext.globalState.update('paths', m.panes.map(p => p.path));
      if (m.tabs) ext.globalState.update('tabs', m.tabs);
      break;
    case 'openFile': openItem(m.path); break;
    case 'preview': post({ type: 'preview', id: m.id, ...(await preview(m.path)) }); break;
    case 'action': if (A[m.name]) A[m.name](m.arg); break;
    case 'inputFocus': vscode.commands.executeCommand('setContext', 'vsmdir.inputFocus', m.value); break;
  }
}

function html(webview, media, codicons) {
  const u = (base, f) => webview.asWebviewUri(vscode.Uri.joinPath(base, f));
  const nonce = Math.random().toString(36).slice(2);
  return `<!DOCTYPE html>
<html lang="ko"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; font-src ${webview.cspSource}; img-src ${webview.cspSource}; media-src ${webview.cspSource}; style-src ${webview.cspSource} 'nonce-${nonce}'; script-src 'nonce-${nonce}' ${webview.cspSource} 'wasm-unsafe-eval'; worker-src blob: ${webview.cspSource}; connect-src ${webview.cspSource};">
<link rel="stylesheet" href="${u(codicons, 'codicon.css')}">
<link rel="stylesheet" href="${u(media, 'main.css')}">
<style nonce="${nonce}" id="fi-css"></style>
</head><body>
<div id="toolbar"></div>
<div id="main"><div id="panes"></div><div class="psplit"></div><div id="preview"></div></div>
<script nonce="${nonce}" src="${u(media, 'main.js')}"></script>
<script nonce="${nonce}" src="${u(media, 'nav.js')}"></script>
<script nonce="${nonce}" src="${u(media, 'extra.js')}"></script>
</body></html>`;
}

function deactivate() {}

module.exports = { activate, deactivate };
