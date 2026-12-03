// codicon 글꼴·CSS를 node_modules 에서 media/codicons 로 복사한다.
// VSIX 는 --no-dependencies 로 만들어 node_modules 를 넣지 않으므로, 화면에 쓰는 파일만 따로 챙긴다
import { mkdirSync, copyFileSync } from 'node:fs';
const src = 'node_modules/@vscode/codicons/dist/', dest = 'media/codicons/';
mkdirSync(dest, { recursive: true });
for (const f of ['codicon.css', 'codicon.ttf']) copyFileSync(src + f, dest + f);
console.log('vendored codicons → ' + dest);
