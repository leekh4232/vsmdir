// VSMdir 웹뷰: 경로 표시줄(주소 표시줄)과 폴더 트리. main.js 의 전역(vscode, $, go, panes …)을 쓴다

// ---------------------------------------------------------------- 하위 폴더 요청
const pendingDirs = new Map();
let dirReq = 0;
function subdirs(path) {
  return new Promise(res => {
    const id = ++dirReq;
    pendingDirs.set(id, res);
    vscode.postMessage({ type: 'subdirs', id, path });
  });
}
function onSubdirs(m) {
  const r = pendingDirs.get(m.id);
  if (r) { pendingDirs.delete(m.id); r(m.dirs || []); }
}
const samePath = (a, b) => (platform === 'linux' ? a === b : a.toLowerCase() === b.toLowerCase());
const withSep = s => (s.endsWith(sep) ? s : s + sep);
const isUnder = (child, parent) => samePath(child, parent) || child.toLowerCase().startsWith(withSep(parent).toLowerCase());

// ---------------------------------------------------------------- 드롭다운 (경로 표시줄용)
let popup = null;
function closePopup(refocus) {
  if (!popup) return;
  popup.el.remove();
  popup.anchor?.classList.remove('open');
  popup = null;
  if (refocus) focusPane();
}
function openPopup(anchor, items, onPick) {
  closePopup();
  const el = document.createElement('div');
  el.className = 'popup';
  el.tabIndex = 0;
  el.dataset.vscodeContext = '{"preventDefaultContextMenuItems":true}';
  el.innerHTML = items.length
    ? items.map((it, i) => `<div class="pitem${it.dim ? ' dim' : ''}" data-i="${i}">${it.icon ? `<i class="codicon codicon-${it.icon}"></i>` : iconHtml(it.label, true, false)}<span>${esc(it.label)}</span></div>`).join('')
    : '<div class="pempty">하위 폴더 없음</div>';
  document.body.appendChild(el);
  const r = anchor.getBoundingClientRect();
  el.style.top = r.bottom + 2 + 'px';
  el.style.maxHeight = Math.max(120, innerHeight - r.bottom - 12) + 'px';
  el.style.left = Math.max(4, Math.min(r.left, innerWidth - el.offsetWidth - 8)) + 'px';
  anchor.classList.add('open');
  let cur = Math.max(0, items.findIndex(x => x.active));
  const paintPopup = () => {
    el.querySelectorAll('.pitem').forEach((d, i) => d.classList.toggle('sel', i === cur));
    el.querySelector('.pitem.sel')?.scrollIntoView({ block: 'nearest' });
  };
  const pick = i => { closePopup(); if (items[i]) onPick(items[i]); };
  el.addEventListener('mousemove', e => { const d = e.target.closest('.pitem'); if (d && +d.dataset.i !== cur) { cur = +d.dataset.i; paintPopup(); } });
  el.addEventListener('click', e => { const d = e.target.closest('.pitem'); if (d) pick(+d.dataset.i); });
  el.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') cur = Math.min(items.length - 1, cur + 1);
    else if (e.key === 'ArrowUp') cur = Math.max(0, cur - 1);
    else if (e.key === 'Home') cur = 0;
    else if (e.key === 'End') cur = items.length - 1;
    else if (e.key === 'Enter') { pick(cur); e.preventDefault(); e.stopPropagation(); return; }
    else if (e.key === 'Escape' || e.key === 'Tab') { closePopup(true); e.preventDefault(); e.stopPropagation(); return; }
    else if (e.key.length === 1) {
      const k = e.key.toLowerCase();
      for (let j = 1; j <= items.length; j++) {
        const idx = (cur + j) % items.length;
        if (items[idx].label.toLowerCase().startsWith(k)) { cur = idx; break; }
      }
    } else return;
    paintPopup();
    e.preventDefault();
    e.stopPropagation();
  });
  popup = { el, anchor };
  paintPopup();
  el.focus();
}
document.addEventListener('mousedown', e => { if (popup && !popup.el.contains(e.target) && !popup.anchor.contains(e.target)) closePopup(); }, true);
window.addEventListener('blur', () => closePopup());

// ---------------------------------------------------------------- 경로 표시줄
function splitPath(full) {
  let root = '/';
  if (platform === 'win32') {
    const m = full.match(/^([A-Za-z]:\\|\\\\[^\\]+\\[^\\]+\\?)/);
    root = m ? m[1] : full;
  }
  const parts = [{ name: platform === 'win32' ? root.replace(/\\$/, '') : '/', path: root, root: true }];
  let acc = root;
  for (const seg of full.slice(root.length).split(sep).filter(Boolean)) {
    acc = join(acc, seg);
    parts.push({ name: seg, path: acc });
  }
  return parts;
}

function renderCrumbs(p) {
  if (!p.el || !p.data) return;
  const box = $('.crumbs', p.el);
  const parts = splitPath(p.data.path);
  p.crumbParts = parts;
  box.innerHTML = '<button class="crumb more" title="상위 경로" hidden>«</button>' + parts.map((c, i) =>
    `<span class="seg" data-i="${i}"><button class="crumb" data-i="${i}">${c.root ? '<i class="codicon codicon-server"></i>' : ''}${esc(c.name)}</button>`
    + `<button class="chev" data-i="${i}" title="하위 폴더"><i class="codicon codicon-chevron-right"></i></button></span>`).join('');
  fitCrumbs(p);
}

// 경로가 길어 넘치면 앞쪽 폴더부터 « 버튼 안으로 접는다
function fitCrumbs(p) {
  if (!p.el || !p.crumbParts) return;
  const box = $('.crumbs', p.el);
  const segs = [...box.querySelectorAll('.seg')], more = $('.more', box);
  segs.forEach(s => { s.hidden = false; });
  more.hidden = true;
  let k = 0;
  while (box.scrollWidth > box.clientWidth + 1 && k < segs.length - 1) {
    segs[k++].hidden = true;
    more.hidden = false;
  }
  p.hiddenCrumbs = k;
}

function wireCrumbs(p) {
  const bar = $('.crumbs', p.el), input = $('.path', p.el);
  bar.addEventListener('click', async e => {
    setActive(p.i);
    const crumb = e.target.closest('.crumb'), chev = e.target.closest('.chev');
    if (chev) {
      if (chev.classList.contains('open')) return closePopup(true);
      const part = p.crumbParts[+chev.dataset.i], next = p.crumbParts[+chev.dataset.i + 1];
      const dirs = (await subdirs(part.path)).filter(shown);
      openPopup(chev, dirs.map(d => ({ label: d.name, path: join(part.path, d.name), dim: d.hidden || d.system, active: next && samePath(next.name, d.name) })),
        it => go(p, it.path));
    } else if (crumb && crumb.classList.contains('more')) {
      if (crumb.classList.contains('open')) return closePopup(true);
      const hidden = p.crumbParts.slice(0, p.hiddenCrumbs).reverse();
      openPopup(crumb, hidden.map(c => ({ label: c.root ? c.path : c.name, path: c.path, icon: c.root ? 'server' : 'folder' })), it => go(p, it.path));
    } else if (crumb) {
      go(p, p.crumbParts[+crumb.dataset.i].path);
      focusPane();
    } else {
      editPath(p);           // 빈 곳을 누르면 경로를 직접 입력 (탐색기와 같음)
    }
  });
  input.addEventListener('focus', () => { setActive(p.i); vscode.postMessage({ type: 'inputFocus', value: true }); });
  input.addEventListener('blur', () => {
    vscode.postMessage({ type: 'inputFocus', value: false });
    p.el.classList.remove('editing');
    fitCrumbs(p);
  });
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter') { go(p, input.value.trim()); focusPane(); }
    else if (e.key === 'Escape') focusPane();
    e.stopPropagation();
  });
  $('.btn-up', p.el).addEventListener('click', () => { setActive(p.i); goUp(p); focusPane(); });
  $('.btn-tree', p.el).addEventListener('click', () => { setActive(p.i); toggleTree(p); });
}

function editPath(p) {
  if (!p.el || !p.data) return;
  const input = $('.path', p.el);
  p.el.classList.add('editing');
  input.value = p.data.path;
  input.focus();
  input.select();
}

// ---------------------------------------------------------------- 폴더 트리
// 노드: { name, path, icon, depth, group, expanded, children(null=아직 안 읽음), hidden, system }
let treeRoots = [];
const ui = vscode.getState() || {};      // 패널별 트리 열림·폭을 기억한다
const saveUi = () => vscode.setState(ui);
ui.trees = ui.trees || [{ open: true, width: 230 }, { open: true, width: 230 }];

function initTree(p) {
  p.tree = p.tree || {
    nodes: treeRoots.map(r => ({ name: r.label, path: r.path, icon: r.icon, depth: 0, group: r.group, fav: r.fav, ws: r.ws, expanded: false, children: null })),
    flat: [], sel: null,
  };
}

function flatten(p) {
  const out = [];
  const walk = (list) => {
    for (const n of list) {
      if (n.depth > 0 && !shown(n)) continue;
      out.push(n);
      if (n.expanded && n.children) walk(n.children);
    }
  };
  walk(p.tree.nodes);
  p.tree.flat = out;
  return out;
}

function renderTree(p) {
  if (!p.el) return;
  const box = $('.tree', p.el);
  const st = ui.trees[p.i];
  p.el.classList.toggle('tree-open', st.open);
  p.el.style.setProperty('--tree-w', st.width + 'px');
  $('.btn-tree', p.el).classList.toggle('on', st.open);
  if (!st.open) return;
  initTree(p);
  const flat = flatten(p);
  // 위(자주 쓰는 폴더)와 아래(드라이브)를 따로 스크롤되는 두 영역에 나눠 그린다
  if (!$('.tquick', box)) {
    box.innerHTML = '<div class="tsec tquick"></div><div class="tsplit" title="끌어서 크기 조절"></div><div class="tsec tdrive"></div>';
    wireTreeSplit(p);
  }
  // 높이를 조절한 적이 없으면 내용만큼 (최대 트리 높이의 40%)
  $('.tquick', box).style.height = st.quickH ? st.quickH + 'px' : '';
  const html = { quick: '', drive: '' };
  let group = 'quick';
  flat.forEach((n, i) => {
    if (n.depth === 0) group = n.group === 'drive' ? 'drive' : 'quick';
    const leaf = n.children && !n.children.some(shown);
    // 들여쓰기는 깊이만큼 칸(.ind)을 넣어 만든다. 웹뷰 보안 정책이 style 속성을 막아 padding 으로는 안 된다
    // 우클릭 메뉴(VS Code가 띄움)에 넘길 정보: 어느 폴더인지, 즐겨찾기·작업 폴더인지
    const ctx = esc(JSON.stringify({ webviewSection: 'treeItem', path: n.path, isFavorite: !!n.fav, isWorkspace: !!n.ws, preventDefaultContextMenuItems: true }));
    html[group] += `<div class="trow${n === p.tree.sel ? ' sel' : ''}${n.hidden || n.system ? ' dim' : ''}" data-i="${i}" data-vscode-context="${ctx}">`
      + '<span class="ind"></span>'.repeat(n.depth)
      + `<i class="codicon tchev codicon-chevron-${n.expanded ? 'down' : 'right'}${leaf ? ' leaf' : ''}"></i>`
      + (n.depth ? iconHtml(n.name, true, n.expanded) : `<i class="codicon codicon-${n.icon || 'folder'}"></i>`)
      + `<span class="tname">${esc(n.name)}</span></div>`;
  });
  $('.tquick', box).innerHTML = html.quick;
  $('.tdrive', box).innerHTML = html.drive;
  box.querySelector('.trow.sel')?.scrollIntoView({ block: 'nearest' });
}

// 두 영역 사이 경계선을 위아래로 끌어 위 영역 높이를 바꾼다
function wireTreeSplit(p) {
  const box = $('.tree', p.el);
  $('.tsplit', box).addEventListener('mousedown', e => {
    e.preventDefault();
    const q = $('.tquick', box), startY = e.clientY, startH = q.offsetHeight;
    const onMove = ev => {
      const h = Math.round(Math.max(44, Math.min(box.clientHeight - 60, startH + ev.clientY - startY)));
      ui.trees[p.i].quickH = h;
      q.style.height = h + 'px';
    };
    const onUp = () => { document.removeEventListener('mousemove', onMove); document.removeEventListener('mouseup', onUp); saveUi(); };
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  });
}

async function expand(p, n, open = true) {
  if (open && !n.children) {
    const dirs = await subdirs(n.path);
    n.children = dirs.map(d => ({ name: d.name, path: join(n.path, d.name), icon: 'folder', depth: n.depth + 1, expanded: false, children: null, hidden: d.hidden, system: d.system }));
  }
  n.expanded = open;
}

// 목록이 다른 폴더로 옮겨 가면 트리도 그 폴더까지 펼쳐 표시한다. 드라이브 쪽 트리를 우선한다
async function revealInTree(p) {
  if (!p.el || !p.data || !ui.trees[p.i].open) return;
  initTree(p);
  const target = p.data.path, seq = p.revealSeq = (p.revealSeq || 0) + 1;
  const cands = p.tree.nodes.filter(n => isUnder(target, n.path))
    .sort((a, b) => (a.group === 'drive') - (b.group === 'drive') || a.path.length - b.path.length).reverse();
  let n = cands[0];
  if (!n) { p.tree.sel = null; return renderTree(p); }
  while (!samePath(n.path, target)) {
    await expand(p, n, true);
    if (seq !== p.revealSeq) return;  // 그사이 다른 폴더로 옮겨 갔으면 그만둔다
    const next = n.children.find(c => isUnder(target, c.path));
    if (!next) break;
    n = next;
  }
  p.tree.sel = n;
  renderTree(p);
}

function wireTree(p) {
  const box = $('.tree', p.el);
  box.dataset.vscodeContext = '{"preventDefaultContextMenuItems":true}';
  box.addEventListener('click', async e => {
    setActive(p.i);
    const row = e.target.closest('.trow');
    if (!row) return;
    const n = p.tree.flat[+row.dataset.i];
    if (e.target.classList.contains('tchev')) {
      await expand(p, n, !n.expanded);
      renderTree(p);
    } else {
      p.tree.sel = n;
      renderTree(p);
      go(p, n.path);
    }
  });
  // 우클릭: 메뉴는 VS Code가 띄운다. 어느 폴더의 메뉴인지 보이게 그 줄에 테두리를 그린다
  box.addEventListener('contextmenu', e => {
    setActive(p.i);
    box.querySelector('.trow.ctx')?.classList.remove('ctx');
    e.target.closest('.trow')?.classList.add('ctx');
  });
  const clearCtx = () => box.querySelector('.trow.ctx')?.classList.remove('ctx');
  document.addEventListener('mousedown', clearCtx);
  window.addEventListener('focus', clearCtx);
  box.addEventListener('dblclick', async e => {
    const row = e.target.closest('.trow');
    if (!row || e.target.classList.contains('tchev')) return;
    const n = p.tree.flat[+row.dataset.i];
    await expand(p, n, !n.expanded);
    renderTree(p);
  });
  // 키보드: ↑↓ 이동(목록도 따라감), → 펼치기·첫 하위로, ← 접기·상위로, Enter 목록으로 포커스
  box.addEventListener('keydown', async e => {
    const flat = p.tree.flat;
    let i = flat.indexOf(p.tree.sel);
    const n = flat[i];
    if (e.key === 'ArrowDown') i = Math.min(flat.length - 1, i + 1);
    else if (e.key === 'ArrowUp') i = Math.max(0, i - 1);
    else if (e.key === 'ArrowRight' && n) {
      if (!n.expanded) { await expand(p, n, true); renderTree(p); }
      else if (n.children?.some(shown)) i += 1;
    } else if (e.key === 'ArrowLeft' && n) {
      if (n.expanded) { n.expanded = false; renderTree(p); }
      else { for (let j = i - 1; j >= 0; j--) if (flat[j].depth < n.depth) { i = j; break; } }
    } else if (e.key === 'Enter') { focusPane(); e.preventDefault(); e.stopPropagation(); return; }
    else return;
    e.preventDefault();
    e.stopPropagation();
    const target = p.tree.flat[i];
    if (target && target !== p.tree.sel) { p.tree.sel = target; renderTree(p); go(p, target.path); }
  });
  // 트리와 목록 사이 경계선을 끌어 폭을 바꾼다
  $('.splitter', p.el).addEventListener('mousedown', e => {
    e.preventDefault();
    const startX = e.clientX, startW = ui.trees[p.i].width;
    const onMove = ev => {
      const w = Math.max(120, Math.min(p.el.clientWidth * 0.6, startW + ev.clientX - startX));
      ui.trees[p.i].width = Math.round(w);
      p.el.style.setProperty('--tree-w', w + 'px');
    };
    const onUp = () => { document.removeEventListener('mousemove', onMove); document.removeEventListener('mouseup', onUp); saveUi(); fitCrumbs(p); };
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  });
}

function toggleTree(p) {
  ui.trees[p.i].open = !ui.trees[p.i].open;
  saveUi();
  renderTree(p);
  revealInTree(p);
  fitCrumbs(p);
}

// ---------------------------------------------------------------- 끌어다 놓기
// 패널 사이: 표시한 항목(없으면 끈 항목)을 옮긴다. 같은 드라이브면 이동, 다른 드라이브면 복사 (탐색기와 같음)
//   Ctrl(Mac은 Option)을 누르고 놓으면 복사, Shift(Mac은 Cmd)를 누르고 놓으면 이동
// 탐색기·Finder에서 끌어온 파일: 경로를 알 수 있으면 같은 규칙으로, 모르면 내용을 받아 복사한다
const DND = 'application/x-vsmdir';
let dragPaths = null;

function dropTarget(p, e) {
  const row = e.target.closest('tr.row'), trow = e.target.closest('.trow');
  if (row) {
    const it = p.items[+row.dataset.i];
    if (it?.isDir) return { el: row, path: it.path };
  }
  if (trow) return { el: trow, path: p.tree.flat[+trow.dataset.i].path };
  if (e.target.closest('.wrap') && p.data) return { el: $('.wrap', p.el), path: p.data.path };
  return null;
}
let dropEl = null;
const setDropEl = el => { if (dropEl !== el) { dropEl?.classList.remove('drop'); dropEl = el; el?.classList.add('drop'); } };

function wireDnd(p) {
  const body = $('tbody', p.el), area = $('.body', p.el);
  body.addEventListener('dragstart', e => {
    const tr = e.target.closest('tr.row');
    const i = +tr.dataset.i;
    if (!p.marked.has(i)) { p.marked.clear(); p.cur = i; paint(p); }
    const sel = p.marked.size ? [...p.marked].map(k => p.items[k]) : [p.items[i]];
    dragPaths = sel.filter(x => !x.up).map(x => x.path);
    e.dataTransfer.effectAllowed = 'copyMove';
    e.dataTransfer.setData(DND, JSON.stringify(dragPaths));
    e.dataTransfer.setData('text/plain', dragPaths.join('\n'));
    e.dataTransfer.setData('text/uri-list', dragPaths.map(x => 'file:///' + x.replace(/\\/g, '/').replace(/^\//, '').split('/').map(encodeURIComponent).join('/').replace(/^([A-Za-z])%3A/, '$1:')).join('\r\n'));
  });
  body.addEventListener('dragend', () => { dragPaths = null; setDropEl(null); });

  // dragenter·dragover에서 preventDefault 해야 VS Code가 드롭을 가로채지 않고 이 화면이 받는다
  const over = e => {
    const t = dropTarget(p, e);
    const types = [...e.dataTransfer.types];
    if (!t || !(types.includes(DND) || types.includes('Files') || types.includes('text/uri-list'))) { setDropEl(null); return; }
    if (dragPaths && dragPaths.some(x => samePath(x, t.path))) { setDropEl(null); e.dataTransfer.dropEffect = 'none'; e.preventDefault(); e.stopPropagation(); return; }
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = copyKey(e) ? 'copy' : 'move';
    setDropEl(t.el);
  };
  area.addEventListener('dragenter', over);
  area.addEventListener('dragover', over);
  area.addEventListener('dragleave', e => { if (!area.contains(e.relatedTarget)) setDropEl(null); });
  area.addEventListener('drop', async e => {
    const t = dropTarget(p, e);
    setDropEl(null);
    if (!t) return;
    e.preventDefault();
    e.stopPropagation();
    setActive(p.i);
    const mode = copyKey(e) ? 'copy' : moveKey(e) ? 'move' : 'auto';
    const own = e.dataTransfer.getData(DND);
    if (own) return vscode.postMessage({ type: 'drop', paths: JSON.parse(own), dest: t.path, mode });
    const uris = e.dataTransfer.getData('text/uri-list').split(/\r?\n/).filter(u => u.startsWith('file:'));
    if (uris.length) return vscode.postMessage({ type: 'drop', paths: uris.map(fileUriToPath), dest: t.path, mode });
    const files = await readDropped(e.dataTransfer);
    if (files.length) vscode.postMessage({ type: 'dropData', files, dest: t.path });
  });
}
const copyKey = e => (platform === 'darwin' ? e.altKey : e.ctrlKey);
const moveKey = e => (platform === 'darwin' ? e.metaKey : e.shiftKey);

function fileUriToPath(u) {
  let s = decodeURIComponent(new URL(u).pathname);
  if (platform === 'win32') s = s.replace(/^\/([A-Za-z]:)/, '$1').replace(/\//g, '\\');
  return s;
}

// 경로 없이 들어온 파일·폴더를 내용째 읽는다 (폴더는 안까지 모두)
async function readDropped(dt) {
  const out = [];
  const readFile = entry => new Promise(res => entry.file(res, () => res(null)));
  const readDir = entry => new Promise(res => {
    const r = entry.createReader(), all = [];
    const next = () => r.readEntries(list => (list.length ? (all.push(...list), next()) : res(all)), () => res(all));
    next();
  });
  const walk = async (entry, rel) => {
    if (entry.isFile) {
      const f = await readFile(entry);
      if (f) out.push({ rel: rel + entry.name, data: new Uint8Array(await f.arrayBuffer()) });
    } else if (entry.isDirectory) {
      for (const c of await readDir(entry)) await walk(c, rel + entry.name + '/');
    }
  };
  const entries = [...dt.items].map(it => it.webkitGetAsEntry && it.webkitGetAsEntry()).filter(Boolean);
  if (entries.length) for (const en of entries) await walk(en, '');
  else for (const f of dt.files) out.push({ rel: f.name, data: new Uint8Array(await f.arrayBuffer()) });
  return out;
}
