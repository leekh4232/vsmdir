# VSMdir 작업 기록

AI가 다음 작업 전에 읽는 기록. 최신 항목이 위에 옴

## 2026-12-03 작업 폴더 이전

- E: 드라이브(USB 스틱 SSD)가 고장 나 파일 내용이 무작위 바이트로 바뀌는 일이 생김(볼륨 상태 `Full Repair Needed`, NTFS 복구 이벤트 다수). 저장소를 `C:\Users\itwill\vscode-ext`에 새로 받아 거기서 작업함
- E: 쪽 복사본은 `lib/icontheme.js`·`LICENSE`·워크플로 파일 내용과 Git 객체 여러 개가 깨져 있어 쓰지 않음

## 2026-12-03 압축 파일 탐색 제거·가상 스크롤·Git 객체 복구

### 압축 파일 안 탐색 제거

- 사용자 결정: 메모리를 많이 쓰고 앱이 추구하는 방향과 달라 zip·tar·tgz·7z·rar 안 탐색 기능 전체를 뺌. `lib/archive.js` 삭제
- 압축 파일에서 `Enter`·더블클릭하면 운영체제 기본 앱으로 엶. 압축(`compress`)·풀기(`extract`, `fsops.extract` = bsdtar)는 그대로 둠
- 가상 경로 처리(열기·옆에 열기·복사·미리보기·하위 폴더·읽기 전용 막기·작업 영역·검색·Git)를 모두 걷어냄. 예전에 저장한 압축 파일 안 탭 경로는 시작할 때 빠짐
- 같은 날 먼저 tar·tgz를 디스크에서 스트림으로 읽게 고쳐 메모리를 줄였으나(300MB tar 322MB → 53MB, tgz 903MB → 88MB), 기능을 빼면서 그 코드도 함께 사라짐
- README·소개 페이지(기능 카드는 `미리보기 · 압축`으로 바꿔 8개 유지)·`llms.txt`·`package.json` 설명·CLAUDE.md 구조 표에서 압축 파일 탐색을 뺌
- 가짜 vscode 모듈로 init(탭 경로 정리)·목록·zip 목록 거부·미리보기·열 저장·zip 열기(openExternal)·복사를 시험함
- 스크린샷 `preview.png`(README·소개 페이지)를 압축 파일이 없는 예시 화면으로 다시 찍음. 예시 폴더 `C:\Projects\vsmdir-demo`, 아이콘 테마 office-material, 1600×753 화면을 배율 1.275로 찍어 2040×960. 웹뷰 스크립트에 확장 응답을 흉내 내는 html을 붙여 Chrome headless로 찍음(html은 저장소에 두지 않음)

### 목록 가상 스크롤

- 화면에 보이는 줄과 위아래 40줄만 DOM으로 만들고 나머지는 빈 줄(`tr.vpad`) 높이로 채움. 그려 둔 범위 안에서 스크롤하면 다시 만들지 않음(더블클릭 유지)
- 줄 높이(`rowH`)는 그린 줄 전체의 평균으로 잼. 한 줄로 재면 `..` 줄과 높이가 달라 오차가 쌓였음
- 커서 이동은 `revealRow`가 위치를 계산해 스크롤함. 폴더 크기 표시는 `tr.row[data-i]`로 찾고, 그려지지 않은 줄이면 건너뜀
- 5만 개 폴더: DOM 노드 650,245 → 1,036, 처음 그리기 9.5초 → 2.5초(남은 시간은 정렬·메시지 전달). End·Home·PageDown·휠·필터·더블클릭을 Chrome headless로 확인함

### Git 저장소

- 로컬 `.git/objects`의 느슨한 객체 7개(파일 내용 blob)가 깨져 있었음(`git fsck`로 확인). GitHub 원본을 따로 받아 같은 해시의 객체로 바꿔 넣음. 깨진 파일은 세션 임시 폴더에 옮겨 둠
- 복구 뒤 `git fsck --full` 오류 없음

## 2026-12-03 목록 열 너비·순서·표시 (긴급 수정)

- 원인: 열 너비가 CSS의 % 고정값이었고 너비 조절·순서 변경 기능이 없었음. 좁은 패널에서 유형 열을 숨기던 컨테이너 규칙도 뺌(이제 사용자가 고름)
- `main.js`의 `COLS`·`cols`: 열마다 px 너비, 순서, 표시 여부. 두 패널이 함께 씀. 끝에 빈 열 `c-fill`이 남는 자리를 채우고, 합이 넓으면 가로 스크롤
- 열 제목 오른쪽 끝(`.rz`) 끌기 = 너비(최소 40px), 제목 끌기 = 순서, 클릭 = 정렬(끌기 직후 200ms 안 클릭은 무시), 열 제목 줄 우클릭 = 열 목록 팝업(`openPopup` 재사용, 이름 열은 끌 수 없음, 기본값 되돌리기)
- 새 열: 만든 날짜(`birthtimeMs`), 확장자, 속성(R·H·S). `fsops.list`가 `ctime`·`ro`를 함께 보냄
- 저장: 웹뷰가 `columns` 메시지 → `globalState('columns')`, init 으로 돌려줌. 모르는 열·중복은 버리고 새 열은 기본값으로 붙임
- Chrome headless로 너비 끌기·순서 끌기·정렬 클릭·우클릭 메뉴·열 켜기·저장 메시지·저장값 복원을 확인함. 실제 VS Code에서 열 제목 우클릭 때 VS Code 메뉴가 안 뜨는지(`preventDefault`)는 아직 확인하지 않음

## 2026-12-03 VS Code 연동·PDF·7z/rar

### VS Code 연동

- `revealActive` 편집 중인 파일 위치로 이동: 도구 모음 `현재 파일` 버튼과 팔레트. VSMdir 창이 앞에 있으면 `activeTextEditor`가 비므로 `onDidChangeActiveTextEditor`로 마지막 파일을 기억하고, 없으면 탭 그룹의 파일 탭을 씀
- 창이 닫혀 있을 때는 `pendingReveal`을 init 의 `paths[0]`·`focus`로 넘겨 그 폴더로 시작함(따로 go를 보내면 저장된 경로의 목록 응답과 순서가 꼬일 수 있음)
- `openInVSMdir`: VS Code 탐색기 우클릭(`explorer/context`) `VSMdir에서 열기`. 팔레트에서는 숨김
- `searchInFolder`: `workbench.action.findInFiles`에 `filesToInclude`로 폴더 절대 경로를 넘김. 우클릭 메뉴(폴더 항목·빈 곳·트리) 두 번째 자리
- `openBeside`: 표시한 파일(없으면 커서 파일)을 옆 칸에 고정 탭으로 엶. 기존 `편집기로 보기`는 커서 파일 하나를 미리보기 탭으로 엶
- Git: `gitDiff`(작업 트리 변경은 인덱스↔파일, 스테이징만 된 것은 HEAD↔인덱스, 새 파일은 그냥 엶), `gitStage`(`repo.add`), `gitDiscard`(모달 확인 뒤 `repo.clean`, 새 파일은 삭제됨). 폴더를 고르면 그 아래 바뀐 파일 전체. 우클릭 메뉴는 웹뷰 컨텍스트 `hasGit`일 때만 보임

### PDF·압축 파일

- PDF 미리보기: `pdfjs-dist` 6.x legacy 빌드를 `scripts/vendor.mjs`가 `media/pdfjs/`로 복사(cmaps·standard_fonts·wasm 포함). 웹뷰가 처음 PDF를 볼 때 `import()`로 불러와 앞 10쪽을 캔버스에 그림
- CSP에 `script-src ${cspSource} 'wasm-unsafe-eval'`, `worker-src blob: ${cspSource}`, `connect-src ${cspSource}`를 더함. 리소스가 다른 출처라 pdf.js가 blob 워커로 감싸서 띄움
- pdf.js 6에는 `PDFDocumentProxy.destroy`가 없음. 로딩 작업(`getDocument()` 반환값)의 `destroy()`를 씀
- 7z·rar: `lib/archive.js`가 `ops.extract`(Windows `System32\tar.exe`, macOS `tar` = bsdtar)로 `%TEMP%\vsmdir\x-<이름>-<mtime>`에 통째로 풀고 그 폴더를 목록으로 씀. 2GB 넘으면 거부, 암호 파일은 오류 안내
- VSIX 크기 2.66MB(pdf.js 포함)

### 시험

- 가짜 vscode·Git API로 `revealActive`(창 닫힘 → init 경로·focus), `openInVSMdir`, `searchInFolder`, `gitDiff` 세 경우, `gitStage`·`gitDiscard`(폴더 안 파일 포함, 취소·확인), 저장소 밖 경로를 시험함
- 한글 이름 7z를 Bandizip으로 만들어 목록·하위 폴더·꺼내기를 확인함. 깨진 rar는 오류 문구 확인. 정상 rar는 만들 도구가 없어 시험하지 못함
- PDF: 확장과 같은 CSP, 다른 포트의 리소스 서버(다른 출처 흉내)에서 실제 `renderPdf` 코드로 한글 PDF 2쪽을 그려 캔버스 그림을 확인함
- 실제 VS Code에서는 아직 확인하지 않음. 특히 VS Code 웹뷰 리소스에서 pdf.js 워커가 뜨는지, 작업 영역 밖 폴더 검색이 되는지는 실제 창에서 봐야 함

## 2026-12-03 명령 팔레트 단축키 안내

- VS Code 단축키로 등록한 것은 `vsmdir.toggle`(`Ctrl+Alt+M`) 하나뿐임. 팔레트의 `VSMdir: 열기/닫기` 옆에 이 키가 이미 표시됨
- 웹뷰 안의 키는 VS Code 단축키가 아니라서 팔레트에 표시할 수 없음. 대신 `vsmdir.help` 이름을 `단축키·메뉴 보기`로 바꿈. 창이 닫혀 있으면 먼저 열고 F12 메뉴(실제 키 표시)를 띄움
- 팔레트에서 겹치는 `VSMdir 열기`(`vsmdir.show`)와 `메뉴`(`vsmdir.menu`)를 숨김. 명령과 키는 그대로임
- `openWorkspace`는 VSMdir 창이 활성일 때만 팔레트에 보이게 함

## 2026-12-03 VS Code 작업 영역으로 열기 (v0.2.0)

- 새 동작 `openWorkspace`(`VS Code 작업 영역으로 열기`). 누르면 빠른 선택 창에서 이 창에서 열기 · 새 창에서 열기 · 지금 작업 영역에 추가 중에서 고름(이미 작업 영역에 있는 폴더는 추가 항목을 숨김)
- 대상은 `folderArg`와 같음: 트리의 폴더 → 커서의 폴더 → 지금 폴더. 압축 파일 안의 폴더는 막음
- 우클릭 메뉴 맨 위(`0_workspace` 그룹)에 넣음: 목록의 폴더 항목, 목록의 빈 곳, 폴더 트리 항목
- 도구 모음의 새로 고침 다음에 `작업 영역` 버튼. 기본 단축키는 두 묶음 모두 비워 둠
- 가짜 vscode 모듈로 항목·빈 곳·트리·도구 모음·파일 위 커서·압축 파일 경우를 시험함. 실제 VS Code에서는 아직 확인하지 않음

## 2026-12-03 첫 배포 (v0.1.1)

### 배포 결과

- Marketplace `leekh.vsmdir` 0.1.1, GitHub Release `v0.1.1`, 소개 페이지 https://vsmdir.hossam.kr 확인함
- 첫 배포는 vsce 3.9.2에 `--oidc` 옵션이 없어 실패함. `@vscode/vsce`를 4.1.1로 올려 해결함
- 0.1.0은 배포되지 않음(실패한 실행이 버전 올림을 커밋하지 않음)

### 배포 준비

- 게시자 `hossam` → `leekh`, 저장소 `leekh4232/vsmdir`(공개), 소개 페이지 `vsmdir.hossam.kr`로 정함
- README(높임말 본문 + 개조식 표), 소개 페이지 `docs/index.html`, `llms.txt`·`robots.txt`·`sitemap.xml`·`CNAME` 작성함. NotePDF(`E:\notepdf`) 구성을 본뜸
- README와 소개 페이지에 바이브 코딩(Claude Code) 안내를 넣음
- 확장 아이콘 `media/icon.png`는 HTML로 그려 Chrome headless로 찍음. 스크린샷 2장(`dual.png`·`preview.png`)은 예시 폴더(`C:\Projects\vsmdir-demo`)로 꾸민 화면을 찍음
- codicon을 `node_modules` 직접 참조에서 `media/codicons/` 복사본 참조로 바꿈(`scripts/vendor.mjs`)
- 배포 워크플로는 NotePDF 것을 가져와 lint·typecheck·build 대신 `node --check`를 넣음

## 2026-12-03 이전 기능 개발 (v0.1.0까지)

### 기본

- 편집기 탭 하나의 웹뷰 패널(`vsmdir`). 편집기 제목 줄 아이콘과 `Ctrl+Alt+M`으로 열고 닫음. 활동 막대 아이콘·강제 전체 화면은 사용자 요청으로 뺌
- 단일·듀얼 패널. 듀얼로 바꾸면 오른쪽 패널이 왼쪽과 같은 경로를 엶
- 마지막 위치와 탭을 globalState에 기억함

### 탐색

- 경로 표시줄: 폴더별 드롭다운, 클릭하면 경로 입력, 왼쪽에 트리·뒤로·앞으로·상위 버튼
- 폴더 트리: 패널마다 여닫음. 위쪽 즐겨찾기(작업 폴더 기본 등록, 홈·바탕 화면·문서·다운로드·사진)와 아래쪽 드라이브 트리가 따로 스크롤됨. 깊이별 들여쓰기 안내선(`.ind` span, CSP 때문에 인라인 style 못 씀)
- 숨김·시스템 항목은 기본 숨김, 각각 켜고 끔

### 파일 작업

- Mdir 키(복사·이동·삭제·이름·새 폴더·압축·풀기·MCD·QCD·찾기·속성 등)와 마우스
- 두 패널 사이, 탐색기·Finder에서 VSMdir로 끌어다 놓기. VSMdir에서 밖으로는 웹뷰가 지원하지 않아 OS 클립보드로 대신함
- "탐색기에서 열기"는 폴더 자체를 엶(상위 폴더에서 선택된 채로 열리던 문제 고침)

### 설정

- 단축키 묶음 `vsmdir.keyPreset`(`mdir`·`finder`)과 덮어쓰기용 `vsmdir.keys`. Finder 묶음의 Windows용 즐겨찾기 추가는 새 탭 키와 겹쳐 `Ctrl+Alt+T`로 둠
- 격자 표시, 영역별(도구 모음·경로 표시줄·트리·목록·상태 표시줄) 글꼴·크기
- 아이콘은 VS Code 파일 아이콘 테마를 따름

### 추가 기능 9종

- 뒤로·앞으로 기록, 목록 필터, 미리보기 창, 압축 파일 안 탐색(zip·tar·tgz, 읽기 전용), 폴더 비교, 일괄 이름 바꾸기, 패널별 탭, Git 상태 표시, 폴더 크기 계산

## 남은 일

- Git 표시, 미리보기, 탐색기에서 끌어다 놓기, 우클릭 메뉴는 실제 VS Code에서 사용자가 확인한 기록이 없음. 문제 보고가 오면 이 항목부터 의심함
- GitHub Actions의 Node 20 경고: 다음 배포 때 `actions/checkout`·`setup-node`·`upload-artifact`를 Node 24 버전으로 올림. `softprops/action-gh-release`는 Node 24 지원 버전을 확인한 뒤 올림. NotePDF 저장소도 같이 맞춤
- 알려진 제한: PDF 미리보기는 앞 10쪽까지, Finder 묶음 `Mod+W`는 VSMdir 탭을 닫음
- 시험용 코드(가짜 vscode 모듈 시험, 웹뷰 흉내 html, 스크린샷용 demo html)는 임시 폴더에만 있었고 저장소에 없음. 스크린샷을 다시 찍으려면 새로 만들어야 함
