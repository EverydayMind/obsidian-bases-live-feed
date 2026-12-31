# Obsidian Bases 피드 플러그인 비교

2026-12-31 기준 · 비교 환경은 Windows용 Obsidian 1.16.2 · 기준 플러그인은 이 프로젝트의 Feed Bases 0.3.0 수정판

## 선택 요약

- **노트 수가 많아도 바로 본문을 편집하려면** 현재 수정판을 유지하는 편이 적합하다. 다른 구현을 살펴보려면 [Feed View](https://github.com/decaf-dev/obsidian-feed-view/tree/0.5.0#readme)가 가장 가깝다. 둘 다 화면 주변에만 편집기를 만든다.
- **프로젝트별로 접고 펼치려면** [Stream for Bases](https://github.com/hanswug/obsidian-bases-stream/blob/0.3.3/README.md#L59-L74)가 적합하다. 큰 목록에서는 클릭 편집을 기본값으로 두는 편이 좋다.
- **반복 할 일과 완료일이 중요하다면** [Tasklines](https://github.com/casazium/tasklines/blob/1.14.0/README.md#L242-L247)를 별도 Bases 뷰로 쓰거나 그 연동 방식을 참고할 수 있다. 피드에서 기존 Tasks 단축키가 작동하는지는 별개다.

[Obsidian 커뮤니티 목록](https://github.com/obsidianmd/obsidian-releases/blob/master/community-plugins.json)과 개발자 저장소에서 Bases 필터 결과를 본문·카드·블록·할 일로 보여 주는 공개 플러그인 10개를 골랐다. 아래 버전은 조사한 소스 기준이다. Feed View는 조사 당시 [수동 설치 또는 BRAT](https://github.com/decaf-dev/obsidian-feed-view/blob/0.5.0/README.md#L33-L45)로 배포되고 있었다. 외부 플러그인은 문서와 소스 기준으로 비교했고, 실행 시험 범위는 아래에 구분했다.

## 본문 전체를 읽고 편집하는 방식

| 플러그인 | 노트 본문 편집 | 많은 결과를 처리하는 방식 | 선택할 이유와 제약 |
|---|---|---|---|
| **현재 Feed Bases 0.3.0 수정판** | 화면에 보이는 노트는 바로 Live Preview로 편집 | 보이는 행과 위아래 1개씩, 포커스가 남은 노트를 유지. 프레임마다 편집기 하나씩 생성 시작 | 현재 제목 고정, 편집 중 재정렬 보류, Esc로 피드 복귀 후 PageUp·PageDown 이동. 속성 표시 가능. 그룹별 구분 없음 |
| [Feed Bases 0.2.0 원본](https://github.com/edrickleong/obsidian-feed-bases/tree/0.2.0#readme) | 표시할 행마다 별도 MarkdownView 사용 | [가상 목록의 위아래 8개씩](https://github.com/edrickleong/obsidian-feed-bases/blob/0.2.0/src/FeedReactView.tsx#L14-L24)을 추가로 준비 | 원본도 편집과 가상화를 지원한다. 수정판과의 차이는 [행마다 만드는 편집기](https://github.com/edrickleong/obsidian-feed-bases/blob/0.2.0/src/FeedReactView.tsx#L114-L145)의 종류와 수다 |
| [Feed View 0.5.0](https://github.com/decaf-dev/obsidian-feed-view/blob/0.5.0/README.md#L12-L45) | 기본 Live Preview, 전체 읽기 모드 전환 | [화면 주변 행만 유지하고 편집기 생성을 여러 프레임에 분산](https://github.com/decaf-dev/obsidian-feed-view/blob/0.5.0/README.md#L183-L191) | 개별·전체 접기, 날짜 헤더, 답글 노트를 연결한 스레드. [Bases의 Group by는 무시](https://github.com/decaf-dev/obsidian-feed-view/blob/0.5.0/README.md#L90-L95) |
| [Stream for Bases 0.3.3](https://github.com/hanswug/obsidian-bases-stream/blob/0.3.3/README.md#L138-L167) | 기본은 클릭하면 편집, Always live 선택 가능 | [결과 전체에 카드를 만들고 기존 카드를 경로별로 재사용](https://github.com/hanswug/obsidian-bases-stream/blob/0.3.3/src/stream-view.ts#L184-L290) | Bases 속성으로 그룹화, 그룹 접기·건수, 날짜·태그·하단 속성, 긴 글 펼치기. 상시 편집 시 부하에 유의 |
| [Journal Bases 2.2.2](https://github.com/dsebastien/obsidian-journal-base/blob/2.2.2/README.md#L55-L84) | 펼친 카드에서 읽기·Live Preview·소스 전환 | 일·주·월·분기·연 단위 카드와 여러 열의 회고 화면 | 일지 생성과 기간별 비교에 유용하다. 임의의 검색 결과를 한 줄로 훑는 용도에는 날짜 중심 구성이 제약이다 |

현재 수정판의 근거는 프로젝트의 [가상 목록과 포커스 처리](../src/FeedReactView.tsx), [생성 대기열](../src/FeedNote.tsx), [내장 편집기](../src/note-embed.ts), [탐색 키 처리](../src/feed-view.tsx)다. 수정판과 [Feed View](https://github.com/decaf-dev/obsidian-feed-view/blob/0.5.0/src/obsidian/internal/embeddedEditor.ts#L75-L100)는 Obsidian의 문서화되지 않은 노트 임베드 기능을 사용한다. Obsidian 업데이트 후에는 본문 편집과 저장을 다시 확인할 필요가 있다.

## 읽기와 일부 항목 편집에 특화된 대안

| 플러그인 | 표시 단위 | 피드에서 할 수 있는 일 |
|---|---|---|
| [Advanced Bases 0.5.3](https://github.com/Brightwav3/advanced-bases/blob/0.5.3/README.md#L15-L26) | 전체 노트의 읽기 미리보기 | [화면에 가까운 본문을 Markdown으로 렌더링](https://github.com/Brightwav3/advanced-bases/blob/0.5.3/src/feedView.ts#L55-L79)하고 긴 글 펼치기, 상단 속성 확인, 템플릿으로 노트 생성 |
| [Post Bases 1.1.3](https://github.com/temp176/obsidian-post-bases/blob/1.1.3/README.md#L120-L132) | 사진·아바타·본문 발췌 카드 | 선택한 태그·상태·즐겨찾기 속성 편집. 사진이 많은 자료를 분류할 때 유용 |
| [Bases Preview 1.1.3](https://github.com/codybontecou/obsidian-bases-preview/blob/1.1.3/README.md#L15-L19) | 표의 미리보기 열 | 본문 또는 특정 제목 아래를 기본 200자로 발췌. 필터에 맞는 새 노트 생성 |
| [Block View 1.7.2](https://github.com/timobechtel/obsidian-block-view/blob/1.7.2/README.md#L29-L36) | 문단·목록 항목·섹션 | 태그가 붙은 블록만 모아 보고 [미완료 항목에 직접 체크](https://github.com/timobechtel/obsidian-block-view/blob/1.7.2/README.md#L73-L77) |
| [Tasklines 1.14.0](https://github.com/casazium/tasklines/tree/1.14.0#readme) | 본문의 체크박스 하나당 한 행 | 여러 노트의 할 일을 모아 편집하고 보드·달력 등으로 확인. Tasks의 완료 처리 연동 |
| [Isotask 0.4.0](https://github.com/dgopsq/isotask/blob/0.4.0/README.md#L21-L34) | 노트 한 개당 할 일 하나 | 속성으로 기한·상태·우선순위를 관리. 반복 작업의 다음 회차를 새 노트로 생성 |

## 대량 노트에서 확인한 차이

- **현재 수정판의 직접 관측** — 테스트 보관함에서 합성 노트 1,000개를 대상으로 스크롤 위치를 100회 바꿨다. 스크롤이 멈춘 10개 지점에서 편집기 4~6개를 관측했다. 창 높이, 노트 길이, 포커스에 따라 수가 바뀌므로 6개가 고정 상한은 아니다.
- **Feed View 개발자의 측정** — [개발자 보고](https://github.com/decaf-dev/obsidian-feed-view/blob/0.5.0/README.md#L191)에 따르면 1,000개에서 약 130ms에 열렸고, 약 10개 행과 최대 9개 편집기를 유지했다. 장비·노트·측정 지점이 달라 이 수치로 두 플러그인의 속도 순위를 정할 수 없다.
- **Stream for Bases의 코드상 주의점** — [편집 모드 조건](https://github.com/hanswug/obsidian-bases-stream/blob/0.3.3/src/stream-post.ts#L194-L200)에 따라 **Show inline editor properties**를 켜도 즉시 편집기를 만든다. 대량 결과에서 편집기 생성을 줄이려면 **Click to edit**를 선택하고 해당 옵션을 꺼 둔다. 상시 편집 모드의 실제 메모리 사용량은 측정하지 않았다.

## Tasks와 Outliner 단축키

Windows용 Obsidian 1.16.2, Tasks 8.7.0, Outliner 4.16.6을 사용했다. 아래 단축키는 시험 환경에서 지정한 키다.

| 시험한 위치 | Tasks 완료 전환 Ctrl+Space | Outliner 들여쓰기 Ctrl+Shift+→ |
|---|---|---|
| 일반 Markdown 탭 | 완료일 입력 확인 | 작동 |
| 현재 Feed Bases 0.3.0의 Live Preview | 명령 사용 가능 여부 검사에서 거부 | 작동 |
| 별도 WorkspaceLeaf에 MarkdownView를 만든 최소 재현 실험 | 작동하지 않음 | 작동하지 않음 |

[Tasks의 명령 검사](https://github.com/obsidian-tasks-group/obsidian-tasks/blob/8.7.0/src/Commands/CreateEditorCallback.ts#L96-L109)는 전달받은 뷰가 `MarkdownView`인지 확인한다. 수정판의 임베드 편집기는 이 검사를 통과하지 못했다. 별도 뷰를 만든 실험에서는 이 검사를 통과할 수 있었지만 입력 포커스가 있어도 Obsidian의 `workspace.activeEditor`가 해당 뷰를 가리키지 않았다. 이 실험은 [Stream의 편집기 생성 방식](https://github.com/hanswug/obsidian-bases-stream/blob/0.3.3/src/stream-post.ts#L637-L745)을 검토하기 위한 것으로, Stream 자체의 실행 결과는 아니다.

**개선 우선순위**는 편집기 전체를 바꾸는 것보다 현재 입력 중인 피드 편집기에만 Tasks 완료 전환을 연결하는 것이다. [Tasklines의 구현](https://github.com/casazium/tasklines/blob/1.14.0/src/writer.ts#L40-L47)처럼 [Tasks API](https://github.com/obsidian-tasks-group/obsidian-tasks/blob/8.7.0/src/Api/TasksApiV1.ts#L22-L35)에 현재 줄과 파일 경로를 넘길 수 있다. 반복 작업은 결과가 두 줄일 수 있으므로 한 번의 편집으로 반영하고 실행 취소·커서 위치·중복 실행을 확인해야 한다. 이 프로젝트에서는 임시 실험으로 동작을 확인했으며 0.3.0 배포본에는 적용하지 않았다. 다른 Tasks 명령은 각각 별도로 확인해야 한다.

## 함께 설치하기 전에 확인할 점

1. 공개 원본과 수정판의 플러그인 ID가 모두 `feed-bases`다. 같은 보관함에서 원본으로 업데이트하면 수정판 파일이 교체될 수 있다.
2. [Advanced Bases](https://github.com/Brightwav3/advanced-bases/blob/0.5.3/src/feedView.ts#L15)와 [Feed Bases](https://github.com/edrickleong/obsidian-feed-bases/blob/0.2.0/src/feed-view.tsx#L13)는 Bases 뷰 ID가 모두 `feed`다. 등록 충돌 가능성이 있어 별도 보관함에서 비교하는 편이 좋다. [Feed View](https://github.com/decaf-dev/obsidian-feed-view/blob/0.5.0/src/constants.ts#L1-L12)의 뷰 ID는 `feed-view`다.
3. [Stream의 스타일](https://github.com/hanswug/obsidian-bases-stream/blob/0.3.3/styles.css#L6-L48)과 [현재 스타일](../styles.css)은 `.bases-feed-container` 등 일부 선택자가 같다. 동시에 활성화하면 너비나 간격에 서로 영향을 줄 가능성이 있다. 실제 충돌 여부는 시험하지 않았다.
