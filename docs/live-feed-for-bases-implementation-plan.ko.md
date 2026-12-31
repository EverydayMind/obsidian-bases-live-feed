# Live Feed for Bases 구현 계획

작성일 2026-12-31 · 기준 코드 Feed Bases 0.3.0 수정판 · 기준 실행 환경 Windows용 Obsidian 1.16.2 · Node 24.14.1

**목표**는 검색 결과가 많아도 화면 안의 노트를 곧바로 Live Preview로 편집하면서 Tasks 완료 처리, 접기, 그룹화, 읽기 전환, 메타데이터, 긴 글 축소, 답글을 차례로 지원하는 것이다. 아래 체크박스는 앞으로 구현할 작업을 나타낸다. 이 문서의 이름·기본값·성능 기준은 제안이며 등록이나 배포를 완료했다는 의미가 없다.

이 개정판은 실제 소스 코드([src/](../src/), [styles.css](../styles.css), [package.json](../package.json), [tsconfig.json](../tsconfig.json), [version-bump.mjs](../version-bump.mjs), [release.yml](../.github/workflows/release.yml))와 설치된 타입 정의(`obsidian` 1.11.4, `@codemirror/view` 6.38.6)를 대조해 구현 시 막히는 구조적 결함·API 계약·에지 케이스를 보완한 실행 명세다.

## 1. 이름과 기존 플러그인 공존 방안

| 항목 | 제안 | 적용 위치 |
|---|---|---|
| 플러그인 이름 | **Live Feed for Bases** | 플러그인 목록, README, 설정 |
| 플러그인 ID | `bases-live-feed` | 새 배포본의 manifest, npm 패키지 이름, 보관함 설치 폴더 |
| Bases 메뉴 표시명 | **Live Feed** | 뷰 선택 메뉴에서 기존 **Feed**와 구분 |
| Bases 뷰 ID | `bases-live-feed-view` | 뷰 등록, `BasesView.type`, 새 뷰의 `type`, CSS 선택자 |
| 스타일 범위 | `.bases-live-feed-*` 및 `--bases-live-feed-*` | 루트, 내부 요소, CSS 변수, DOM 탐색 선택자 |
| 첫 명령 ID | `toggle-task-done` | 전체 명령 ID는 `bases-live-feed:toggle-task-done` |

이름에서 **Live**는 본문을 곧바로 편집할 수 있다는 뜻이며 **for Bases**는 검색 결과를 표시하는 위치를 알려 준다. 플러그인 ID는 설치 폴더와 업데이트 경로를 결정하고, 뷰 ID는 기존 Bases 문서가 어떤 뷰를 열지 결정한다. 두 값은 따로 관리한다.

### 중복 확인 기록

2026-12-31에 확인한 [공식 플러그인 목록 12,542개](https://github.com/obsidianmd/obsidian-releases/blob/c575b071574ab5e1e22ceca3a79bd60416a2b3a0/community-plugins.json), [테마 목록 1,237개](https://github.com/obsidianmd/obsidian-releases/blob/c575b071574ab5e1e22ceca3a79bd60416a2b3a0/community-css-themes.json), [삭제된 플러그인 목록](https://github.com/obsidianmd/obsidian-releases/blob/c575b071574ab5e1e22ceca3a79bd60416a2b3a0/community-plugins-removed.json)에서 대소문자·공백·하이픈 등의 차이를 제거해 이름과 ID를 대조했다. 일치 항목은 없었다. GitHub의 [공개 저장소](https://github.com/search?q=%22bases-live-feed%22+in%3Aname%2Cdescription%2Creadme&type=repositories)와 [등록 요청](https://github.com/obsidianmd/obsidian-releases/pulls?q=is%3Apr+%22bases-live-feed%22)에서도 같은 후보를 찾지 못했다.

[공식 명명 규칙](https://docs.obsidian.md/Reference/Manifest)에 맞춘 후보이며 이름이 예약되지는 않는다. 비공개·미등록 플러그인과 모든 외부 뷰 ID를 확인할 수 없으므로 첫 배포 직전에 다시 검색한다. 이름을 선점당한 경우의 예비안은 **Leafstream for Bases**와 `leafstream-bases`다. 배포 후에는 채택한 ID를 유지한다.

### 0단계 · 개발 시작 전 준비 (리브랜딩·툴체인 정비)

- [ ] 현재 소스와 배포본을 기준점으로 보존한다. 독립 배포용 작업 사본에서 새 이름과 ID를 적용한다. 원본의 `feed-bases` 설치 폴더와 [원저작자의 MIT 고지](../LICENSE)를 유지한다.
- [ ] 새 사본에서 `manifest.json`, `package.json`, `package-lock.json`, `versions.json`, `README.md`, 알림 문구와 설치 경로를 맞춘다. 기존 저장소를 설치하는 BRAT 안내를 새 배포 경로와 구별한다.
- [ ] 아래 **치환 대상 전수 목록**을 빠짐없이 변경한다. 기존 `feed`를 별칭으로 등록하지 않는다.

| 파일 | 기존 식별자·문구 | 변경 대상 |
|---|---|---|
| [src/feed-view.tsx](../src/feed-view.tsx) | `FeedViewType = "feed"` | `"bases-live-feed-view"` |
| [src/feed-view.tsx](../src/feed-view.tsx) | `onPluginDisabled()` 문구 `"Reopen this base after enabling Feed Bases."` | `"Reopen this base after enabling Live Feed for Bases."` |
| [src/feed-view.tsx](../src/feed-view.tsx) | `.bases-feed-container`, `.bases-feed-empty`, `.bases-feed-entry-content` | `.bases-live-feed-*` |
| [src/FeedReactView.tsx](../src/FeedReactView.tsx) | `.bases-feed-*`, `--bases-feed-estimate` | `.bases-live-feed-*`, `--bases-live-feed-estimate` |
| [src/FeedNote.tsx](../src/FeedNote.tsx) | `.bases-feed-loading-placeholder`, `.bases-feed-entry-markdown` | `.bases-live-feed-*` |
| [src/note-embed.ts](../src/note-embed.ts) | `.bases-feed-embed`, `.bases-feed-container`(Esc 핸들러), `.bases-feed-preview-notice`, `.bases-feed-error` | `.bases-live-feed-*` |
| [src/note-embed.ts](../src/note-embed.ts) | `console.warn`/`console.error` 접두사 `"Feed Bases ..."` | `"Live Feed for Bases ..."` |
| [styles.css](../styles.css) | `.bases-embed > .bases-view[data-view-type="feed"]`, 모든 `.bases-feed-*`, `--bases-feed-estimate` | `data-view-type="bases-live-feed-view"`, `.bases-live-feed-*`, `--bases-live-feed-estimate` |
| [src/main.ts](../src/main.ts) | `name: "Feed"` | `name: "Live Feed"` |

- [ ] `registerBasesView()`는 `obsidian.d.ts` 기준 `boolean`을 반환한다. 반환값이 `false`이면 `console.error`와 `Notice`로 원인을 **1회만** 표시하고 해당 등록을 중단한다.
- [ ] **저장소 툴체인 결함 해소**:
  - [version-bump.mjs](../version-bump.mjs)가 `Bun.file`/`Bun.write`를 호출하지만 [package.json](../package.json)의 `version` 스크립트는 `node version-bump.mjs`이므로 Node 환경에서 즉시 크래시한다. `node:fs`(`readFileSync`/`writeFileSync`)로 교체한다.
  - [release.yml](../.github/workflows/release.yml)의 `oven-sh/setup-bun` 및 `bun install`/`bun run build`를 `actions/setup-node` + `npm ci` + `npm run build`로 통일하고, 독립 배포 사본에서 `bun.lock`을 제거한다.
  - [package.json](../package.json)의 `"obsidian": "latest"`를 검증한 명시적 버전으로 고정한다(아래 API 버전 항목 참조).
- [ ] **단위 테스트 실행 구조(`npm test`) 확정**:
  - Node 24와 기존 `esbuild`를 사용해 `tests/**/*.test.ts`를 임시 출력(예: `dist-test/` 또는 `os.tmpdir()` 하위)으로 번들하고 `node --test`로 실행한다. `obsidian` 런타임에 의존하지 않는 순수 모듈(`src/model/*`, `src/integrations/tasks-transform.ts`, `src/view-options.ts` 파서 등)을 테스트 대상으로 삼는다.
  - [tsconfig.json](../tsconfig.json)의 `include`를 `["src/**/*.ts", "src/**/*.tsx", "tests/**/*.ts"]`로 정리하고 `exclude: ["node_modules", "main.js", "dist", "dist-test"]`를 추가해 `tsc -noEmit`과 충돌하지 않게 한다.
- [ ] 테스트 보관함에 두 플러그인을 함께 설치한다. 기존 Base에서 **Feed** 뷰를 복제하고 복제본만 **Live Feed**로 바꾼다. 필터·정렬·표시 속성·`showProperties` 보존 여부를 확인한다. 뷰 전환이 옵션을 초기화하면 복제본에만 다시 적용한다. 보관함 전체의 `.base`와 Markdown 코드 블록을 자동 치환하지 않는다.
- [ ] 새 뷰를 비활성화해도 기존 **Feed**가 열리는지 확인한다. 기존 뷰로 돌아가는 것이 화면 복구 절차다. 노트에 저장한 편집과 사용자가 만든 답글은 유지한다.

## 2. 구현 순서와 공통 아키텍처 계약

각 단계가 끝날 때 아래의 완료 조건과 공통 검증을 통과한 빌드를 남긴다. 다음 단계가 이전 단계의 편집·탐색 기능에 영향을 주면 해당 검증을 반복한다.

| 순서 | 기능 | 중심 작업 | 최초 사용 시 동작 |
|---|---|---|---|
| 1 | Tasks 완료 전환 | 포커스 편집기와 Tasks API 연결, 순수 줄 변환기, 단축키 어댑터 | Tasks가 사용 가능할 때만 명령 활성화 |
| 2 | 노트별 접기 | `WeakMap<TFile, string>` 안정 키 전환, 행 상태와 편집기 수명 분리 | 모두 펼침 |
| 3 | Bases 기본 그룹화 | `FeedRow` 판별 유니온, 그룹 헤더·노트 통합 가상 목록, 그룹 기준 포커스 보류 | Base의 그룹 설정 따름 |
| 4 | 전체 읽기·편집 전환 | 본문 렌더러 전환, dirty 스냅샷 보호, 공유 재귀 방지, 디바운스 갱신 | Live Preview |
| 5 | 생성일·수정일·태그 | 뷰 단위 단일 이벤트 구독 + 파일별 경량 메타데이터 갱신 | 세 항목 모두 숨김 |
| 6 | 긴 글 높이 제한 | 읽기 모드 전용 클리핑 분리 DOM, `ResizeObserver` 히스테리시스 | 제한 없음 |
| 7 | 답글·스레드 | 원자적 파일 생성, 순환·체인 평탄화 순수 알고리즘 | 사용자가 켤 때 활성화 |

### 목표 모듈 구조 (`src/`)

`main.ts`를 최소화하고 각 파일을 200~300줄 이내의 단일 책임 모듈로 유지한다.

| 파일 | 책임 |
|---|---|
| `src/main.ts` | 플러그인 생명주기(`onload`/`onunload`), 뷰 등록(실패 1회 알림), 설정 탭·명령 등록 |
| `src/settings.ts` | 전역 설정 인터페이스·기본값·`loadData()`/`saveData()` 검증·설정 탭 (`reuseTasksHotkey` 등) |
| `src/view-options.ts` | `BasesViewRegistration.options()` 선언, `BasesViewConfig` 파서/기본값 일람 |
| `src/feed-view.tsx` | `BasesView` 구현, React 루트·`PageUp`/`PageDown`·키보드 포커스·뷰 단위 이벤트 구독 관리 |
| `src/FeedReactView.tsx` | TanStack Virtual 오케스트레이션, `PinnedFocusAnchor`, sticky header + 우측 액션 바 |
| `src/FeedNote.tsx` | 편집기/읽기 본문 생성 대기열(`createEditorQueue`) 및 모드 전환 수명 관리 |
| `src/note-embed.ts` | 비공개 `MarkdownEmbed`/`embedRegistry` 접근 격리, `EditorView` 바인딩 등록/해제, `dirty`/저장 |
| `src/render/reading-note.ts` | `MarkdownRenderer.render()` 래퍼, 링크 위임·호버, 읽기 전용 체크박스 처리, 세대 번호 |
| `src/render/recursion-guard.ts` | `NoteEmbed`와 `ReadingNoteRenderer`가 공유하는 `renderedFiles: WeakMap<Element, TFile>` |
| `src/model/stable-file-id.ts` | `WeakMap<TFile, string>` 기반 안정 파일 식별자(`getStableFileId`) |
| `src/model/feed-rows.ts` | `FeedRow` 유니온 타입, 그룹 키 정규화, 정렬·접기·스레드 반영 평탄화 순수 함수 |
| `src/model/threads.ts` | `live_feed_parent` 파싱 결과 기반 1단계 스레드·순환 검출 순수 알고리즘 |
| `src/integrations/tasks.ts` | 비공개 `app.plugins` 기반 Tasks API v1 접근 어댑터 |
| `src/integrations/tasks-transform.ts` | 순수 줄 교체·삭제·반복 작업·커서 계산 및 CodeMirror 트랜잭션 생성 |
| `src/integrations/hotkeys.ts` | 비공개 `app.hotkeyManager` 조회·매칭·충돌 검사 격리 어댑터 |
| `src/commands/toggle-task.ts` | `toggle-task-done` 명령 구현 및 `checkCallback` |
| `src/commands/create-reply.ts` | 답글 파일명 생성·중복 회피·`stringifyYaml`·`vault.create` 원자 생성 |
| `src/ui/NoteHeader.tsx` | 제목 링크·접기 버튼·우클릭·호버 프리뷰·(7단계) 답글 버튼 |
| `src/ui/GroupHeader.tsx` | 그룹명·건수·그룹 접기 버튼 |
| `src/ui/NoteMeta.tsx` | 생성일·수정일·태그 한 줄 표시 (per-file 경량 구독) |
| `src/ui/ExpandableBody.tsx` | 읽기 모드 본문 클리핑·바깥 토글 버튼·`ResizeObserver` 히스테리시스 |
| `src/ui/ReplyDialog.tsx` | 답글 작성 모달 (원문·저장 폴더·파일명·내용·생성/취소) |

### 공통 설계 불변식

1. **가상 목록과 생성 대기열 유지**: [FeedReactView.tsx](../src/FeedReactView.tsx)의 TanStack Virtual과 [FeedNote.tsx](../src/FeedNote.tsx)의 생성 대기열을 유지한다. 기본 범위는 화면에 보이는 행, 위아래 한 행씩(`overscan: 1`), 그리고 현재 입력 중인 행이다. 한 프레임에 편집기 생성을 최대 한 건 시작한다. 결과 개수에 따라 전체를 읽기 모드로 바꾸지 않는다.
2. **안정적 파일 식별자 (`WeakMap<TFile, string>`)**: 현재 [FeedReactView.tsx](../src/FeedReactView.tsx)의 `getItemKey: (i) => ordered[i].path`는 파일 이름 변경(rename) 시 키가 바뀌어 편집기 재마운트와 상태 유실을 유발한다. `src/model/stable-file-id.ts`에서 `WeakMap<TFile, string>`으로 단조 증가 ID(`f1`, `f2`, …)를 부여해 `getItemKey`, `collapsedFileIds`, `expandedBodyIds`, `PinnedFocusAnchor`에 공통 사용한다.
3. **가상 목록 행 판별 유니온 (`FeedRow`) 및 동적 `estimateSize`**:
   ```ts
   type FeedRow =
     | {
         kind: "group-header";
         key: string;          // 정규화된 고유 그룹 키
         groupKey: string;
         label: string;
         hasKey: boolean;
         count: number;        // 그룹 내 전체 Markdown 노트 수 (원문+답글)
         collapsed: boolean;
         ephemeral?: boolean;  // 편집 중 보류로만 남아 있는 임시 헤더 여부
       }
     | {
         kind: "note";
         key: string;          // getStableFileId(file)
         fileId: string;
         file: TFile;
         groupKey: string;
         depth: 0 | 1;         // 7단계: 원문/독립 0, 답글 1
         parentFileId?: string;
         replyCount: number;
         collapsed: boolean;
       };
   ```
   - `estimateSize(index)`는 `group-header` ≈ `40px`, 접힌 `note` ≈ `48px`, 펼친 `note` ≈ `280px`로 분기한다.
4. **포커스 보류 (`PinnedFocusAnchor`)와 클릭 유실 방지**:
   - 기존 인덱스 기반 `splice(focused.index, 0, focused.file)`는 그룹화·스레드 도입 시 노트를 다른 그룹에 잘못 끼워 넣는다. `{ file, fileId, groupKey, indexInGroup }` 기준으로 포커스 이탈 시까지 **원래 그룹과 그 안의 상대 위치에 1회만 고정**한다. 해당 그룹에 다른 노트가 없어져도 포커스가 떠날 때까지 `ephemeral: true` 헤더를 유지한다.
   - `mtime` 정렬 뷰에서 입력 직후 접기 버튼·제목 링크·상단 버튼을 클릭할 때 `blur`가 `click`보다 먼저 발생해 행이 재정렬되면 클릭이 씹힌다(missed click). 헤더/액션 버튼에서 `onPointerDown`으로 pending click을 표시하거나 재정렬을 `requestAnimationFrame` 한 틱 뒤(클릭 이벤트 종료 후)로 지연해 클릭을 보존한다.
   - 필터에서 제외되거나 삭제된 파일은 `ordered`에서 즉시 제거하고 `PinnedFocusAnchor`를 초기화한다.
5. **뷰 옵션 (`src/view-options.ts`)과 상단 액션 바 계약**:

   | 키 | 옵션 타입 | 기본값 | 파서·비고 |
   |---|---|---|---|
   | `displayMode` | `dropdown` (`"live"`, `"reading"`) | `"live"` | 허용값 외 `"live"` 폴백 |
   | `showProperties` | `toggle` | `false` | 기존 옵션 유지 |
   | `showCreated` | `toggle` | `false` | `showProperties`와 독립 |
   | `showModified` | `toggle` | `false` | `showProperties`와 독립 |
   | `showTags` | `toggle` | `false` | `showProperties`와 독립 |
   | `readingMaxHeight` | `dropdown` (`"0"`, `"320"`, `"480"`, `"720"`) | `"0"` | 문자열 → 숫자 파서(`0 | 320 | 480 | 720`); `shouldHide` 사용 여부 검토 |
   | `enableThreads` | `toggle` | `false` | 7단계 스레드 활성화 |

   - `BasesViewConfig`는 직렬화·역직렬화되므로 모든 옵션 파서는 알 수 없는 값/누락 값을 기본값으로 안전하게 정규화한다.
   - 상단 모드 토글 등 뷰 액션은 `.bases-live-feed-sticky-header` 우측 액션 영역에 배치해 sticky 높이가 리스트 오프셋과 항상 일치하도록 한다. 버튼에서 `config.set()`을 호출한 뒤 Obsidian이 `onDataUpdated()`를 즉시 호출하지 않는 경우에 대비해 로컬 리렌더 트리거를 함께 연결한다.
   - 접힘(`collapsedFileIds`), 그룹 접힘(`collapsedGroupKeys`), 본문 확장(`expandedBodyIds`), 포커스(`PinnedFocusAnchor`)는 각 뷰 인스턴스 메모리에만 둔다.
6. **스크롤 앵커 보정 정책**:
   - 기본(타이핑 중): `item.end <= scrollOffset`일 때만 스크롤 보정해 뷰포트 상단에 걸친 긴 노트 입력 시 화면이 튀지 않게 한다.
   - 예외(명시적 접기/펼치기, 그룹 접기/펼치기, 모드 전환, 긴 글 접기): 조작한 행이 뷰포트 상단에 걸쳐 있거나 위쪽에 있는 경우 해당 행 상단(또는 기준 노트)이 화면 밖으로 튀지 않도록 1회 스크롤 오프셋을 보정한다.
7. **비공개 API 격리 매트릭스**:

   | 비공개 API | 격리 파일 | 런타임 능력 검사 | 실패 시 폴백 |
   |---|---|---|---|
   | `app.embedRegistry` | `src/note-embed.ts` | `getEmbedCreator` 또는 `embedByExtension?.md` 존재 여부 | 읽기 미리보기 + 원문 열기 안내 |
   | `MarkdownEmbed` (`loadFile`, `showEditor`, `getMode`, `requestSave`, `editMode.cm`) | `src/note-embed.ts` | 각 메서드·속성 타입 확인 및 `try/catch` | 해당 카드만 읽기 미리보기 + 원문 열기 안내 |
   | `app.plugins.plugins["obsidian-tasks-plugin"]?.apiV1` | `src/integrations/tasks.ts` | `executeToggleTaskDoneCommand`가 함수인지 매 호출 확인 | 명령 비활성화(no-op) |
   | `app.hotkeyManager` (`getHotkeys`, `getDefaultHotkeys`, `bakedHotkeys`) | `src/integrations/hotkeys.ts` | 메서드 존재 및 반환 배열 타입 확인 | 자동 키 재사용 비활성 + **설정 → 단축키** 수동 지정 안내 |

8. **API 타입 및 `minAppVersion` 정책**:
   - 실행 환경 1.16.2와 현재 설치된 타입 패키지 1.11.4를 구분한다. 새 사본에서 [공개 타입 1.16.0](https://github.com/obsidianmd/obsidian-api/blob/3dd534d82a0bba0cc383657c95d83fa351646d72/obsidian.d.ts)으로 별도 빌드를 확인하고 `package.json`의 `obsidian` 버전을 고정한다.
   - 현재 `obsidian.d.ts` 기준으로 `BaseOption.shouldHide`와 `BasesView.createFileForView`는 `@since 1.10.2`다. `minAppVersion: "1.10.0"`을 유지하려면 이 두 API를 쓰지 않거나, 사용 시 `minAppVersion`을 `"1.10.2"`(또는 실시험 통과 하한 버전)로 올린다.

## 3. 단계별 작업과 완료 조건

### 1단계 · Tasks 완료 전환

**작업 파일** — `src/integrations/tasks.ts`, `src/integrations/tasks-transform.ts`, `src/integrations/hotkeys.ts`, `src/commands/toggle-task.ts`, `src/note-embed.ts`, `src/main.ts`, `src/settings.ts`

[Tasks 8.7.0의 명령 검사](https://github.com/obsidian-tasks-group/obsidian-tasks/blob/8.7.0/src/Commands/CreateEditorCallback.ts#L104-L139)는 `MarkdownView` 여부를 확인한다. 기존 시험에서 피드 임베드는 검사를 통과하지 못했다. [Tasks의 줄 변환 API](https://github.com/obsidian-tasks-group/obsidian-tasks/blob/8.7.0/src/Api/TasksApiV1.ts#L26-L34)를 호출하는 방식은 임시 시험으로 확인했다. 여기서는 **Toggle task done**만 구현한다.

- [ ] **활성 편집기 안전 조회 (`EditorView.findFromDOM` + `WeakMap`)**:
  - 전역 싱글턴 포커스 변수는 멀티 윈도우·분할 탭·중첩 임베드에서 누락/경합 위험이 있다. `src/note-embed.ts`에 `WeakMap<EditorView, FeedEditorBinding>`(`{ file, embedEl, markDirty, flush }`)을 두고 임베드 생성 시 등록, 언마운트 시 삭제한다.
  - 명령 실행 시 입력이 발생한 창(`activeWindow` 또는 이벤트의 `view`)의 `document.activeElement`에서 `EditorView.findFromDOM()`으로 `cm`을 찾는다. `cm`이 `WeakMap`에 등록되어 있고 `cm.dom.closest(".bases-live-feed-embed") === binding.embedEl`일 때만 대상으로 인정한다(중첩 임베드 오탐 방지).
- [ ] **명령 등록 (`addCommand` + `checkCallback`)**:
  - 피드 전용 명령 `toggle-task-done`을 등록한다. `checkCallback(checking)`에서 `checking === true`일 때는 문서를 절대 수정하지 않고 (1) 유효한 `FeedEditorBinding` 존재, (2) Tasks `apiV1.executeToggleTaskDoneCommand` 사용 가능, (3) `cm.state.readOnly === false`, (4) 단일 커서·단일 줄 선택 가드만 확인한다.
  - Tasks 플러그인 비활성화/재활성화에 대비해 API 객체는 캐시하지 않고 호출 시점에 조회한다.
- [ ] **순수 줄 변환·트랜잭션 규격 (`src/integrations/tasks-transform.ts`)**:
  - `executeToggleTaskDoneCommand(lineText, filePath)`의 반환값 `nextText`에 따라 아래와 같이 CodeMirror 트랜잭션 1회로 반영한다.

  | 경우 | 조건 | 문서 변경 범위 | 커서 위치 |
  |---|---|---|---|
  | 변경 없음 | `nextText === lineText` | 트랜잭션 디스패치 생략 (undo 스택 오염 방지) | 유지 |
  | 한 줄 교체 | `!nextText.includes("\n") && nextText !== ""` | `from = line.from`, `to = line.to`, `insert = nextText` | 기존 줄 내 오프셋을 `[from, from + nextText.length]`로 클램프 |
  | 여러 줄(반복 작업) | `nextText.includes("\n")` | `from = line.from`, `to = line.to`, `insert = nextText` | 완료 처리된 줄/원래 오프셋 기준 안전 클램프(Tasks 원래 명령 기준과 대조 확정) |
  | 줄 삭제 | `nextText === ""` | ① 단일 줄 문서: `from = line.from, to = line.to` ② 중간 줄(`line.to < doc.length`): `from = line.from, to = line.to + 1` ③ 마지막 줄(`line.number > 1 && line.to === doc.length`): `from = line.from - 1, to = line.to` | 삭제 후 인접 줄 시작(단일 줄은 0)으로 클램프 |

  - 일반 텍스트·목록을 체크박스로 바꾸는 동작도 [Tasks 원래 명령](https://github.com/obsidian-tasks-group/obsidian-tasks/blob/8.7.0/src/Commands/ToggleDone.ts)을 따른다. 파일 전체 덮어쓰기와 별도 저장 경로는 만들지 않는다.
  - `cm.dispatch(...)` 후 임베드의 `dirty` 플래그 및 Obsidian 자동 저장이 정상적으로 트리거되는지 확인하고, 필요 시 기존 `requestSave.run()` 경로를 호출한다.
- [ ] **단축키 자동 재사용 어댑터 (`src/integrations/hotkeys.ts`)**:
  - 전역 설정 `reuseTasksHotkey`(기본값 `true`, 설정 탭에서 해제 가능)를 둔다.
  - `hotkeyManager.getHotkeys("obsidian-tasks-plugin:toggle-done")` 반환값이 `[]`이면 사용자가 **명시적으로 해제**한 것이므로 재사용하지 않는다. `undefined`일 때만 `getDefaultHotkeys(...)`로 폴백한다.
  - `Mod`는 macOS에서 `Meta`, 그 외에서 `Ctrl`로 매핑하고 `event.key` 대소문자·공백(`" "`/`"Space"`)을 정규화해 비교한다.
  - **단일 실행 경로·이중 실행 방지**: 피드 전용 명령 `bases-live-feed:toggle-task-done`에 이미 사용자 지정 단축키가 배정되어 있거나, 같은 키가 다른 명령과 충돌하면 자동 가로채기를 **생략**하고 설정 탭/문서에서 **설정 → 단축키** 수동 지정을 안내한다. 자동 가로채기 시에는 `.bases-live-feed-container`의 **캡처 단계** `keydown`에서 1회 처리하고 `event.preventDefault()` + `event.stopPropagation()`을 호출해 중복 실행을 차단한다.
  - 시험에 쓴 `Ctrl+Space`를 강제 지정하지 않는다.
- [ ] **실행 제외 가드**: `event.isComposing`(한글 조합 중), `event.repeat`(키 자동 반복), 다중 커서·여러 줄 선택, 읽기 모드, `input`/`textarea`/`select` 입력 폼, 중첩 임베드에서는 자동 연동을 건너뛴다. 전역 명령·`workspace.activeEditor`·다른 플러그인의 콜백은 교체하지 않는다.

**완료 조건** — 일반 탭과 피드에서 동일한 테스트 줄을 처리하여 완료일, 반복 순서, 사용자 상태, 삭제(단일/중간/마지막 줄), 첫 줄·마지막 줄, 변경 없음(undo 미추가), 실행 취소와 다시 실행 결과를 대조한다. 한 번 누르면 한 번만 처리하고 다른 노트에는 변경이 없어야 한다. Tasks를 껐다 켜거나 단축키를 해제·변경해도 오래된 연결이 남지 않아야 한다. Outliner 들여쓰기, 한글 입력, 일반 탭 명령을 별도 확인한다. 기존 단축키 자동 재사용과 별도 명령의 검증 결과를 구분해 기록한다.

### 2단계 · 개별 노트 접기와 펼치기

**작업 파일** — `src/model/stable-file-id.ts`, `src/FeedReactView.tsx`, `src/ui/NoteHeader.tsx`, `src/FeedNote.tsx`, `styles.css`

- [ ] `FeedReactView.tsx`의 `getItemKey`를 `file.path`에서 `getStableFileId(file)`(`WeakMap<TFile, string>`)로 전환한다.
- [ ] 제목 링크 옆에 독립된 접기 `<button>`을 추가한다. 제목 클릭·Ctrl/Cmd 클릭·우클릭 컨텍스트 메뉴·호버 링크 동작을 보존한다. 버튼에 접근 가능한 `aria-label`(예: `"Collapse note: <title>"` / `"Expand note: <title>"`)과 `aria-expanded`를 제공하고 `Enter`·`Space`로 동작시킨다.
- [ ] 접힘 상태 `collapsedFileIds: Set<string>`를 가상 행 밖의 뷰 인스턴스 메모리에 둔다. 스크롤로 카드가 제거·복원되거나 제목(파일명)이 변경되어도 상태를 유지한다. 목록에서 삭제된 파일의 ID는 `onDataUpdated` 시 정리하고, 닫은 뷰의 상태는 버린다.
- [ ] **편집 중 접기 시퀀스**:
  1. 현재 입력 중인 카드를 접을 때 한글 조합 중(`cm.composing`)이면 `compositionend` 이후까지 저장·언마운트를 지연한다.
  2. `flush()`(`requestSave.run()`)로 대기 중인 저장을 즉시 반영한다.
  3. 포커스를 접기 버튼으로 이동한다(공통 클릭 유실 방지 규칙 적용).
  4. `createEditorQueue`의 대기 작업을 취소하고 `NoteEmbed`를 언로드한다.
  5. 접힌 행은 제목(및 5단계 메타데이터 선택 정책에 따른 헤더)만 렌더링한다.
- [ ] `estimateSize`를 접힘(`~48px`)·펼침(`~280px`)으로 분기하고, 높이 변화 후 행을 재측정한다. 뷰포트 상단에 걸친 행을 접을 때는 기준 노트와 화면 내 위치가 튀지 않도록 스크롤을 보정한다. 키보드 탐색(`PageUp`/`PageDown`) 대상으로 접힌 노트의 제목은 유지한다.
- [ ] **범위 명시**: 전체 접기/펼치기 버튼은 2단계 필수 범위에 포함하지 않으며(개별 접기 검증 후 추가 여부 결정), 넣을 경우 현재 필터에 보이는 노트만 대상으로 한다.

**완료 조건** — 긴 노트에서 입력 직후(한글 조합 포함) 접고 다시 펼쳐도 마지막 글자가 보존된다. 접은 본문에 활성 편집기·대기열 작업이 없고, 스크롤 왕복과 파일명 변경 후에도 상태가 유지된다. 같은 Base를 두 탭에 열어 한쪽에서만 접을 수 있다.

### 3단계 · Bases 기본 그룹화

**작업 파일** — `src/feed-view.tsx`, `src/model/feed-rows.ts`, `src/ui/GroupHeader.tsx`, `src/FeedReactView.tsx`

- [ ] 현재의 평면 파일 변환을 [BasesQueryResult.groupedData](https://github.com/obsidianmd/obsidian-api/blob/3dd534d82a0bba0cc383657c95d83fa351646d72/obsidian.d.ts#L1891-L1914) 기반으로 확장한다.
- [ ] **"그룹 미설정" vs "모두 빈 값" 구분**: `groupedData.length === 1 && !groupedData[0].hasKey()`일 때는 `config.get("groupBy")` 존재 여부로 그룹 미설정과 "모든 노트가 빈 값인 단일 그룹"을 구분한다. 1.16.2에서 `hasKey()`와 `config.get("groupBy")`의 실제 반환값을 실측해 기록한다.
- [ ] **그룹 키 정규화 (`src/model/feed-rows.ts`)**:
  - `group.hasKey()`가 `false`이면 고정 키 `"__empty__"`, 표시 라벨 `"No value"`(또는 현지화 문구)를 사용한다.
  - `hasKey()`가 `true`이면 `(key.constructor as typeof Value).type ?? key.constructor.name`과 `key.toString()`을 결합해 후보 키를 만들고, 같은 후보 키에 대해 `Value.equals()`로 충돌을 검사한다(충돌 시 접미사 `#2` 등 부여).
  - 그룹 헤더 표시에는 텍스트(`toString()`)를 우선 사용하고 링크·날짜 서식 품질이 부족하면 `Value.renderTo()` 적용 범위를 별도 검증한다(리액트 외부 DOM 컨테이너로 격리).
- [ ] **정렬 정책 일치**:
  - 그룹 없음 + 정렬 없음: 기존 제목 자연 정렬(`Intl.Collator`, `numeric: true`, `sensitivity: "base"`).
  - 그룹 있음 + 정렬 없음: Bases `groupedData`의 그룹 순서와 각 그룹의 `entries` 순서를 그대로 따른다.
  - 정렬 있음: Bases 결과를 그대로 따른다.
  - Markdown(`.md`) 파일만 세고 필터 후 빈 그룹은 제외한다(단, `PinnedFocusAnchor`가 가리키는 임시 빈 그룹은 포커스 이탈 전까지 유지).
- [ ] **행 모델과 접기 분리**: `FeedRow`(`group-header` | `note`)로 렌더링하고 그룹 헤더에 그룹명·건수(Markdown 노트 수)·접기 `<button>`(`aria-expanded`)을 표시한다. 접힌 그룹(`collapsedGroupKeys: Set<string>`)은 하위 `note` 행을 가상 목록에서 제외하되 개별 노트 접힘 상태(`collapsedFileIds`)는 보존한다.
- [ ] **편집 중 그룹 이동·접기**: 현재 편집 중인 노트의 그룹 값이 바뀌면 `PinnedFocusAnchor`로 포커스를 잃을 때까지 원래 그룹(필요 시 `ephemeral: true` 헤더)과 상대 위치에 1회만 유지한다. 편집 중인 노트가 속한 그룹 헤더를 접으면 2단계와 동일하게 조합 종료 → 저장 → 그룹 헤더 버튼 포커스 이동 후 하위 행을 숨긴다.
- [ ] **Sticky Header 및 키보드 탐색**: 맨 위 가상 행이 `group-header`이면 Sticky Header는 현재 보이는 **첫 번째 `note` 행**의 제목을 표시한다. `PageUp`/`PageDown`은 `group-header`를 건너뛰고 보이는 `note` 행 사이에서만 이동한다(목록 시작/끝 경계에서 클램프).

**완료 조건** — 프로젝트명·날짜·수식·빈 속성·모두 빈 값 그룹의 건수와 순서가 동일 조건의 기본 Bases 결과와 맞는다. 그룹 전체 접기, 일부 펼치기, 그룹 해제와 재정렬, 편집 중 그룹 이동에서 중복·누락·포커스 이동이 없다. 그룹 수에 비례해 편집기 수가 증가하지 않는다.

### 4단계 · 전체 읽기 모드와 Live Preview 전환

**작업 파일** — `src/view-options.ts`, `src/render/recursion-guard.ts`, `src/render/reading-note.ts`, `src/FeedNote.tsx`, `src/note-embed.ts`, `src/FeedReactView.tsx`

- [ ] 뷰별 `displayMode` 옵션(`"live"` | `"reading"`, 기본 `"live"`)을 `src/view-options.ts`에 선언하고 Sticky Header 우측 토글 버튼과 Bases 설정 메뉴가 같은 값을 읽고 쓰게 한다.
- [ ] **공유 재귀 방지 (`src/render/recursion-guard.ts`)**: 기존 `note-embed.ts` 내부의 `renderedFiles = new WeakMap<Element, TFile>()`를 공용 모듈로 분리해 `NoteEmbed`와 `ReadingNoteRenderer`가 모두 사용한다. 중첩 Base가 같은 노트를 포함할 때 모드와 무관하게 무한 렌더링을 차단한다.
- [ ] **`live → reading` 전환 시 저장 레이스 방지**:
  - 활성 에디터가 `dirty` 상태이면 `cm.state.doc.toString()` 스냅샷을 읽기 렌더러의 **초기 콘텐츠**로 우선 전달해 방금 입력한 글이 깜빡이거나 사라지지 않게 한다. 동시에 `flush()`(`requestSave.run()`)를 호출하고 저장 완료 후 이후 외부 수정부터 `vault.cachedRead()`를 사용한다.
  - 조합 중인(`cm.composing`) 입력은 보호하고, `reading` 전환 시 대기 중인 편집기 생성 작업을 취소한다.
- [ ] **읽기 렌더러 상호작용 (`src/render/reading-note.ts`)**:
  - 화면 주변 카드에만 `vault.cachedRead()`와 `MarkdownRenderer.render(app, content, el, file.path, component)`를 사용한다. 일반 읽기 화면에는 임베드 오류 안내를 표시하지 않는다.
  - `a.internal-link` 클릭을 위임해 `Keymap.isModEvent(event)`와 함께 `app.workspace.openLinkText()`로 열고, `hover-link` 트리거를 연결한다.
  - 기본 Markdown 체크박스는 읽기 모드에서 **읽기 전용**(`disabled` 또는 변경 무시)으로 처리해 미저장 토글 혼란을 막는다. 타사 post-processor가 제공하는 쓰기 동작은 시험 후 지원 범위를 문서에 명시한다.
  - 읽기 모드에서 `showProperties` 옵션이 켜져 있을 때 프론트매터 표시 여부(1차는 본문만 렌더링하고 옵션 미적용을 UI/문서에 명시할지 여부)를 명확히 구분해 일관되게 처리한다.
- [ ] **외부 수정 갱신 및 세대 번호**: 뷰 단위 단일 `vault.on("modify")` 리스너를 등록해 **현재 마운트된 읽기 카드 맵**에 해당 파일이 있을 때만 `150ms` 디바운스로 재렌더한다. 비동기 읽기/렌더 작업마다 세대 번호(generation)를 증가시켜 이전 결과를 폐기한다.
- [ ] **모드 전환 상태 보존**: 기준 노트, 화면 내 위치, 접힘 상태, 그룹 상태를 유지한다. `live`로 돌아올 때는 필요한 편집기만 `createEditorQueue`로 순차 생성한다.

**완료 조건** — 모드를 연속 20회 바꾸고 마지막 입력(특히 저장 지연 중 전환), 내부 링크·이미지, 화면 위치와 접힘 상태를 확인한다. 읽기 모드에서 피드가 직접 만든 편집기는 0개다. 중첩 Base가 읽기/편집 모드 모두에서 재귀하지 않는다. 외부 수정이 화면 밖 카드의 파일 읽기를 유발하지 않는다.

### 5단계 · 생성일·수정일·태그 표시

**작업 파일** — `src/ui/NoteMeta.tsx`, `src/view-options.ts`, `src/feed-view.tsx`, `src/FeedReactView.tsx`, `styles.css`

- [ ] 뷰별로 `showCreated`, `showModified`, `showTags`를 독립적으로 켜도록 한다. 제목 아래 한 줄을 사용하며 모두 꺼져 있으면 DOM 공간을 차지하지 않는다. 기존 `showProperties`와 완전히 분리한다.
- [ ] **뷰 단위 단일 구독 + 파일별 경량 갱신**: `feed-view.tsx`가 `metadataCache.on("changed")`와 `vault.on("modify" | "rename")`을 **뷰당 1회** 구독하고, `Map<string, Set<() => void>>`(fileId 키) 기반 스토어로 **해당 카드의 `NoteMeta`만** `useSyncExternalStore`로 리렌더한다. `FeedNote` 및 가상 목록 전체 리렌더와 분리해, 수정일로 정렬한 뷰에서도 입력 도중 편집기를 교체하지 않는다.
- [ ] **날짜·태그 규격**:
  - 날짜는 `TFile.stat.ctime`·`mtime`을 `Intl.DateTimeFormat(undefined, ...)`(시스템 언어·시간대)로 표시하고, 전체 일시 문자열을 `title` 툴팁으로 제공한다. `ctime`이 파일 이동/복사/동기화 환경에서 실제 작성일과 다를 수 있다는 한계를 문서에 명시한다.
  - 태그는 `metadataCache.getFileCache(file)`와 `getAllTags(cache)`에서 얻고 **대소문자 비구분 중복 제거(첫 표기 유지)** 한다. 캐시가 준비되지 않으면 해당 항목만 비워 둔다.
  - 태그가 많을 때 `flex-wrap: wrap`으로 자연 줄바꿈하고, 1차 구현에서는 읽기 전용 표시 칩으로 두어 클릭 동작 충돌을 피한다(검색 연동은 후속 검토).
- [ ] 접힌 노트에도 메타데이터 줄을 표시할지(헤더 포함) 아니면 숨길지 일관되게 적용한다(기본 권장: 세 항목 중 하나 이상 켜져 있을 때만 표시, 접힌 행 `estimateSize`에 반영).

**완료 조건** — 태그 중복(대소문자·YAML+본문), 태그 없는 파일, 한글·중첩 태그, 외부 수정, 이름 변경, 좁은 화면, 다수 태그 줄바꿈을 확인한다. 메타데이터 표시 때문에 본문 파일 추가 읽기나 전체 보관함 검색이 발생하지 않는다.

### 6단계 · 긴 노트의 표시 높이 제한

**작업 파일** — `src/view-options.ts`, `src/render/reading-note.ts`, `src/ui/ExpandableBody.tsx`, `styles.css`

- [ ] 첫 구현은 읽기 모드에만 적용한다. Live Preview에서는 커서·선택·한글 조합 영역이 가려지지 않도록 전체 높이를 유지한다.
- [ ] `readingMaxHeight`는 `DropdownOption`(`"0": "No limit"`, `"320": "320 px"`, `"480": "480 px"`, `"720": "720 px"`)으로 제공하고 기본값은 `"0"`이다. `view-options.ts`에서 숫자(`0 | 320 | 480 | 720`)로 파싱한다. (`displayMode === "live"`일 때 숨기기 위해 `shouldHide`를 쓰면 `minAppVersion >= 1.10.2`가 필요함을 확인한다.)
- [ ] **측정 진동 방지 DOM 분리**:
  ```
  <div class="bases-live-feed-body-clip" style={{ maxHeight: isClamped ? maxHeight : undefined }}>
    <div ref={bodyInnerRef}>  {/* ResizeObserver 관찰 대상: 순수 본문 높이만 측정 */}
      ...rendered markdown...
    </div>
  </div>
  {isOverflowing && <button class="bases-live-feed-expand-toggle">더 보기 / 접기</button>}
  ```
  - 토글 버튼을 클리핑 영역 **바깥**에 두어 버튼 유무가 본문 높이를 바꾸지 않게 한다.
  - **히스테리시스**: `scrollHeight > maxHeight + 24`일 때만 `isOverflowing = true`로 전환해 경계 높이에서 버튼이 깜빡이지 않게 한다.
- [ ] **포커스 자동 확장 및 스크롤 보정**:
  - 잘린 영역의 링크 등으로 키보드 포커스가 이동하면 `onFocusCapture`에서 자동으로 확장하고 `clipContainer.scrollTop = 0`으로 초기화한다.
  - **접기** 버튼을 눌러 긴 본문이 축소될 때 카드 상단이 뷰포트 위로 벗어난 상태면 카드 상단이 화면에 남도록 스크롤을 보정한다.
- [ ] 가상화 범위 안에서만 `ResizeObserver`를 연결한다. 이미지·수식 로딩과 창 크기 변화 후 필요한 행만 재측정하고 언마운트 시 `disconnect()`한다. 노트 전체 접힘(`collapsedFileIds`)과 본문 높이 확장(`expandedBodyIds`)을 별도 `Set<string>` 상태로 둔다.

**완료 조건** — 짧은 본문, 경계 높이(`maxHeight` ±24px), 큰 이미지, 표와 코드 블록이 포함된 노트를 시험한다. 스크롤 왕복 후 확장 상태가 유지되고 키보드 탭 이동 시 잘린 링크가 자동으로 열린다. Live Preview로 전환하면 전체가 편집 가능하며 원문은 변하지 않는다.

### 7단계 · 답글과 스레드

**작업 파일** — `src/model/threads.ts`, `src/commands/create-reply.ts`, `src/ui/ReplyDialog.tsx`, `src/model/feed-rows.ts`, `src/view-options.ts`

- [ ] 뷰별 `enableThreads`를 기본 해제(`false`)로 둔다. 첫 버전은 원문 아래 답글 **한 단계**(`depth: 0 | 1`)만 지원한다. 답글에서 다시 답할 때도 최상위 원문에 연결될 것을 작성 화면에서 알린다.
- [ ] **답글 작성 모달 (`src/ui/ReplyDialog.tsx`)**: 연결할 원문, 저장 폴더(기본 원문 폴더), 파일명, 본문을 표시한다. 사용자가 **생성**을 선택한 뒤에만 보관함 안에 새 Markdown 파일을 만든다. 취소 시 파일을 만들지 않는다.
- [ ] **원자적 파일 생성 (`src/commands/create-reply.ts`)**:
  - 기본 파일명 규칙: `{원문 basename} - Reply YYYYMMDD-HHmmss.md` (`/` `\` `:` `*` `?` `"` `<` `>` `|` 등 파일시스템 불가 문자 치환, 길이 상한 적용). 동명 파일이 이미 있으면 ` 2`, ` 3` 접미사를 붙여 충돌을 회피한다.
  - 부모 링크 직렬화: `app.metadataCache.fileToLinktext(parentFile, replyPath, true)`로 링크텍스트를 만들고, `stringifyYaml({ live_feed_parent: \`[[${linktext}]]\` })`로 YAML 프론트매터를 직렬화한다. 경로의 특수 문자(`#`, `^`, 따옴표, 한글, 공백)가 YAML/위키링크를 깨지 않는지 단위 테스트한다.
  - `app.vault.create(normalizePath(replyPath), content)`로 **1회 원자 생성**한다. 기존 파일과 부모 본문은 절대 덮어쓰지 않는다.
- [ ] **부모 링크 해석 및 순수 스레드 알고리즘 (`src/model/threads.ts`)**:
  - `frontmatter.live_feed_parent`에서 문자열(배열이면 첫 문자열)을 읽고 `[[...]]` 래퍼·별칭(`|...`)을 벗긴 뒤 `parseLinktext()` → `app.metadataCache.getFirstLinkpathDest(path, file.path)`로 부모 `TFile`을 해석한다.
  - **불변식 보장 알고리즘 (그룹 내 파일 집합 `G` 한정)**:
    1. 각 파일 `f ∈ G`의 직접 부모 `parent(f)`가 `G`에 존재하고 `parent(f) !== f`일 때만 간선을 인정한다(다른 그룹·필터 제외·끊어진 링크·자기 참조는 `parent = null`).
    2. 각 파일 `f`에서 `visited` 세트로 부모 사슬을 따라가 최상위 조상을 찾는다.
       - **순환 검출**(자기 참조, 2노드 순환 `A↔B`, 꼬리 달린 순환 `A↔B←C`): 순환에 포함된 노드와 그 자손 중 비순환 최상위 루트에 닿지 못하는 노드는 모두 **독립 루트(`depth: 0`)** 로 취급한다.
       - **다단계 체인 평탄화**(`A ← B ← C`, `A`가 비순환 루트): `B`와 `C`를 모두 최상위 루트 `A` 아래 `depth: 1` 답글로 평탄화한다.
    3. 루트 순서는 기존 그룹 내 정렬 순서를 따르고, 각 루트 아래 답글 순서도 동일하게 Bases 정렬 순서를 따른다.
    - 결과적으로 모든 파일 `f ∈ G`는 의도한 접힘을 제외하고 **정확히 1회** 출력된다.
- [ ] **UX 및 갱신**:
  - 원문을 접을 때 하위 답글 중 편집 중인 항목이 있으면 2단계와 동일하게 조합 종료 → 저장 → 원문 접기 버튼 포커스 이동 후 하위 답글도 함께 숨긴다.
  - 그룹 헤더 건수는 원문+답글 전체 수를 센다.
  - 새 답글이 현재 필터에 맞지 않으면 목록에 강제로 끼워 넣지 않고, 생성된 노트를 열 수 있는 액션이 포함된 `Notice`를 표시한다.
  - `metadataCache` 변경으로 `live_feed_parent`가 수정되면 스레드 구조를 재계산한다. `enableThreads`를 끄면 모든 파일을 원래 Bases 순서로 표시한다.

**완료 조건** — 생성 취소, 동명 파일, 한글·특수문자 경로, 부모 이동·삭제, 끊어진 링크, 자기 참조, 2노드 순환, 꼬리 달린 순환, 다단계 체인(`A ← B ← C`), 다른 그룹, 필터 제외, 재시작을 시험한다. 생성 한 번에 파일 하나만 생긴다. 필터 결과의 각 파일이 의도한 접힘을 제외하고 정확히 한 번 표시된다. 원문과 기존 답글은 그대로 남는다.

## 4. 공통 검증과 배포 기준

### 단계별 자동 단위 테스트 (`npm test`)

Node 24 + `esbuild` + `node --test`로 순수 함수 모듈을 매 단계 검증한다.

| 단계 | 테스트 대상 모듈 | 핵심 검증 사례 |
|---|---|---|
| 0 | `src/view-options.ts`, `src/model/stable-file-id.ts` | 누락/비정상 옵션 폴백, `WeakMap` rename 동일성 유지 |
| 1 | `src/integrations/tasks-transform.ts`, `src/integrations/hotkeys.ts` | 동일 문자열 no-op, 한 줄 교체, 다중 줄 반복 작업, 삭제(단일/중간/마지막 줄), `[]` vs `undefined`, `Mod` 매핑, 충돌 감지 |
| 2 | `src/model/feed-rows.ts` (접기 부분) | `fileId` 기반 접힘 유지, 삭제 ID 정리 |
| 3 | `src/model/feed-rows.ts` (그룹 부분) | 그룹 미설정 vs 모두 빈 값, 동명 다른 타입 `Value` 키 충돌, 임시 빈 그룹 유지 |
| 4 | `src/render/recursion-guard.ts` | 중첩 동일 파일 탐지 및 해제 |
| 5 | `src/ui/NoteMeta.tsx` 헬퍼 | `getAllTags` 대소문자 비구분 중복 제거, 날짜 포맷 빈 값 |
| 6 | `src/ui/ExpandableBody.tsx` 헬퍼 | 히스테리시스 경계(`maxHeight` ±24px), 옵션 파서 |
| 7 | `src/model/threads.ts`, `src/commands/create-reply.ts` 헬퍼 | 자기 참조, 2노드·꼬리 달린 순환, 다단계 평탄화, 특수문자 파일명/YAML 직렬화, 중복 회피 |

### 단계마다 반복할 수동·통합 시험

| 범위 | 방법 | 통과 기준 |
|---|---|---|
| 빌드·단위 시험 | 격리한 작업 사본에서 최초 `npm ci` 후 `npm run build` 및 `npm test` | 타입 검사, 번들 생성 및 해당 단계 순수 함수 시험 통과 |
| 데이터 보존 | 합성 노트에서 입력·저장·다시 열기, 즉시 스크롤·접기·필터 변경·모드 전환, 외부 편집 수행 | 예상한 파일과 줄만 변경되고 마지막 한글 음절까지 보존 |
| 단축키 | Tasks 8.7.0과 Outliner 4.16.6 각각 켜기·끄기, 일반 탭·피드·두 창에서 같은 키 사용 | 포커스 대상 하나만 변경되고 키 충돌·중복 실행 없음 |
| 위치·탐색 | 상단 노트, 목록 중간 긴 노트, 마지막 노트에서 키보드(`PageUp`/`PageDown`/`Esc`)와 마우스로 이동 | 제목·포커스·스크롤 위치가 일치하고 빈 영역이나 겹친 행 없음 |
| 수명 관리 | 뷰 열기·닫기와 플러그인 비활성화·재활성화 10회 | 개발 계측의 살아있는 `NoteEmbed`·`ReadingNoteRenderer`·타이머·대기 작업·관찰자 카운터 === 0 |
| 호환성·모바일 | 독립 Base와 노트에 삽입된 Base, 밝은·어두운 테마, 좁은 창, 가능하면 iOS·Android 실기기 | 터치 스크롤, 모바일 가상 키보드(`visualViewport`), 단축키/호버 비동작 확인; 시험 버전·플랫폼과 미시험 환경 구분 기록 |

### 대량 노트 성능 측정 하네스

1. `scripts/generate-fixture-vault.mjs`로 합성 노트 100개, 1,000개, 5,000개 세트를 재현 가능하게 생성한다. 긴 문서, 이미지, 체크박스, 그룹·답글이 많은 자료도 별도로 포함한다.
2. 개발 빌드 계측(프로덕션 번들에서는 트리셰이킹/비활성)으로 다음 지표를 기록한다:
   - **첫 편집 가능 시간(TTI)**: 뷰 열기 시작부터 첫 `NoteEmbed`의 `EditorView`가 마운트될 때까지의 시간.
   - **프레임 간격 p95**: 100회 스크롤 이동 중 `requestAnimationFrame` 간격의 95백분위.
   - **활성 인스턴스 수**: 정지한 10개 지점의 `NoteEmbed`/`ReadingNoteRenderer` 수, 뷰 닫은 뒤 잔존 카운터(`=== 0`).
3. 동일한 기기·창 크기·테마·플러그인 조합에서 현재 0.3.0과 새 빌드를 번갈아 준비 실행 1회 후 5회 측정한다.
4. 기본 설정에서 TTI와 프레임 간격 p95의 반복 측정 중앙값이 기준판보다 15% 넘게 악화하면 원인을 조사하고 같은 조건에서 다시 측정한다. **15%는 제안한 회귀 판정 기준**이다. 기능을 켠 상태의 비용은 기본 설정과 별도로 기록한다.
5. 실제 편집기 수를 화면 안의 펼친 노트 수, 위아래 여유 행과 포커스 예외로 설명할 수 있어야 한다. 기존 1,000개 시험의 4~6개는 특정 창에서 관측된 값이다. 전체 결과 수가 늘었다는 이유로 편집기를 더 만들지 않는다.

### 배포 전 확인표

- [ ] 0단계 `version-bump.mjs` Node 전환, `bun.lock` 제거, `.github/workflows/release.yml` npm 통일, `package.json` `obsidian` 버전 고정 완료 확인.
- [ ] 1단계 후 Tasks 통합 시험, 4단계 후 접기·그룹화·모드 전환 결합 시험, 7단계 후 전체 회귀 시험 결과를 각각 남긴다.
- [ ] 데이터 손실, 다른 파일 변경, 이중 명령 실행, 편집기 누적(`> 0`)이 발견되면 그 단계의 변경을 분리하고 직전 통과 빌드로 재현 범위를 좁힌다. 노트 파일을 일괄 되돌리지 않는다.
- [ ] 이름과 ID를 다시 확인한다. 새 플러그인의 버전, 최소 지원 버전(`1.10.0` vs `1.10.2+`), 설치·전환·복귀 방법, 내부 API 의존성(4개 격리 어댑터)과 미검증 환경을 문서화한다.
- [ ] 배포물은 `main.js`, `manifest.json`, `styles.css`로 구성한다. 새 보관함에서 최종 설치를 검증하고 빌드 산출물(`main.js`, `node_modules/`, `dist-test/`)은 소스 관리에서 제외한다.

## 5. 참고 자료

- [공개 플러그인 10개 비교 및 이전 시험 기록](../dist/Obsidian-Bases-Feed-Comparison.ko.md)
- [Tasklines의 Tasks API 호출](https://github.com/casazium/tasklines/blob/1.14.0/src/writer.ts#L40-L47)
- [Feed View의 가상 목록과 편집기 생성 방식](https://github.com/decaf-dev/obsidian-feed-view/blob/0.5.0/README.md#L183-L191)
- [Stream for Bases의 그룹화와 뷰 옵션](https://github.com/hanswug/obsidian-bases-stream/blob/0.3.3/README.md#L138-L167)
