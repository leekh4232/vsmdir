# VSMdir 작업 지침

Mdir 스타일 파일 관리자 VS Code 확장. 빌드 단계 없는 순수 JS다(`extension.js`, `lib/*.js`, `media/*.js`).

## README와 소개 페이지

| 파일 | 용도 |
|:--|:--|
| `README.md` | Marketplace와 GitHub에 보이는 설명. 한눈에 보기 표, 사용 방법, 단축키 표(`<details>`), 설정 표 |
| `docs/index.html` | GitHub Pages 소개 페이지 https://vsmdir.hossam.kr (`docs/CNAME`). 기능 카드는 짝수 개(지금 8개) |
| `docs/llms.txt` · `robots.txt` · `sitemap.xml` | AI · 크롤러용. 기능·키·요구 버전이 바뀌면 `llms.txt`와 `index.html`의 JSON-LD도 맞춘다 |
| `media/readme/*.png` · `docs/assets/*.png` | 스크린샷. 같은 그림을 두 곳에 둔다 |

- 기능·단축키·설정이 바뀌면 README의 표와 소개 페이지 카드를 함께 고친다. 단축키 원본은 `lib/keypresets.js`, 설정 원본은 `package.json`의 `contributes.configuration`이다.
- 바이브 코딩(Claude Code)으로 만든 확장이라는 안내를 README와 소개 페이지에서 빼지 않는다.
- 스크린샷에는 실제 사용자 이름·폴더가 보이지 않게 예시 데이터로 만든 화면을 쓴다.
- README는 PNG만 참조한다(vsce가 README 안의 SVG 이미지를 거부한다).
- `docs/**`·`media/readme/**`·`scripts/**`는 `.vscodeignore`로 VSIX에서 빠진다.

## 배포

- **`main`에 push한 커밋 메시지에 `build`가 들어가면 Marketplace 배포가 시작된다** (`.github/workflows/build-and-publish.yml`). `rebuild` 같은 단어에도 걸리니 배포하지 않을 때는 이 글자를 넣지 않는다.
- 메시지에 `major`·`minor`가 있으면 그 단위로, 없으면 `patch`로 버전을 올린다. 예: `feat: archive browsing (minor build)`
- 인증은 Marketplace Trusted Publishing(`vsce publish --oidc`)이다. PAT 시크릿은 쓰지 않는다. 워크플로 파일 이름을 바꾸면 게시자 페이지의 정책도 고친다.
- 배포는 사용자가 요청할 때만 한다. 배포 뒤 Marketplace에 새 버전이 보이는지 확인한다.
- codicon 글꼴은 `npm run vendor`(`vscode:prepublish`)가 `node_modules`에서 `media/codicons/`로 복사한다. VSIX는 `--no-dependencies`로 만들어 `node_modules`를 넣지 않는다.
