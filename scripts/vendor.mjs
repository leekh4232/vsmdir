// codicon 글꼴·CSS를 node_modules 에서 media/codicons 로 복사한다.
// VSIX 는 --no-dependencies 로 만들어 node_modules 를 넣지 않으므로, 화면에 쓰는 파일만 따로 챙긴다
import { mkdirSync, copyFileSync, cpSync, rmSync } from 'node:fs';
const src = 'node_modules/@vscode/codicons/dist/', dest = 'media/codicons/';
mkdirSync(dest, { recursive: true });
for (const f of ['codicon.css', 'codicon.ttf']) copyFileSync(src + f, dest + f);
console.log('vendored codicons → ' + dest);

// pdf.js: 미리보기 창의 PDF 표시용. 웹뷰가 import() 로 불러온다
const pdf = 'node_modules/pdfjs-dist/', pdfDest = 'media/pdfjs/';
rmSync(pdfDest, { recursive: true, force: true });
mkdirSync(pdfDest, { recursive: true });
for (const f of ['pdf.min.mjs', 'pdf.worker.min.mjs']) copyFileSync(pdf + 'legacy/build/' + f, pdfDest + f);
for (const d of ['cmaps', 'standard_fonts', 'wasm']) cpSync(pdf + d, pdfDest + d, { recursive: true });
console.log('vendored pdf.js → ' + pdfDest);
