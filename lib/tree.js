// 사이드바(활동 막대의 VSMdir)에 보이는 폴더 트리. VS Code 기본 트리 보기로 그린다
// 보기 제목 줄의 두 버튼으로 내용을 바꾼다 (탭 대신)
//  - fs: 전체 파일 시스템. '즐겨찾기'·'최근 폴더'·'드라이브' 묶음 아래에 폴더
//  - ws: VS Code 작업 영역. 작업 영역 폴더만
const vscode = require('vscode');
const path = require('path');
const ops = require('./fsops');

const MODES = { fs: '전체 파일 시스템', ws: 'VS Code 작업 영역' };
const nkey = p => (ops.isWin || ops.isMac ? p.toLowerCase() : p);
const isUnder = (child, parent) => {
  const c = nkey(child), p = nkey(parent);
  return c === p || c.startsWith(p.endsWith(path.sep) ? p : p + path.sep);
};

class FolderTree {
  // groups(mode): [{ id, label, icon, rank, roots: [{ label, icon, path, fav, ws, recent }] }]. label 이 없으면 묶음 없이 뿌리를 바로 보인다
  // rank: 목록 폴더를 트리에서 찾을 때 먼저 볼 묶음(작을수록 먼저). 없으면 순서대로
  // opts: { shown(dirent), drop(paths, dest) }
  constructor(groups, opts) {
    this.groupsFn = groups;
    this.opts = opts;
    this.mode = 'fs';
    // 보기를 바꿔도 펼친 폴더·접은 묶음·고른 폴더를 보기마다 기억한다 (마디 key 로)
    this.opened = { fs: new Set(), ws: new Set() };
    this.closedGroups = new Set();
    this.lastSel = { fs: null, ws: null };
    this.nodes = new Map();
    this.top = null;
    this.changed = new vscode.EventEmitter();
    this.onDidChangeTreeData = this.changed.event;
    // 끌어다 놓기: 트리 폴더 ↔ 목록·탐색기·Finder
    this.dragMimeTypes = ['text/uri-list'];
    this.dropMimeTypes = ['text/uri-list'];
  }

  // 같은 폴더가 여러 뿌리 아래에 나올 수 있어서(홈과 바탕 화면 등) 뿌리 경로까지 묶어 구별한다
  node(root, p, extra) {
    const key = this.mode + '|' + nkey(root) + '|' + nkey(p);
    let n = this.nodes.get(key);
    if (!n) { n = { key, root, path: p }; this.nodes.set(key, n); }
    return Object.assign(n, extra);
  }

  refresh() {
    this.nodes.clear();
    this.top = null;
    this.changed.fire();
  }

  // 맨 위 마디(묶음 또는 뿌리)와 모든 뿌리. 뿌리의 rank 는 reveal 때 우선순위(작을수록 먼저)
  build() {
    if (this.top) return;
    this.top = [];
    this.roots = [];
    this.groupsFn(this.mode).forEach((g, i) => {
      const rank = g.rank ?? i;
      const group = g.label ? { key: `${this.mode}|group|${g.label}`, id: g.id, isGroup: true, label: g.label, icon: g.icon, kids: [] } : null;
      for (const r of g.roots) {
        // 같은 폴더가 즐겨찾기와 최근 폴더에 함께 있을 수 있어 묶음 id 를 뿌리 key 에 넣는다
        const n = this.node((g.id || '') + '>' + r.path, r.path, { isRoot: true, label: r.label, icon: r.icon, fav: !!r.fav, ws: !!r.ws, recent: !!r.recent, rank, parent: group || undefined });
        this.roots.push(n);
        (group ? group.kids : this.top).push(n);
      }
      if (group && group.kids.length) this.top.push(group);
    });
  }

  // 묶음 하나의 뿌리만 다시 만든다 (최근 폴더). 묶음이 아직 없었으면 트리 전체를 다시 그린다
  refreshGroup(id) {
    if (!this.top) return;
    const g = this.groupsFn(this.mode).find(x => x.id === id);
    const group = this.top.find(x => x.isGroup && x.id === id);
    if (!g || !group || !g.roots.length) { if (g && !group && g.roots.length) this.refresh(); return; }
    this.roots = this.roots.filter(r => r.parent !== group);
    group.kids = g.roots.map(r => {
      const n = this.node(id + '>' + r.path, r.path, { isRoot: true, label: r.label, icon: r.icon, fav: !!r.fav, ws: !!r.ws, recent: !!r.recent, rank: g.rank ?? 0, parent: group });
      this.roots.push(n);
      return n;
    });
    this.changed.fire(group);
  }

  async getChildren(n) {
    if (!n) { this.build(); return this.top; }
    if (n.isGroup) return n.kids;
    let dirs = [];
    try { dirs = await ops.subdirs(n.path); } catch { /* 열 수 없는 폴더 */ }
    return dirs.filter(this.opts.shown).map(d => this.node(n.root, path.join(n.path, d.name), { parent: n }));
  }

  getParent(n) { return n.parent; }

  getTreeItem(n) {
    if (n.isGroup) {
      const g = new vscode.TreeItem(n.label, this.closedGroups.has(n.key) ? vscode.TreeItemCollapsibleState.Collapsed : vscode.TreeItemCollapsibleState.Expanded);
      g.id = n.key;
      g.iconPath = new vscode.ThemeIcon(n.icon);
      g.contextValue = 'group';
      return g;
    }
    const it = new vscode.TreeItem(n.isRoot ? n.label : path.basename(n.path),
      this.opened[this.mode].has(n.key) ? vscode.TreeItemCollapsibleState.Expanded : vscode.TreeItemCollapsibleState.Collapsed);
    it.id = n.key;
    it.resourceUri = vscode.Uri.file(n.path);
    it.iconPath = n.isRoot ? new vscode.ThemeIcon(n.icon) : vscode.ThemeIcon.Folder;
    it.tooltip = n.path;
    it.contextValue = n.fav ? 'favorite' : n.ws ? 'workspace' : 'folder';
    it.command = { command: 'vsmdir.treeOpen', title: '열기', arguments: [n] };
    return it;
  }

  // 목록이 보고 있는 폴더까지 펼쳐 갈 마디 줄. 우선순위가 높은 묶음에서, 그 안에서는 가장 깊은 뿌리 아래에서 찾는다
  chainTo(target) {
    this.build();
    const root = this.roots.filter(r => !r.recent && isUnder(target, r.path)).sort((a, b) => a.rank - b.rank || b.path.length - a.path.length)[0];
    if (!root) return null;
    let n = root;
    for (const seg of path.relative(root.path, target).split(path.sep).filter(Boolean)) n = this.node(root.root, path.join(n.path, seg), { parent: n });
    return n;
  }

  handleDrag(src, dt) {
    const paths = src.filter(n => !n.isGroup).map(n => vscode.Uri.file(n.path).toString());
    if (paths.length) dt.set('text/uri-list', new vscode.DataTransferItem(paths.join('\r\n')));
  }

  async handleDrop(target, dt) {
    const item = target && !target.isGroup && dt.get('text/uri-list');
    if (!item) return;
    const paths = (await item.asString()).split(/\r?\n/).filter(u => u.startsWith('file:')).map(u => vscode.Uri.parse(u).fsPath);
    if (paths.length) this.opts.drop(paths, target.path);
  }
}

// 트리 보기를 만들고, 목록의 폴더를 트리에 표시하는 reveal 과 보기 전환 setMode 를 돌려준다
function createTrees(context, { groups, mode, shown, drop, onVisible, onMode }) {
  const tree = new FolderTree(groups, { shown, drop });
  const view = vscode.window.createTreeView('vsmdir.tree', { treeDataProvider: tree, dragAndDropController: tree });
  let current = null;
  // 목록 폴더를 트리에서 찾아 선택한다. 지금 보기에 없으면(작업 영역 밖 폴더) 그 보기에서 마지막으로 고른 폴더를 다시 고른다
  const reveal = async (dir = current) => {
    current = dir;
    if (!view.visible) return;
    const n = (dir && tree.chainTo(dir)) || (tree.lastSel[tree.mode] && tree.chainTo(tree.lastSel[tree.mode]));
    if (!n) return;
    try { await view.reveal(n, { select: true, focus: false, expand: false }); } catch { /* 숨김 폴더 등 트리에 없는 폴더 */ }
  };
  view.onDidExpandElement(e => (e.element.isGroup ? tree.closedGroups.delete(e.element.key) : tree.opened[tree.mode].add(e.element.key)));
  view.onDidCollapseElement(e => (e.element.isGroup ? tree.closedGroups.add(e.element.key) : tree.opened[tree.mode].delete(e.element.key)));
  view.onDidChangeSelection(e => { const n = e.selection[0]; if (n && !n.isGroup) tree.lastSel[tree.mode] = n.path; });
  const setMode = m => {
    tree.mode = MODES[m] ? m : 'fs';
    view.title = MODES[tree.mode];
    vscode.commands.executeCommand('setContext', 'vsmdir.treeMode', tree.mode);
    tree.refresh();
    reveal();
  };
  setMode(mode);
  view.onDidChangeVisibility(e => { if (e.visible) { onVisible(); reveal(); } });
  context.subscriptions.push(view);
  return {
    reveal,
    setMode: m => { setMode(m); onMode(tree.mode); },
    refresh: () => { tree.refresh(); reveal(); },
    // 최근 폴더처럼 자주 바뀌는 묶음: 그 묶음이 보일 때만 다시 그린다 (펼친 폴더는 key 로 기억돼 유지됨)
    refreshGroup: id => tree.refreshGroup(id),
    visible: () => view.visible,
    selection: () => view.selection[0],
  };
}

module.exports = { createTrees };
