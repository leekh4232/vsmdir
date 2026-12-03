<div align="center">

<img src="media/icon.png" width="112" alt="">

# VSMdir

**Mdir 키보드 조작에 탐색기·Finder 같은 표 목록을 더한, VS Code 안의 듀얼 패널 파일 관리자**

편집기 탭 하나에서 폴더 트리·탭·미리보기·압축 파일 탐색·폴더 비교·Git 표시까지 씁니다.

[![Marketplace](https://vsmarketplacebadges.dev/version-short/leekh.vsmdir.svg?label=Marketplace&color=0066b8)](https://marketplace.visualstudio.com/items?itemName=leekh.vsmdir)
[![Installs](https://vsmarketplacebadges.dev/installs-short/leekh.vsmdir.svg?color=0066b8)](https://marketplace.visualstudio.com/items?itemName=leekh.vsmdir)
[![Release](https://img.shields.io/github/v/release/leekh4232/vsmdir?label=release&color=3f54b5)](https://github.com/leekh4232/vsmdir/releases)
![VS Code ^1.90](https://img.shields.io/badge/VS%20Code-%5E1.90-007ACC)
![Vibe coded](https://img.shields.io/badge/vibe%20coded-Claude%20Code-d97757)
[![Homepage](https://img.shields.io/badge/%EC%86%8C%EA%B0%9C%20%ED%8E%98%EC%9D%B4%EC%A7%80-vsmdir.hossam.kr-24292f)](https://vsmdir.hossam.kr/)
[![License MIT](https://img.shields.io/badge/license-MIT-2ea44f)](LICENSE)

🌐 **소개 페이지 · [vsmdir.hossam.kr](https://vsmdir.hossam.kr/)**

</div>

<br>

![두 패널을 비교한 화면. 왼쪽 패널에는 탭과 Git 상태, 오른쪽 패널에는 한쪽에만 있는 파일과 더 오래된 파일이 색으로 표시됨](media/readme/dual.png)

> **바이브 코딩으로 만든 확장입니다.** 코드는 사람이 한 줄씩 쓰지 않았습니다. 이광호 강사가 원하는 동작을 말로 설명하고 Claude Code(Anthropic의 AI 코딩 에이전트)가 구현·시험했습니다. 쓰다가 이상한 점이 보이면 [이슈](https://github.com/leekh4232/vsmdir/issues)로 알려 주세요.

## 한눈에 보기

| | |
|:--|:--|
| 📂 **VS Code 작업 영역으로** | 고른 폴더를 이 창·새 창에서 VS Code 작업 영역으로 열거나 지금 작업 영역에 추가. 우클릭 메뉴 맨 위와 도구 모음 버튼 |
| 🎯 **편집기와 오가기** | 편집 중인 파일 위치로 바로 이동. VS Code 탐색기 우클릭 `VSMdir에서 열기`. 파일을 편집기 옆 칸에 열기 |
| 🔍 **폴더 안에서 검색** | 고른 폴더로 범위를 좁혀 VS Code `파일에서 찾기`를 엶. 작업 영역 밖 폴더도 됨 |
| ⌨️ **Mdir 키 그대로** | Alt+C 복사, Alt+M 이동, Alt+K 새 폴더, F10 MCD, F11 QCD. 설정 하나로 Mac Finder 단축키로 바꿈 |
| 🪟 **한 칸 · 두 칸** | 단일 패널과 듀얼 패널. 두 패널 사이, 탐색기·Finder에서 VSMdir로 끌어다 놓기 |
| 🌳 **폴더 트리** | 패널마다 왼쪽에 여닫는 폴더 트리. 위쪽 즐겨찾기(작업 폴더 기본 등록)와 아래쪽 드라이브 트리가 따로 스크롤됨 |
| 🧭 **경로 표시줄** | 폴더 이름마다 드롭다운으로 하위 폴더 이동. 클릭하면 경로를 직접 입력 |
| 🗂️ **탭 · 이동 기록** | 패널마다 여러 탭. 탭별로 뒤로·앞으로 기록, 마우스 뒤로·앞으로 버튼 지원 |
| 🔎 **목록 필터** | 글자 일부 또는 `*.js;*.py` 같은 패턴으로 지금 목록만 걸러 봄 |
| 👀 **미리보기 창** | 이미지·동영상·소리는 재생, PDF는 앞 10쪽, 글 파일은 앞 64KB, 폴더는 항목 개수 |
| 📦 **압축 파일 안으로** | zip·tar·tgz·7z·rar를 폴더처럼 열어 보고, 필요한 파일만 꺼냄. 한국어 Windows zip(CP949) 이름도 깨지지 않음 |
| ⚖️ **폴더 비교** | 두 패널에서 한쪽에만 있는 항목과 더 최신인 파일을 색으로 표시하고 미리 선택해 둠 |
| ✏️ **일괄 이름 바꾸기** | `사진_[C3][E]` 같은 패턴이나 정규식. 실행 전 미리보기, 이름 겹침 차단 |
| 🌿 **Git 표시 · 작업** | VS Code 탐색기와 같은 색과 `M` · `U` 글자. 바뀐 파일이 든 폴더에는 `●`. 우클릭으로 변경 내용 보기·스테이징·변경 되돌리기 |
| 📏 **폴더 크기** | 하위 폴더 크기를 계산해 크기 열에 채우고 크기 순 정렬에 반영 |
| 🎨 **VS Code 모양 그대로** | 색 테마와 파일 아이콘 테마를 따름. 영역별 글꼴·크기, 격자 표시 설정 |
| 💾 **위치 기억** | 껐다 켜도 마지막 폴더와 열어 둔 탭이 그대로 |

## 설치

Marketplace에서 **VSMdir**를 검색하거나, 빠른 열기(`Ctrl/Cmd+P`)에서:

```
ext install leekh.vsmdir
```

## 사용 방법

1. 편집기 오른쪽 위의 **VSMdir 아이콘**을 누르거나 `Ctrl+Alt+M`을 누릅니다. 같은 키로 다시 닫힙니다.
2. 방향키로 움직이고 `Enter`로 폴더에 들어갑니다. `Backspace`는 상위 폴더입니다.
3. `Space`나 `Insert`로 여러 항목을 표시한 뒤 복사(`Alt+C`)·이동(`Alt+M`)·삭제(`Delete`)하면 표시한 항목 전체에 적용됩니다.
4. 듀얼 패널에서는 `Tab`으로 패널을 바꿉니다. 복사·이동의 기본 대상은 반대쪽 패널입니다.
5. 모든 기능은 우클릭 메뉴와 `F12` 메뉴에도 있습니다. 명령 팔레트에서는 `VSMdir:`로 찾습니다. 지금 쓰는 단축키는 `F12` 또는 명령 팔레트의 `VSMdir: 단축키·메뉴 보기`에서 확인합니다.
6. 폴더를 VS Code에서 작업하려면 그 폴더(또는 폴더 안의 빈 곳)를 우클릭해 맨 위의 **VS Code 작업 영역으로 열기**를 누르거나 도구 모음의 **작업 영역** 버튼을 누릅니다. 커서가 폴더에 없으면 지금 보고 있는 폴더를 엽니다. 이 창에서 열기 · 새 창에서 열기 · 지금 작업 영역에 추가 중에서 고릅니다.
7. 편집 중인 파일이 있는 폴더로 가려면 도구 모음의 **현재 파일** 버튼이나 명령 팔레트의 `VSMdir: 편집 중인 파일 위치로 이동`을 씁니다. 반대로 VS Code 탐색기에서 폴더·파일을 우클릭해 **VSMdir에서 열기**를 누르면 VSMdir가 그 위치를 엽니다.

![압축 파일 안을 폴더처럼 열고 오른쪽 미리보기 창에 README.md를 띄운 화면](media/readme/preview.png)

### 단축키 묶음

`vsmdir.keyPreset`으로 **Mdir**(기본)과 **Finder** 중 하나를 고릅니다. 표의 `Mod`는 Windows에서 Ctrl, Mac에서 Cmd입니다. 키가 비어 있는 동작은 도구 모음·우클릭 메뉴·`F12` 메뉴로 씁니다.

<details>
<summary><b>전체 단축키 표</b></summary>

| 동작 | Mdir | Finder |
|:--|:--|:--|
| 열기 · 폴더 들어가기 | `Enter` | `Mod+Down` · `Mod+O` |
| 상위 폴더 | `Backspace` | `Mod+Up` |
| 표시(선택) · 표시 해제 | `Space` · `Insert` / `Escape` | `Mod+A`(모두) / `Escape` · `Mod+Alt+A` |
| 패널 바꾸기 | `Tab` | `Tab` |
| 보기 | `Alt+V` | `Space` · `Mod+Y` |
| 복사 · 이동 | `Alt+C` · `Alt+M` | 메뉴 |
| 삭제(휴지통) | `Delete` · `Alt+D` | `Mod+Backspace` · `Delete` |
| 이름 바꾸기 | `Alt+R` | `Enter` |
| 새 폴더 | `Alt+K` | `Mod+Shift+N` |
| 클립보드 복사 · 잘라내기 · 붙여넣기 | `Mod+C` · 메뉴 · `Mod+V` | `Mod+C` · `Mod+X` · `Mod+V` |
| 압축 · 압축 후 원본 삭제 · 풀기 | `Ctrl+A` · `Ctrl+M` · `Ctrl+X` | 메뉴 |
| 속성 · 경로 복사 | `Alt+Enter` · 메뉴 | `Mod+I` · `Mod+Alt+C` |
| 찾기(하위 폴더까지) | `Ctrl+I` | `Mod+Shift+F` |
| MCD · QCD | `F10` · `F11` | 메뉴 |
| 경로 직접 입력 | `Ctrl+L` | `Mod+Shift+G` · `Mod+L` |
| 숨김 파일 보기 | `Ctrl+H` | `Mod+Shift+.` |
| 즐겨찾기에 추가 | `Ctrl+D` | Mac `Ctrl+Cmd+T` · Windows `Ctrl+Alt+T` |
| 뒤로 · 앞으로 | `Alt+Left` · `Alt+Right` | `Mod+[` · `Mod+]` |
| 새 탭 · 탭 닫기 | `Alt+T` · `Alt+W` | `Mod+T` · `Mod+W` |
| 다음 탭 · 이전 탭 | `Ctrl+PageDown` · `Ctrl+PageUp` | `Ctrl+Tab` · `Ctrl+Shift+Tab` |
| 목록 필터 | `Ctrl+F` | `Mod+F` |
| 미리보기 창 | `Ctrl+Q` | `Mod+Alt+P` |
| 일괄 이름 바꾸기 · 폴더 크기 | `Ctrl+R` · `Alt+S` | 메뉴 |
| 터미널 · 명령줄 | `Ctrl+T` · `/` | 메뉴 |
| VS Code 작업 영역으로 열기 · 편집 중인 파일 위치 | 메뉴 | 메뉴 |
| 이 폴더에서 검색 · 옆에 열기 | 메뉴 | 메뉴 |
| Git 변경 내용 보기 · 스테이징 · 변경 되돌리기 | 메뉴 | 메뉴 |
| 폴더 트리 보이기 | 메뉴 | `Mod+Ctrl+S` |
| 탐색기·Finder에서 열기 | 메뉴 | `Mod+Alt+R` |
| 새로 고침 · 메뉴 | 메뉴 · `F12` | `F5` · `F12` |
| 사용자 명령 | `F2`~`F9` (`vsmdir.functionKeys`) | 메뉴 |

Finder 묶음의 `Mod+W`는 VSMdir 화면에 포커스가 있으면 VS Code 편집기 탭이 아니라 VSMdir 탭을 닫습니다.

</details>

키 하나만 바꾸려면 `settings.json`에 그 동작만 적습니다. 묶음의 나머지 키는 그대로 남습니다.

```jsonc
"vsmdir.keys": {
  "closeTab": "Ctrl+Shift+W",   // 여러 키는 쉼표로
  "terminal": " "               // 공백 한 칸이면 끔
}
```

### 압축 파일

zip · tar · tgz · tar.gz · 7z · rar는 `Enter`나 더블클릭으로 들어갑니다. 안의 파일을 열거나 반대쪽 패널로 복사·끌어다 놓으면 그 파일만 꺼냅니다. 압축 파일 안은 읽기 전용이라 삭제·이름 바꾸기·새 폴더는 막히고, 이동은 복사로 처리합니다. 7z · rar는 운영체제에 들어 있는 `tar`(Windows 10 이상, macOS)로 임시 폴더에 풀어서 보여 주므로 처음 들어갈 때 시간이 걸립니다. 암호가 걸린 압축 파일은 열지 못합니다.

### Git 작업

Git 표시가 붙은 항목을 우클릭하면 **Git 변경 내용 보기**(파일을 옆 칸에 비교 화면으로 엶) · **Git 스테이징** · **Git 변경 되돌리기**가 나옵니다. 폴더를 고르면 그 안의 바뀐 파일 전체에 적용합니다. 되돌리기는 확인을 거치며, 아직 Git에 없는 새 파일은 삭제됩니다.

### 일괄 이름 바꾸기

표시한 항목에 적용합니다. 실행 전에 바뀔 이름을 모두 보여 주고, 이미 있는 이름과 겹치면 멈춥니다.

| 패턴 | 뜻 | 예 (`IMG_0412.jpg`, 두 번째 항목) |
|:--|:--|:--|
| `[N]` | 원래 이름(확장자 빼고) | `여행_[N][E]` → `여행_IMG_0412.jpg` |
| `[E]` | 원래 확장자(점 포함) | |
| `[C]` · `[C3]` | 순번 · 세 자리 순번 | `사진_[C3][E]` → `사진_002.jpg` |

정규식 방식은 찾을 식과 바꿀 말을 차례로 입력합니다. `$1` 같은 묶음 참조를 쓸 수 있습니다.

## 설정

설정 화면에서 `vsmdir`로 찾습니다.

<details>
<summary><b>화면 · 동작</b></summary>

| 설정 | 기본값 | 설명 |
|:--|:--|:--|
| `vsmdir.layout` | `single` | `single` 한 칸, `dual` 두 칸. 도구 모음 버튼으로도 바꿈 |
| `vsmdir.keyPreset` | `mdir` | `mdir` · `finder` 단축키 묶음 |
| `vsmdir.keys` | `{}` | 동작별로 덮어쓸 키. 비워 둔 동작은 묶음 값을 씀. 공백 한 칸이면 끔 |
| `vsmdir.functionKeys` | `{}` | `F2`~`F9`에 연결할 명령. `%F` 현재 파일 경로, `%N` 파일 이름, `%D` 현재 폴더, `%S` 표시한 파일들. 그 폴더의 터미널에서 실행 |
| `vsmdir.confirmDelete` | `true` | 삭제 전 확인. 삭제한 항목은 휴지통으로 감 |
| `vsmdir.openInVSCode` | 글·코드·이미지 확장자 37종 | `Enter`로 열 때 VS Code 편집기에서 여는 확장자. 나머지는 운영체제 기본 앱 |
| `vsmdir.showHidden` | `false` | 숨김 항목 표시. Windows 밖에서는 `.`으로 시작하는 이름 |
| `vsmdir.showSystem` | `false` | 시스템 항목 표시(Windows 전용) |
| `vsmdir.showGrid` | `false` | 파일 목록에 칸 구분선 표시 |

</details>

<details>
<summary><b>글꼴</b></summary>

영역마다 글꼴과 크기를 따로 정합니다. 영역은 `toolbar`(도구 모음) · `pathbar`(경로 표시줄과 드롭다운) · `tree`(폴더 트리) · `list`(파일 목록) · `status`(상태 표시줄)입니다.

| 설정 | 기본값 | 설명 |
|:--|:--|:--|
| `vsmdir.fonts.<영역>.family` | 비움 | 글꼴 이름. 비우면 VS Code 화면 글꼴. 예: `'D2Coding', 'Malgun Gothic'` |
| `vsmdir.fonts.<영역>.size` | `0` | 글꼴 크기(px). `0`이면 VS Code 기본 크기 |

</details>

## 알려진 제한

- VSMdir에서 탐색기·Finder로 끌어다 놓기는 VS Code 웹뷰가 지원하지 않습니다. 클립보드 복사(`Mod+C`) 뒤 탐색기에서 붙여 넣으세요. 이 클립보드는 탐색기·Finder와 파일 단위로 주고받습니다.
- 탐색기·Finder에서 끌어다 놓은 항목은 원본을 옮기지 않고 복사합니다.
- PDF 미리보기는 앞 10쪽까지만 그립니다.

## 개발자 · 라이선스

**이광호** (leekh4232@gmail.com) · [MIT](LICENSE)

Claude Code로 바이브 코딩해 만들었습니다.
