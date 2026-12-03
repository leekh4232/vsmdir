# VSMdir 작업 기록

AI가 다음 작업 전에 읽는 기록. 최신 항목이 위에 옴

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

- Git 표시, 압축 파일, 미리보기, 탐색기에서 끌어다 놓기, 우클릭 메뉴는 실제 VS Code에서 사용자가 확인한 기록이 없음. 문제 보고가 오면 이 항목부터 의심함
- GitHub Actions의 Node 20 경고: 다음 배포 때 `actions/checkout`·`setup-node`·`upload-artifact`를 Node 24 버전으로 올림. `softprops/action-gh-release`는 Node 24 지원 버전을 확인한 뒤 올림. NotePDF 저장소도 같이 맞춤
- 알려진 제한: PDF 미리보기 없음, 7z·rar 안 탐색 불가, 압축 파일에서 이동은 복사로 처리, Finder 묶음 `Mod+W`는 VSMdir 탭을 닫음
- 시험용 코드(가짜 vscode 모듈 시험, 웹뷰 흉내 html, 스크린샷용 demo html)는 임시 폴더에만 있었고 저장소에 없음. 스크린샷을 다시 찍으려면 새로 만들어야 함
