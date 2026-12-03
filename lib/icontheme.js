// VS Code 파일 아이콘 테마(workbench.iconTheme)를 읽어 웹뷰가 쓸 수 있는 형태로 바꾼다.
// 웹뷰에는 탐색기의 아이콘이 자동으로 오지 않으므로, 테마 JSON을 직접 읽어 같은 규칙으로 고른다
const vscode = require('vscode');
const fs = require('fs');
const path = require('path');

// 테마 JSON에 주석·끝 쉼표가 있어도 읽는다
function parseJsonc(text) {
  try { return JSON.parse(text); } catch { /* 아래에서 주석을 지우고 다시 */ }
  const s = text.replace(/("(?:[^"\\]|\\.)*")|\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, (m, str) => str || '')
    .replace(/,(\s*[}\]])/g, '$1');
  return JSON.parse(s);
}

const lower = obj => Object.fromEntries(Object.entries(obj || {}).map(([k, v]) => [k.toLowerCase(), v]));

// 웹뷰가 읽어도 되는 폴더: 모든 확장이 설치된 폴더(사용자 확장 폴더와 VS Code 내장 확장 폴더)
function extensionRoots() {
  const dirs = new Set(vscode.extensions.all.map(e => path.dirname(e.extensionPath)));
  return [...dirs].map(d => vscode.Uri.file(d));
}

function load(webview) {
  const id = vscode.workspace.getConfiguration('workbench').get('iconTheme');
  if (!id) return null;
  let ext, contrib;
  for (const e of vscode.extensions.all) {
    contrib = e.packageJSON?.contributes?.iconThemes?.find(t => t.id === id);
    if (contrib) { ext = e; break; }
  }
  if (!contrib) return null;
  let json, file;
  try {
    file = path.join(ext.extensionPath, contrib.path);
    json = parseJsonc(fs.readFileSync(file, 'utf8'));
  } catch { return null; }
  const dir = path.dirname(file);
  const uri = p => webview.asWebviewUri(vscode.Uri.file(path.join(dir, p))).toString();

  // 밝은 테마·고대비 테마용으로 따로 정한 값이 있으면 덮어쓴다
  const kind = vscode.window.activeColorTheme.kind;
  const over = kind === vscode.ColorThemeKind.Light ? json.light
    : (kind === vscode.ColorThemeKind.HighContrast || kind === vscode.ColorThemeKind.HighContrastLight) ? json.highContrast : null;
  const pick = k => ({ ...lower(json[k]), ...lower(over?.[k]) });

  const defs = {};
  for (const [k, d] of Object.entries(json.iconDefinitions || {})) {
    if (d.iconPath) defs[k] = { u: uri(d.iconPath) };
    else if (d.fontCharacter) defs[k] = { c: d.fontCharacter, color: d.fontColor, font: d.fontId, size: d.fontSize };
  }
  const fonts = (json.fonts || []).map(f => ({
    id: f.id, weight: f.weight, style: f.style, size: f.size,
    src: (f.src || []).map(s => ({ u: uri(s.path), format: s.format })),
  }));

  // 확장자·파일 이름 → 언어 ID (테마가 languageIds 로 아이콘을 정한 경우에 쓴다)
  const langExt = {}, langName = {};
  for (const e of vscode.extensions.all) {
    for (const l of e.packageJSON?.contributes?.languages || []) {
      for (const x of l.extensions || []) langExt[x.replace(/^\./, '').toLowerCase()] = l.id;
      for (const n of l.filenames || []) langName[n.toLowerCase()] = l.id;
    }
  }

  return {
    id, defs, fonts, langExt, langName,
    file: over?.file || json.file, folder: over?.folder || json.folder, folderExpanded: over?.folderExpanded || json.folderExpanded,
    fileExtensions: pick('fileExtensions'), fileNames: pick('fileNames'), languageIds: pick('languageIds'),
    folderNames: pick('folderNames'), folderNamesExpanded: pick('folderNamesExpanded'),
  };
}

module.exports = { load, extensionRoots };
