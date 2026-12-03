// VS Code 내장 Git 확장의 상태를 읽어, 폴더 안 항목마다 Git 표시(M·U·A·D·!)를 붙인다.
// 하위에 바뀐 파일이 있는 폴더도 탐색기처럼 같은 색으로 표시한다
const vscode = require('vscode');
const path = require('path');

let api = null;
const listeners = [];

// Git 상태 번호 → 표시 글자 (vscode.git API 의 Status 순서)
const CODE = {
  0: 'M', 1: 'A', 2: 'D', 3: 'M', 4: 'A', 5: 'M', 6: 'D', 7: 'U', 9: 'A', 10: 'M', 11: 'M',
  12: '!', 13: '!', 14: '!', 15: '!', 16: '!', 17: '!', 18: '!',
};
const RANK = { '!': 4, M: 3, D: 2, A: 1, U: 1 };

async function init(onChange) {
  const ext = vscode.extensions.getExtension('vscode.git');
  if (!ext) return;
  try {
    const exp = ext.isActive ? ext.exports : await ext.activate();
    api = exp.getAPI(1);
  } catch { return; }
  let timer;
  const fire = () => { clearTimeout(timer); timer = setTimeout(onChange, 400); };
  const watch = repo => listeners.push(repo.state.onDidChange(fire));
  api.repositories.forEach(watch);
  listeners.push(api.onDidOpenRepository(r => { watch(r); fire(); }));
}

const norm = p => (process.platform === 'linux' ? p : p.toLowerCase());

// 폴더 dir 안 항목 이름 → 표시 글자
function statusOf(dir) {
  if (!api) return null;
  const repo = api.getRepository(vscode.Uri.file(dir));
  if (!repo) return null;
  const s = repo.state;
  const changes = [...s.mergeChanges, ...s.indexChanges, ...s.workingTreeChanges, ...(s.untrackedChanges || [])];
  const base = norm(dir.endsWith(path.sep) ? dir : dir + path.sep);
  const map = {};
  for (const c of changes) {
    const code = CODE[c.status];
    if (!code) continue;
    const fp = c.uri.fsPath;
    if (!norm(fp).startsWith(base)) continue;
    const rest = fp.slice(base.length).split(/[\\/]/);
    const name = norm(rest[0]);        // 웹뷰에서도 같은 규칙(Windows·Mac은 소문자)으로 찾는다
    // 바로 안의 파일이면 그 표시를, 하위 폴더 안이면 폴더에 가장 중요한 표시를 단다
    const cur = map[name];
    if (rest.length > 1) { if (!cur || RANK[code] > RANK[cur.c]) map[name] = { c: code, dir: true }; }
    else if (!cur || cur.dir || RANK[code] > RANK[cur.c]) map[name] = { c: code };
  }
  return map;
}

module.exports = { init, statusOf, dispose: () => listeners.forEach(l => l.dispose()) };
