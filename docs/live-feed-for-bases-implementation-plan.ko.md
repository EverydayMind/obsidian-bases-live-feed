# Live Feed for Bases 구현 계획

작성·개정 2026-12-31 · 기준 코드 Feed Bases 0.3.0 수정판 · 기준 환경 Windows용 Obsidian 1.16.2, Tasks 8.7.0, Node 24.14.1

**목표**는 검색 결과가 많아도 화면 안의 노트를 바로 Live Preview로 편집하면서 Tasks 완료 처리, 접기, 그룹화, 읽기 전환, 메타데이터, 긴 글 축소, 답글을 차례로 지원하는 것이다. 체크박스는 앞으로 할 작업이다. 이름·기본값·성능 기준은 제안이며 등록이나 배포를 마쳤다는 뜻이 아니다.

> **구현 상태 (2027-01-01)** 0~7단계를 이 저장소에 구현했다. 결과와 계획에서 달라진 점은 [6장](#6-구현-결과)에 있다. 본문의 체크박스와 부록 코드는 계획 당시 그대로 두었으므로, 코드가 다르면 `src/`가 맞다.

이 개정판은 이전 계획의 가정을 소스, 타입 정의, Obsidian 1.16.2 실행 코드와 대조하고, 합성 보관함을 쓰는 격리된 Obsidian에서 시험한 결과를 반영했다. 근거는 다음과 같이 표시한다.

- **[실측]** 격리된 Obsidian 1.16.2에서 실행하거나 해당 명령을 실행해 확인
- **[코드]** 1.16.2 실행 코드나 설치된 라이브러리 소스에서 확인
- **[미확인]** 구현 단계에서 확인할 항목

## 0. 검토에서 바뀐 결정

| # | 이전 계획의 가정 | 확인 결과 | 바뀐 설계 |
|---|---|---|---|
| 1 | 컨테이너의 캡처 단계 `keydown`으로 Tasks 단축키를 가로챈다 | 이벤트가 도달하지 않는다. Obsidian이 `window` 캡처 단계에서 먼저 처리하고 전파를 막는다. Tasks 명령이 아무 일도 하지 않아도 마찬가지다 **[실측]** | 같은 `window`에 캡처 리스너를 등록하고, Obsidian이 처리한 뒤 이어서 실행한다(1단계) |
| 2 | `EditorView.findFromDOM(activeElement)`과 `WeakMap`으로 편집기를 찾는다 | `findFromDOM`은 안쪽 `.cm-content`부터 찾으므로 중첩 편집기를 잘못 고를 수 있다 **[코드]**. 피드 편집기에 포커스가 가면 `workspace.activeEditor`가 그 임베드가 된다 **[실측]** | 공개 API인 `editorCheckCallback`과 `Editor.transaction()`을 쓴다 |
| 3 | 마지막 줄을 삭제할 때 앞 줄바꿈도 지운다 | Tasks는 마지막 줄의 내용만 비운다. 이전 표대로면 일반 탭과 결과가 달라진다 **[코드]** | Tasks 규칙을 그대로 따른다. 11개 사례에서 문서와 커서가 일치했다 **[실측]** |
| 4 | `registerBasesView()`가 `false`이면 ID 충돌이다 | `false`는 Bases 코어 플러그인이 꺼졌다는 뜻이다. ID가 겹치면 `true`를 반환하고, 나중에 등록한 쪽을 끄면 **먼저 등록한 플러그인의 뷰까지 사라진다** **[실측]** | 등록 전에 같은 ID가 있는지 확인하고, 있으면 등록하지 않는다(0단계) |
| 5 | `config.get("groupBy")`로 그룹 설정 여부를 안다 | 그룹을 설정해도 항상 `undefined`다 **[실측]** | `group.key === undefined`이면 미설정, `NullValue`이면 빈 값 그룹이다(3단계) |
| 6 | 상태를 뷰 인스턴스에 두면 뷰별로 분리된다 | 같은 Base에서 같은 종류의 뷰 A와 B를 오가면 인스턴스를 재사용한다 **[실측]** | 상태를 `config.name`별로 보관하고 React `key`로도 쓴다 |
| 7 | 재정렬을 `requestAnimationFrame` 한 번 미루면 클릭이 보존된다 | 마우스를 누르고 떼는 사이(시험 90ms)에 재정렬되어 클릭이 사라진다 **[실측]** | 포인터를 뗄 때까지 재정렬을 미룬다 |
| 8 | 읽기 모드에 별도 `MarkdownRenderer` 래퍼, 링크 위임, 수정 감시, 세대 번호, 재귀 방지 모듈이 필요하다 | 현재 쓰는 임베드의 `showPreview(true)`가 입력 저장, 외부 수정 반영, 체크박스 저장을 처리한다 **[실측]** | 임베드를 그대로 두고 모드만 바꾼다. 모듈 두 개를 없앤다(4단계) |
| 9 | 메타데이터에 이벤트 구독과 `useSyncExternalStore`가 필요하다 | 본문만 바뀌어도 `onDataUpdated()`가 호출된다 **[실측]** | 렌더할 때 `TFile.stat`과 캐시를 읽는다(5단계) |
| 10 | `config.set()` 뒤에 로컬 리렌더가 필요하다 | 약 60ms 뒤와 파일 저장 뒤(약 2초)에 `onDataUpdated()`가 호출된다 **[실측]** | 별도 트리거를 두지 않는다 |
| 11 | `shouldHide(config)`를 조건부 옵션에 쓸 수 있다 | 타입이 1.11.4의 `(config) => boolean`에서 1.16.0의 `() => boolean`으로 바뀌었다 **[코드]** | `shouldHide`를 쓰지 않는다 |
| 12 | `[[...]]`와 별칭을 직접 파싱해 부모를 찾는다 | `frontmatterLinks`가 별칭을 분리한 링크를 준다 **[실측]** | 공개 캐시를 쓴다(7단계) |

이전 계획에 없던 결함도 두 가지 찾았다.

- **저장 직후 다시 열면 이전 내용이 잠깐 보인다.** 저장이 끝나기 전에 같은 노트의 편집기를 새로 만들면 디스크의 옛 내용을 읽는다. 접었다 바로 펼치거나 빠르게 스크롤할 때 생길 수 있다 **[실측]**. 2단계에서 고친다.
- **읽기 모드에서 본문을 누르면 편집기가 열린다.** [note-embed.ts](../src/note-embed.ts#L109-L120)의 클릭 처리 때문이다 **[실측]**. 4단계에서 모드를 확인하게 한다.

## 1. 이름과 기존 플러그인 공존 방안

| 항목 | 제안 | 적용 위치 |
|---|---|---|
| 플러그인 이름 | **Live Feed for Bases** | 플러그인 목록, README, 설정 |
| 플러그인 ID | `bases-live-feed` | manifest, npm 패키지 이름, 설치 폴더 |
| Bases 메뉴 표시명 | **Live Feed** | 기존 **Feed**와 구분 |
| Bases 뷰 ID | `bases-live-feed-view` | 뷰 등록, `BasesView.type`, CSS의 `data-view-type` |
| 스타일 범위 | `.bases-live-feed-*`, `--bases-live-feed-*` | 모든 요소, CSS 변수, DOM 선택자 |
| 첫 명령 ID | `toggle-task-done` | 전체 ID는 `bases-live-feed:toggle-task-done` |

플러그인 ID는 설치 폴더와 업데이트 경로를, 뷰 ID는 `.base` 문서가 열 뷰를 결정한다. 배포 후에는 둘 다 바꾸지 않는다.

### 중복 확인 기록

2026-12-31에 확인한 [공식 플러그인 목록 12,542개](https://github.com/obsidianmd/obsidian-releases/blob/c575b071574ab5e1e22ceca3a79bd60416a2b3a0/community-plugins.json), [테마 목록 1,237개](https://github.com/obsidianmd/obsidian-releases/blob/c575b071574ab5e1e22ceca3a79bd60416a2b3a0/community-css-themes.json), [삭제된 플러그인 목록](https://github.com/obsidianmd/obsidian-releases/blob/c575b071574ab5e1e22ceca3a79bd60416a2b3a0/community-plugins-removed.json)에서 대소문자·공백·하이픈 차이를 제거해 이름과 ID를 대조했고 일치 항목은 없었다. GitHub의 [공개 저장소](https://github.com/search?q=%22bases-live-feed%22+in%3Aname%2Cdescription%2Creadme&type=repositories)와 [등록 요청](https://github.com/obsidianmd/obsidian-releases/pulls?q=is%3Apr+%22bases-live-feed%22)에서도 찾지 못했다. (이전 판의 기록이며 이번 개정에서 다시 조회하지 않았다.)

[공식 명명 규칙](https://docs.obsidian.md/Reference/Manifest)에 맞춘 후보이고 이름이 예약되지는 않는다. 첫 배포 직전에 다시 검색한다. 예비안은 **Leafstream for Bases**와 `leafstream-bases`다.

### 0단계 · 새 프로젝트와 도구 정비

**기준점**

- [x] 이 폴더에 Git 저장소를 만들고 원본 상태를 첫 커밋과 `baseline-0.3.0` 태그로 남겼다.
- [ ] 새 플러그인은 이 저장소를 새 폴더에 `git clone`해서 시작한다. 이력이 이어지고 원본 폴더는 그대로 남는다.
- [ ] 원격에 올릴 때 `baseline-0.3.0` 태그는 푸시하지 않는다. 현재 `release.yml`은 모든 태그에서 릴리스 초안을 만든다.
- [ ] 원본 `feed-bases` 설치 폴더와 [원저작자의 MIT 고지](../LICENSE)를 유지한다.

**이름 치환**

| 파일 | 바꿀 항목 |
|---|---|
| [feed-view.tsx](../src/feed-view.tsx) | `FeedViewType`, `bases-feed-container`, `bases-feed-empty`, `bases-feed-entry-content`, 비활성화 안내 문구 |
| [FeedReactView.tsx](../src/FeedReactView.tsx) | `bases-feed-*` 클래스 전부, `--bases-feed-estimate` |
| [FeedNote.tsx](../src/FeedNote.tsx), [note-embed.ts](../src/note-embed.ts) | `bases-feed-*` 클래스, Esc 처리의 `.bases-feed-container` 선택자, `Feed Bases` 로그 문구 |
| [styles.css](../styles.css) | `data-view-type="feed"`, `.bases-feed-*`, `--bases-feed-estimate` |
| [main.ts](../src/main.ts) | `name: "Feed"` |
| `manifest.json`, `package.json`, `package-lock.json`, `versions.json`, `README.md` | 이름, ID, 버전, 설치 경로, BRAT 안내 |
| `AGENTS.md` | 이름과 구조 설명. 현재 문서는 없어진 `LazyMarkdownHost`와 20개 단위 로딩을 설명한다 |

- [ ] 다음 검색 결과가 원본 출처 표기만 남는지 확인한다. 기존 `feed`를 별칭으로 등록하지 않는다.

  ```bash
  rg -n 'bases-feed-|feed-bases|Feed Bases|"feed"' src styles.css manifest.json package.json README.md AGENTS.md
  ```

**뷰 등록**

- [ ] 등록 전에 비공개 `app.internalPlugins.getEnabledPluginById("bases")?.getRegistration?.(viewId)`를 확인한다. 값이 있으면 등록하지 않고 `Notice`를 한 번 표시한다. 등록한 뒤에는 되돌릴 수 없다(표 #4).
- [ ] `registerBasesView()`가 `false`이면 "Bases 코어 플러그인을 켠 뒤 이 플러그인을 다시 켜세요"라는 취지로 한 번 안내한다.

**도구**

- [ ] [version-bump.mjs](../version-bump.mjs)의 `Bun.file`·`Bun.write`를 `node:fs`로 바꾼다. 현재는 `ReferenceError: Bun is not defined`로 실패한다 **[실측]**.
- [ ] `obsidian`을 `1.16.0`으로 고정한다. 현재 `latest`로 적혀 있지만 잠금 파일은 1.11.4다. 기존 소스는 두 버전에서 모두 타입 검사를 통과한다 **[실측]**.
- [ ] `package.json`에 `"test": "node scripts/test.mjs"`와 `"lint": "eslint src tests --ext .ts,.tsx"`를 추가한다. 테스트 실행기는 [부록 A-5](#a-5-테스트-실행기-scriptstestmjs)를 쓴다.
- [ ] `tsconfig.json`의 `include`를 `["src/**/*.ts", "src/**/*.tsx", "tests/**/*.ts"]`로 바꾼다.
- [ ] `bun.lock`을 지우고 [release.yml](../.github/workflows/release.yml)의 빌드 단계를 다음으로 바꾼다.

  ```yaml
  - uses: actions/checkout@v4
  - uses: actions/setup-node@v4
    with: { node-version: 24, cache: npm }
  - run: npm ci
  - run: npm test
  - run: npm run build
  - name: Check that the tag matches the manifest
    run: test "$GITHUB_REF_NAME" = "$(node -p "require('./manifest.json').version")"
  ```

- [ ] `minAppVersion`은 실제로 시험한 가장 낮은 버전으로 정한다. 비공개 API에 의존하므로 타입의 `@since`만으로 정하지 않는다. 첫 배포의 기본값은 `1.16.0`이고, README에 시험 기록이 있는 1.14.4에서 전체 회귀 시험을 통과하면 낮춘다.

**완료 조건** — `npm ci`, `npm run lint`, `npm test`, `npm run build`가 통과한다. 같은 보관함에서 **Feed**와 **Live Feed**가 함께 열리고, 한쪽을 꺼도 다른 쪽이 남는다. 기존 Base의 **Feed** 뷰를 복제해 복제본만 **Live Feed**로 바꾸고 필터·정렬·표시 속성·`showProperties`가 유지되는지 기록한다. 보관함 전체의 `.base`나 코드 블록은 자동으로 바꾸지 않는다.

## 2. 구현 순서와 공통 계약

| 단계 | 기능 | 선행 단계 | 최초 동작 |
|---|---|---|---|
| 1 | Tasks 완료 전환 | 0 | Tasks가 켜져 있을 때만 사용 가능 |
| 2 | 노트별 접기 | 0 | 모두 펼침 |
| 3 | Bases 그룹화 | 2 | Base의 그룹 설정을 따름 |
| 4 | 읽기·편집 전환 | 0 | Live Preview |
| 5 | 생성일·수정일·태그 | 0 | 모두 숨김 |
| 6 | 긴 글 높이 제한 | 4 | 제한 없음 |
| 7 | 답글·스레드 | 2, 3 | 사용자가 켤 때 활성화 |

**배포 단위**는 0~4단계를 첫 공개판, 5~6단계를 두 번째, 7단계를 세 번째로 나누기를 권한다. 7단계만 노트 파일을 새로 만들므로 앞 단계가 안정된 뒤 내보낸다. 각 단계는 4장의 공통 검증을 통과한 빌드로 끝낸다.

### 모듈 구조

| 파일 | 책임 | 단계 |
|---|---|---|
| `src/main.ts` | 생명주기, 뷰·명령·설정 탭 등록 | 0 |
| `src/view-options.ts` | 뷰 옵션 선언과 값 정규화 | 0 |
| `src/feed-view.tsx` | `BasesView` 구현, 뷰 이름별 상태, React 루트, 키보드 탐색 | 0, 2, 3 |
| `src/FeedReactView.tsx` | 가상 목록, 포커스 고정, 상단 표시줄 | 2~4 |
| `src/FeedNote.tsx` | 편집기 생성 대기열, 모드 전달 | 4 |
| `src/note-embed.ts` | 비공개 임베드 접근, 저장, 모드 전환, 재귀 방지 | 1, 2, 4 |
| `src/settings.ts` | `reuseTasksHotkey` 저장과 설정 탭 | 1 |
| `src/commands/toggle-task.ts` | Tasks 완료 명령과 단축키 연결 | 1 |
| `src/integrations/tasks-transform.ts` | 줄 편집과 커서 계산(순수 함수) | 1 |
| `src/integrations/hotkeys.ts` | 비공개 단축키 목록 조회 | 1 |
| `src/model/stable-file-id.ts` | `WeakMap<TFile, string>` 식별자 | 2 |
| `src/model/feed-rows.ts` | 행 생성, 포커스 고정(순수 함수) | 2, 3, 7 |
| `src/model/tags.ts` | 태그 중복 제거(순수 함수) | 5 |
| `src/model/overflow.ts` | 높이 제한 판정(순수 함수) | 6 |
| `src/model/threads.ts`, `src/model/reply.ts` | 스레드 평탄화, 답글 파일명·본문(순수 함수) | 7 |
| `src/ui/NoteHeader.tsx`, `GroupHeader.tsx`, `NoteMeta.tsx`, `ExpandableBody.tsx` | 화면 요소 | 2, 3, 5, 6 |
| `src/ui/reply-modal.ts` | Obsidian `Modal` 기반 답글 작성창 | 7 |

`src/model/`에는 `obsidian`을 값으로 가져오는 코드를 두지 않는다(`import type`은 가능). 테스트할 계산은 `.tsx`가 아니라 이 폴더에 둔다.

`FeedView`에 `isGroupCollapsed`, `toggleGroupCollapsed`, `createGroupHeadingEl`, `onGroupCollapsedChange`, `createTransaction`, `updateProperty`, `createRenderer`, `getEphemeralState`, `onResize`라는 멤버를 만들지 않는다. 1.16.2의 `BasesView`에 이미 있는 비공개 메서드여서 의도치 않게 덮어쓴다 **[실측]**.

### 공통 불변식

1. **편집기 수** — 화면에 보이는 행, 위아래 한 행씩(`overscan: 1`), 입력 중인 행만 유지한다. 한 프레임에 편집기 생성을 최대 한 건 시작한다. 결과 수에 따라 모드를 바꾸지 않는다.

2. **파일 식별자** — `getItemKey`를 경로 대신 `getStableFileId(file)`로 바꾼다. 이름을 바꿔도 Obsidian은 같은 `TFile`을 유지한다 **[실측]**. 삭제 후 다시 만든 파일은 새 파일로 본다.

3. **상태의 범위** — 접은 노트, 접은 그룹, 펼친 본문을 `Map<뷰 이름, ViewState>`로 `FeedView`에 둔다. `<FeedReactView key={config.name} …>`로 렌더해 뷰를 바꾸면 포커스 고정과 높이 캐시를 초기화하고 맨 위로 이동한다. 상태는 메모리에만 두며 탭을 닫거나 뷰 이름을 바꾸면 사라진다.

4. **행 모델** — [부록 A-3](#a-3-행-모델과-포커스-고정-srcmodelfeed-rowsts)의 `FeedRow`를 쓴다. 예상 높이는 그룹 40px, 접힌 노트 48px, 펼친 노트 280px이다.

5. **포커스 고정** — 입력 중인 노트는 `{ file, groupId, groupLabel, groupIndex, index }`로 원래 그룹과 위치에 둔다(부록 A-3의 `applyPin`). 가상 목록에서는 인덱스가 아니라 행 키로 찾는다. 필터에서 빠지거나 삭제된 노트는 바로 제거하고 고정을 푼다.

6. **고정 해제 시점** — `blur`가 일어나도 포인터가 눌려 있으면 고정을 유지한다. `pointerup`이나 `pointercancel` 뒤 `setTimeout(0)`에 해제하면 `click`이 먼저 처리된다 **[실측]**. 제목 링크, 버튼, 다른 카드의 본문 클릭에 모두 적용한다. 창 전체가 포커스를 잃은 경우(`doc.activeElement`가 여전히 편집기 안)에는 고정을 풀지 않는다 **[미확인]**.

7. **스크롤 보정** — 입력 중에는 지금처럼 화면 위로 완전히 벗어난 행의 높이 변화만 보정한다. 접기·펼치기는 조작한 행의 상단이 화면 위로 벗어나 있을 때 그 행의 시작 위치로 이동한다. 모드 전환은 이전 모드의 높이 캐시가 모두 틀려지므로 `list.measure()`로 비우고, 기준 행 시작점과의 거리를 복원한다.

8. **설정 저장** — `config.set()`은 `.base` 파일이나 Base 코드 블록에 기록된다 **[실측]**. 같은 Base를 연 다른 탭에도 적용되고 동기화 대상이 된다. 접힘처럼 자주 바뀌는 상태에는 쓰지 않는다.

### 뷰 옵션

| 키 | 종류 | 기본값 | 단계 |
|---|---|---|---|
| `showProperties` | toggle | `false` | 기존 |
| `displayMode` | dropdown `live`, `reading` | `live` | 4 |
| `showCreated`, `showModified`, `showTags` | toggle | `false` | 5 |
| `readingMaxHeight` | dropdown `0`, `320`, `480`, `720` | `0` | 6 |
| `enableThreads` | toggle | `false` | 7 |

모든 값은 `view-options.ts`에서 정규화하고 알 수 없는 값은 기본값으로 바꾼다. 해당 단계가 끝나기 전에는 옵션을 노출하지 않는다.

### 비공개 API

| API | 격리 위치 | 사용할 수 없을 때 |
|---|---|---|
| `app.embedRegistry`, 임베드의 `loadFile`, `showEditor`, `showPreview`, `getMode`, `requestSave`, `savePromise`, `editMode.cm` | `note-embed.ts` | 기존 읽기 미리보기와 원문 열기 안내 |
| `app.plugins.plugins["obsidian-tasks-plugin"].apiV1` | `toggle-task.ts` | 명령을 사용할 수 없음으로 표시 |
| `app.commands.commands` | `toggle-task.ts`, `hotkeys.ts` | 단축키 재사용만 중단 |
| `app.hotkeyManager`의 `bake`, `bakedHotkeys`, `bakedIds`, `Keymap.isMatch` | `hotkeys.ts` | 단축키 재사용만 중단. **설정 → 단축키**에서 전용 명령에 키 지정 |
| `app.internalPlugins` | `main.ts` | 중복 확인을 생략하고 등록 |

## 3. 단계별 작업과 완료 조건

### 1단계 · Tasks 완료 전환

**파일** — `toggle-task.ts`, `tasks-transform.ts`, `hotkeys.ts`, `note-embed.ts`, `settings.ts`, `main.ts`

[Tasks의 원래 명령](https://github.com/obsidian-tasks-group/obsidian-tasks/blob/8.7.0/src/Commands/CreateEditorCallback.ts#L104-L139)은 `MarkdownView`가 아니면 아무것도 하지 않으므로 피드에서는 [Tasks API](https://github.com/obsidian-tasks-group/obsidian-tasks/blob/8.7.0/src/Api/TasksApiV1.ts#L26-L34)로 줄을 변환한다. 이번 단계의 핵심 코드는 [부록 A-1](#a-1-tasks-줄-편집-srcintegrationstasks-transformts), [A-2](#a-2-명령과-단축키-연결-srccommandstoggle-taskts-srcintegrationshotkeysts)에 있으며 격리 환경에서 동작을 확인했다.

- [ ] `note-embed.ts`에서 만든 임베드를 `WeakSet`에 등록하고 `isFeedEmbed(ctx)`를 제공한다. 노트 안의 다른 임베드는 등록되지 않으므로 대상에서 빠진다.
- [ ] `editorCheckCallback`으로 `toggle-task-done`을 등록한다. `checking`일 때는 문서를 바꾸지 않는다. 명령 팔레트로 포커스가 옮겨가도 `activeEditor`가 유지되어 실행할 수 있다 **[실측]**.
- [ ] 한 번의 `editor.transaction(…, "input.toggle-task")`로 반영한다. 출처를 비우면 0.5초 안에 입력한 글자와 실행 취소가 합쳐질 수 있다 **[코드]**. 저장은 임베드가 처리하므로 `dirty` 조작이나 별도 저장 호출을 추가하지 않는다 **[실측]**.
- [ ] 줄 편집은 Tasks 규칙을 따른다.

  | 결과 | 변경 | 커서 |
  |---|---|---|
  | 같은 줄 | 없음(실행 취소 기록도 없음) | 유지 |
  | 한 줄 | 줄 내용 교체 | 원래 열, 줄 길이를 넘으면 줄 끝 |
  | 여러 줄(반복 작업) | 줄 내용 교체 | 마지막 줄의 원래 열 |
  | 일반 줄이 체크박스로 바뀜 | 줄 내용 교체 | 줄 끝 |
  | 빈 문자열, 뒤에 줄이 있음 | 줄과 뒤 줄바꿈 삭제 | 같은 줄 번호의 처음 |
  | 빈 문자열, 마지막 줄 | 내용만 비움 | 줄 처음 |

- [ ] 기존 Tasks 단축키 재사용은 `window` 캡처 리스너로 구현한다. 다음을 모두 만족할 때만 실행한다.
  1. `event.defaultPrevented`가 `true`다(Obsidian이 이 키로 명령을 실행했다).
  2. 한글 조합 중이나 키 반복이 아니다.
  3. Obsidian의 단축키 목록에서 이 키에 처음 일치하는 명령이 Tasks의 `toggle-done`이다. 사용자 지정, 해제(`[]`), 다른 명령과의 충돌이 모두 이 규칙으로 판정된다.
  4. Tasks 원래 명령의 `checkCallback(true)`가 거짓이다. 일반 탭에서, 그리고 Tasks가 나중에 임베드를 지원하게 됐을 때 이중 실행을 막는다.
  5. 피드 편집기에 포커스가 있다.
- [ ] 전역 설정 `reuseTasksHotkey`(기본 `true`)로 끌 수 있게 한다. 같은 키를 Tasks 명령과 전용 명령에 함께 지정하면 Obsidian이 먼저 찾은 하나만 실행한다는 점을 설정 설명에 적는다.

`Scope`를 쌓는 방식은 채택하지 않는다. Tasks 자동완성 창이 열리면 그 창의 `Scope`가 위에 쌓여 피드 처리기가 호출되지 않았다 **[실측]**. 다른 플러그인의 명령이나 콜백도 교체하지 않는다.

**이미 확인한 것** — `Ctrl+L`, 한글 자판의 `Ctrl+ㅣ`, 자동완성 창이 열린 상태, 키 반복 무시, 한 번에 실행 취소, Tasks 끄고 켜기, 일반 탭에서 한 번만 전환 **[실측]**.

**완료 조건** — 위 항목을 새 저장소의 빌드에서 다시 확인한다. 추가로 분리된 창, 두 피드를 나란히 연 상태, 노트에 삽입한 Base, 사용자 지정 상태, Tasks 8.8.1, Outliner 들여쓰기, 실제 Windows 한글 입력기를 시험한다 **[미확인]**. 다른 노트는 바뀌지 않아야 한다.

### 2단계 · 개별 노트 접기

**파일** — `stable-file-id.ts`, `feed-rows.ts`, `feed-view.tsx`, `FeedReactView.tsx`, `NoteHeader.tsx`, `note-embed.ts`

- [ ] 공통 불변식 2~7을 적용한다. 이후 단계가 모두 이 구조를 쓴다.
- [ ] 제목 링크 옆에 접기 `<button>`을 둔다. `aria-expanded`와 `Collapse note: 제목` 형식의 `aria-label`을 제공한다. 제목의 클릭, Ctrl/Cmd 클릭, 우클릭 메뉴, 호버 미리보기는 그대로 유지한다.
- [ ] 접힌 노트는 `FeedNote`를 렌더하지 않는다. 언마운트되면 대기 중인 생성 작업이 취소되고 임베드가 남은 입력을 저장한다.
- [ ] 버튼을 누르면 포커스가 옮겨가면서 한글 조합이 확정된다. 조합 중인 글자가 문서에 남고 디스크에 저장되는 것을 입력기 모의 입력으로 확인했다 **[실측]**. 별도의 `compositionend` 대기는 넣지 않는다. 실제 입력기에서 글자가 빠지면 다시 검토한다.
- [ ] **저장 경합 수정** — 임베드를 언로드할 때 진행 중인 저장을 `WeakMap<TFile, Promise>`에 남기고, 같은 파일을 다시 열 때 그 저장을 기다린다([부록 A-4](#a-4-임베드의-모드-전환과-저장-경합-수정)). 수정 후 5회 반복에서 옛 내용이 나타나지 않았다 **[실측]**.
- [ ] 결과에서 사라진 파일의 ID는 `onDataUpdated()`에서 정리한다. 전체 접기는 이번 범위에 넣지 않는다.

**완료 조건** — 입력 직후 접고 즉시 펼쳐도 마지막 글자가 보인다. 접힌 카드에는 편집기와 대기 작업이 없다. 스크롤 왕복과 이름 변경 후에도 접힘이 유지된다. 두 탭과 같은 Base의 두 뷰에서 접힘이 섞이지 않는다. 수정일 정렬에서 입력 직후 버튼, 제목, 다른 카드를 눌러도 클릭이 사라지지 않는다.

### 3단계 · Bases 그룹화

**파일** — `feed-view.tsx`, `feed-rows.ts`, `GroupHeader.tsx`, `FeedReactView.tsx`

- [ ] `data.data` 대신 `data.groupedData`를 읽고 Markdown 파일만 남긴다. 남은 노트가 없는 그룹은 제외한다.
- [ ] 그룹을 다음과 같이 변환한다.

  | `group.key` | 의미 | 그룹 ID | 제목 |
  |---|---|---|---|
  | `undefined` | 그룹 미설정 | 빈 문자열 | 그룹 행을 만들지 않음(`label: null`) |
  | `NullValue` | 값이 없는 노트 | `none` | `No value` |
  | 그 밖 | 값이 있는 그룹 | `` `${Value.type}:${key.toString()}` `` | `key.toString()` |

  같은 ID가 다시 나오면 `#2`부터 붙인다. 생성자 이름은 압축되어 있으므로(`ne` 등) ID에 쓰지 않는다 **[실측]**.
- [ ] 정렬은 Bases를 따른다. 그룹과 정렬이 모두 없을 때만 지금의 제목 자연 정렬을 적용한다. 사용자가 정한 그룹 순서와 결과 개수 제한은 `groupedData`에 이미 반영되어 있다 **[코드]**.
- [ ] 그룹 행에 이름, 노트 수, `aria-expanded` 버튼을 표시한다. 접힌 그룹의 노트 행은 목록에서 빼되 개별 접힘 상태는 유지한다.
- [ ] 편집 중 그룹 값이 바뀌면 포커스가 떠날 때까지 원래 그룹에 둔다. 원래 그룹이 없어졌으면 `applyPin`이 임시로 되살린다.
- [ ] 상단 표시줄은 화면 맨 위의 첫 노트 제목을 보여 준다. `PageUp`과 `PageDown`은 그룹 행을 건너뛰고 처음과 끝에서 멈춘다.
- [ ] 링크나 날짜 그룹 제목이 텍스트로 부족하면 `Value.renderTo(el, app.renderContext)`를 별도 DOM 요소에 적용한다. 첫 구현에는 넣지 않는다.

**완료 조건** — 문자열, 숫자, 날짜, 링크, 목록, 수식, 일부 빈 값, 모두 빈 값에서 그룹 순서와 노트 수가 Bases 표 보기와 같다(Markdown이 아닌 파일 제외). 그룹 전환과 편집 중 이동에서 노트가 중복되거나 빠지지 않는다. 편집기 수가 그룹 수에 비례해 늘지 않는다.

### 4단계 · 읽기 모드와 Live Preview 전환

**파일** — `note-embed.ts`, `FeedNote.tsx`, `FeedReactView.tsx`, `view-options.ts`

노트마다 만든 임베드를 유지하고 `showPreview(true)`와 `showEditor()`로 모드를 바꾼다. 구현은 [부록 A-4](#a-4-임베드의-모드-전환과-저장-경합-수정)에 있다.

- [ ] `NoteEmbed.setMode()`를 추가한다. 읽기 전환은 바로 실행하고, 편집기 생성은 기존 대기열로 나눈다. 로딩 중에 모드가 바뀌면 로딩이 끝날 때 최신 모드를 적용한다.
- [ ] `setMode()`에서 편집기 생성이 실패하면 그 카드만 읽기로 되돌리고 로그를 남긴다. 부록 코드에는 이 처리가 아직 없다.
- [ ] 읽기 모드에서 카드를 새로 만들 때는 편집기를 만들지 않는다.
- [ ] 본문 클릭으로 편집기를 여는 기존 처리는 `live`일 때만 동작하게 한다.
- [ ] 읽기 모드의 체크박스는 막지 않는다. Obsidian 읽기 보기와 같이 저장되며 Tasks가 켜져 있으면 완료일도 기록된다 **[실측]**. 내부 링크, 호버, 속성 표시, 재귀 방지도 기존 임베드 처리를 그대로 쓴다.
- [ ] 임베드 API를 쓸 수 없으면 기존 `showFallback()`을 쓴다. 읽기 모드에서는 "Inline editing unavailable" 안내를 표시하지 않는다.
- [ ] 상단 표시줄 오른쪽에 `aria-pressed`를 갖춘 전환 버튼을 둔다. 버튼과 Bases 설정 메뉴가 `displayMode`를 함께 쓴다. 제목은 남은 너비에서 말줄임하고 표시줄 높이는 바꾸지 않는다.

**이미 확인한 것** — 20회 연속 전환에서 입력이 중복되거나 사라지지 않았고 읽기 모드의 편집기는 0개였다. 읽기 모드로 빠르게 스크롤해도 편집기가 생기지 않았다. 500문단 노트의 전체 높이가 약 0.4초 안에 확정됐다. 노트에 삽입한 Base와 코드 블록 Base에서 설정을 저장해도 뷰가 다시 만들어지지 않았다 **[실측]**.

**주의할 점** — 입력 직후 읽기로 바꾼 20회 중 19회는 새 글자가 화면에 보였다. 시간을 잰 14회에서는 전환 후 30ms 안에 나타났다. 첫 시험 1회는 350ms 시점에 화면에서 찾지 못했다. 디스크에는 저장되어 있었고 같은 조건으로 재현하지 못했다. 아래 조건에서 다시 확인한다.

**완료 조건** — 저장 대기 중에 모드를 바꾸는 시험을 50회 반복해 화면과 디스크가 모두 일치한다. 이미지, 수식, 표, 중첩 Base, 외부 수정, 화면 위치, 접힘, 그룹 상태를 확인한다.

### 5단계 · 생성일·수정일·태그

**파일** — `NoteMeta.tsx`, `tags.ts`, `view-options.ts`, `styles.css`

- [ ] 켜진 항목만 제목 아래 한 줄로 표시하고 모두 꺼지면 요소를 만들지 않는다. 접힌 노트에도 표시한다.
- [ ] 렌더할 때 `file.stat`과 `metadataCache.getFileCache(file)`을 읽는다. 저장, 속성 변경, 이름 변경 때 `onDataUpdated()`가 화면의 행을 다시 렌더하므로 별도 구독을 만들지 않는다. 편집기는 파일과 대기열이 같으면 다시 만들어지지 않는다.
- [ ] 날짜는 `Intl.DateTimeFormat`으로 표시하고 전체 일시를 `title`로 제공한다. 생성일은 파일 시스템 값이므로 복사나 동기화 후 실제 작성일과 다를 수 있음을 README에 적는다.
- [ ] 태그는 `getAllTags(cache)`를 대소문자 구분 없이 중복 제거하고 첫 표기를 유지한다. 줄바꿈되는 읽기 전용 칩으로 표시한다. 캐시가 없으면 비워 둔다.

**완료 조건** — YAML과 본문의 중복 태그, 중첩·한글 태그, 태그 없음, 외부 수정, 이름 변경, 좁은 화면을 확인한다. 수정일 정렬에서 입력하는 동안 편집기가 교체되지 않는다. 메타데이터 때문에 파일을 추가로 읽지 않는다.

### 6단계 · 긴 노트 높이 제한

**파일** — `ExpandableBody.tsx`, `overflow.ts`, `view-options.ts`, `styles.css`

- [ ] 읽기 모드에만 적용한다. Live Preview에서는 커서와 조합 중인 글자가 가려지지 않도록 전체를 보여 준다.
- [ ] 바깥 요소에 `max-height`와 `overflow: clip`을, 안쪽 요소에 `ResizeObserver`를 둔다. 버튼은 바깥 요소 밖에 둔다. `clip`은 숨은 링크에 포커스가 가도 안쪽이 스크롤되지 않는다 **[실측]**.
- [ ] 판정에 두 기준을 쓴다. 높이가 `max + 24`를 넘으면 제한을 켜고 `max` 이하로 내려가면 끈다. 그 사이에서는 이전 상태를 유지한다. 이전 계획의 기준 하나로는 경계에서 깜빡임을 막을 수 없다.
- [ ] 잘린 영역에 포커스가 들어오면 펼친다. **Show less**로 접을 때는 공통 불변식 7을 적용한다.
- [ ] 펼친 본문 상태를 노트 접기와 따로 저장한다. 언마운트할 때 관찰을 끊는다.

높이를 제한해도 본문 전체를 렌더한다. 이 기능은 화면 정리용이며 성능 개선용이 아니다.

**완료 조건** — 짧은 글, 경계 ±24px, 늦게 로드되는 이미지, 표, 코드 블록을 시험한다. 스크롤 왕복 후 상태가 유지되고, Tab으로 숨은 링크에 가면 펼쳐진다.

### 7단계 · 답글과 스레드

**파일** — `threads.ts`, `reply.ts`, `reply-modal.ts`, `feed-rows.ts`, `NoteHeader.tsx`

- [ ] 답글은 `live_feed_parent: "[[부모]]"` 속성을 가진 일반 노트다. 원문 아래 한 단계만 표시한다. 답글에 답하면 최상위 원문에 연결되며 작성창에서 이를 알린다.
- [ ] 부모는 `getFileCache(file)?.frontmatterLinks`에서 `key`가 `live_feed_parent`이거나 `live_feed_parent.0`인 항목으로 찾고, `parseLinktext()`와 `getFirstLinkpathDest()`로 해석한다. 목록이면 첫 항목만 쓴다. 링크가 아닌 일반 문자열은 부모로 보지 않는다.
- [ ] 같은 그룹 안의 노트만 대상으로 [부록 A-6](#a-6-스레드-평탄화-srcmodelthreadsts)의 `flattenThreads`를 적용한다.

  | 경우 | 결과 |
  |---|---|
  | 다단계 연결 `A ← B ← C` | B와 C를 모두 A의 답글로 표시 |
  | 부모가 다른 그룹에 있음, 필터에서 제외됨, 삭제됨 | 독립 노트 |
  | 자기 참조 | 독립 노트. 이 노트에 달린 답글은 정상 표시 |
  | 순환과 순환에 이어진 노트 | 모두 독립 노트 |

- [ ] 원문을 접으면 답글도 숨긴다. 그룹의 노트 수는 원문과 답글을 합친다.
- [ ] 작성창에 원문, 저장 폴더(기본값은 원문 폴더), 파일명, 본문을 표시한다. **Create**를 눌러야 파일을 만든다.
- [ ] 기본 파일명은 `원문 - Reply YYYYMMDD-HHmmss.md`다. 파일명에 쓸 수 없는 문자를 바꾸고 길이를 제한한다. 이미 있으면 ` 2`, ` 3`을 붙인다. 대소문자만 다른 파일이 있으면 `vault.create()`가 실패할 수 있으므로 오류를 받아 다음 번호로 다시 시도하고, 횟수를 제한한다.
- [ ] `fileToLinktext(parent, replyPath, true)`와 `stringifyYaml()`로 속성을 만들고 `vault.create()`를 한 번 호출한다. 원문은 수정하지 않는다. 원문 경로에 `#`, `^`, `|`, `[`, `]`가 있으면 위키링크가 깨지므로 만들지 않고 이유를 알린다.
- [ ] 새 답글이 현재 필터에 맞지 않으면 목록에 끼워 넣지 않고, 노트를 여는 링크가 있는 `Notice`를 표시한다.
- [ ] 속성이나 파일명 변경은 `onDataUpdated()`로 다시 계산한다 **[실측]**. 별도 캐시 감시는 만들지 않는다.

원문 이름을 바꾸면 Obsidian의 **내부 링크 자동 업데이트** 설정에 따라 답글의 부모 링크도 바뀐다. 설정을 켠 상태에서 확인했다 **[실측]**. 꺼져 있으면 연결이 끊어지므로 README에 적는다.

**완료 조건** — 생성 취소, 연속 클릭, 동명 파일, 한글·따옴표 경로, 금지 문자, 부모 이동·삭제, 자기 참조, 순환, 다단계 연결, 다른 그룹, 필터 제외를 시험한다. 한 번에 파일 하나만 생기고, 의도한 접힘을 제외하면 모든 노트가 정확히 한 번 표시된다.

## 4. 공통 검증과 배포 기준

### 단위 테스트

| 단계 | 대상 | 핵심 사례 |
|---|---|---|
| 0 | `view-options.ts` | 누락, 잘못된 형식, 허용하지 않는 값 |
| 1 | `tasks-transform.ts`, `hotkeys.ts` | 변경 없음, 반복 작업, 세 위치의 삭제, 한글 자판, 충돌 순서, 없어진 명령, 비공개 API 부재 |
| 2~3 | `stable-file-id.ts`, `feed-rows.ts` | 접기, 고정, 없어진 그룹 복원, 필터에서 빠진 노트, 그룹 미설정과 빈 값 |
| 5~6 | `tags.ts`, `overflow.ts` | 대소문자 중복, 두 기준 사이의 상태 유지 |
| 7 | `threads.ts`, `reply.ts` | 부모보다 답글이 앞선 정렬, 순환, 꼬리 달린 순환, 2만 단계 연결, 파일명과 YAML |

부록의 순수 함수와 단축키 판정은 위 사례 일부를 담은 테스트 4개를 통과했다. 저장소로 옮길 때 나머지 사례를 추가한다.

### 단계마다 반복할 시험

| 범위 | 방법 | 통과 기준 |
|---|---|---|
| 자동 검사 | `npm run lint`, `npm test`, `npm run build` | 모두 통과 |
| 데이터 보존 | 입력 직후 스크롤, 접기, 필터 변경, 모드 전환, 외부 편집 | 예상한 파일과 줄만 바뀌고 마지막 한글 음절까지 남음 |
| 단축키 | Tasks와 Outliner를 각각 켜고 끈 상태의 일반 탭, 피드, 분리된 창 | 포커스가 있는 편집기만 한 번 바뀜 |
| 위치·탐색 | 처음, 중간의 긴 노트, 마지막에서 `PageUp`, `PageDown`, `Esc`, 마우스 | 제목, 포커스, 위치가 일치하고 빈 영역이나 겹침이 없음 |
| 수명 | 뷰 열기·닫기와 플러그인 끄기·켜기 10회 | 개발용 카운터의 편집기, 타이머, 관찰자, 대기 작업이 0 |
| 환경 | 독립 Base, 삽입한 Base, 밝은·어두운 테마, 좁은 창, 가능하면 iOS·Android | 시험한 환경과 하지 못한 환경을 구분해 기록 |

### 격리 환경에서 자동 시험하기

사용자의 보관함과 실행 중인 Obsidian을 건드리지 않고 시험할 수 있다. 이번 검토도 이 방법을 썼다.

1. 빈 폴더에 합성 보관함과 프로필을 만든다. 프로필에 `obsidian-<버전>.asar`를 복사하고, `obsidian.json`에 보관함 경로와 `"updateDisabled": true`를 적는다.
2. `Obsidian.exe --user-data-dir=<프로필> --remote-debugging-port=9333`으로 실행한다.
3. 개발자 도구 프로토콜로 `localStorage["enable-plugin-<보관함 ID>"] = "true"`를 설정하고 새로고침해 플러그인을 켠다.
4. 키와 마우스는 `Input.dispatchKeyEvent`와 `Input.dispatchMouseEvent`로 보낸다. JavaScript에서 만든 이벤트나 `click()`으로는 표 #1과 #7의 문제가 드러나지 않는다.
5. 직접 실행한 프로세스만 종료한다.

이 방법으로도 실제 한글 입력기, 터치, 모바일은 확인할 수 없으므로 수동 시험을 남긴다.

### 성능 측정

1. `scripts/generate-fixture-vault.mjs`로 노트 100개, 1,000개, 5,000개를 재현 가능하게 만든다. 긴 글, 이미지, 체크박스, 그룹, 답글이 많은 자료도 포함한다.
2. 뷰를 연 뒤 첫 편집기가 나타날 때까지의 시간, 100회 스크롤 중 프레임 간격의 95백분위, 멈춘 10개 지점의 편집기 수를 기록한다.
3. 같은 기기와 설정에서 0.3.0과 새 빌드를 번갈아 준비 실행 1회 후 5회 측정한다. 중앙값이 15% 넘게 나빠지면 원인을 조사한다. 15%는 제안한 기준이다.
4. 5,000개에서는 `onDataUpdated()` 한 번의 처리 시간도 잰다. 저장할 때마다 모든 행과 스레드를 다시 계산하므로 여기서 먼저 느려질 수 있다.
5. 편집기 수는 보이는 노트, 위아래 여유 행, 포커스 예외로 설명할 수 있어야 한다. 기존 1,000개 시험의 4~6개는 특정 창에서 관측한 값이며 고정 상한이 아니다.

### 배포 전 확인

- [ ] 데이터 손실, 다른 파일 변경, 이중 실행, 편집기 누적이 하나라도 있으면 배포하지 않는다. 해당 단계의 변경을 분리하고 직전 통과 빌드와 비교한다. 노트 파일을 일괄로 되돌리지 않는다.
- [ ] 이름과 ID를 다시 검색한다.
- [ ] README에 설치, 전환, 복귀 방법, 비공개 API 의존성, 시험한 버전, 시험하지 못한 환경을 적는다. 새 뷰를 끄면 기존 **Feed**로 돌아갈 수 있고 편집한 노트와 답글 파일은 남는다.
- [ ] 태그, `manifest.json`, `versions.json`의 버전이 일치한다. 배포물은 `main.js`, `manifest.json`, `styles.css`다. 새 보관함에 설치해 확인한다.

### 아직 확인하지 못한 항목

| 항목 | 확인 단계 | 문제가 있을 때 |
|---|---|---|
| 분리된 창에서 단축키 리스너가 Obsidian보다 늦게 실행되는지 | 1 | 분리된 창에서는 전용 명령에 키를 지정하도록 안내 |
| 실제 Windows 한글 입력기로 조합 중 접기·모드 전환 | 2, 4 | 조합이 끝난 다음 프레임에 언마운트 |
| 창 전환 중 포커스 고정 유지 | 2 | 창이 다시 활성화된 뒤 해제 여부 판정 |
| Obsidian 1.16.2 이외의 버전, Tasks 8.8.1 | 0, 1 | `minAppVersion`과 지원 버전 조정 |
| 모바일의 임베드 편집과 가상 키보드 | 4 | README에 미지원으로 표시하거나 `isDesktopOnly` 설정 |
| 노트 5,000개의 갱신 비용 | 3, 7 | 변경된 파일만 부모 링크를 다시 해석 |

## 5. 참고 자료

- [공개 플러그인 10개 비교 및 이전 시험 기록](../dist/Obsidian-Bases-Feed-Comparison.ko.md)
- [Tasklines의 Tasks API 호출](https://github.com/casazium/tasklines/blob/1.14.0/src/writer.ts#L40-L47)
- [Feed View의 가상 목록과 편집기 생성 방식](https://github.com/decaf-dev/obsidian-feed-view/blob/0.5.0/README.md#L183-L191)
- [Stream for Bases의 그룹화와 뷰 옵션](https://github.com/hanswug/obsidian-bases-stream/blob/0.3.3/README.md#L138-L167)
- [Obsidian API 1.16.0 타입 정의](https://github.com/obsidianmd/obsidian-api/blob/3dd534d82a0bba0cc383657c95d83fa351646d72/obsidian.d.ts)

## 부록 A. 확인한 코드

아래 코드는 현재 소스의 사본에 적용해 `obsidian` 1.11.4와 1.16.0 타입 검사, ESLint, 빌드를 통과했다. A-1, A-2, A-4는 격리된 Obsidian에서도 실행했다. A-3과 A-6은 단위 테스트로만 확인했고 아직 화면에 연결하지 않았다. 원본 저장소에는 적용하지 않았다.

### A-1. Tasks 줄 편집 (`src/integrations/tasks-transform.ts`)

```ts
export interface Pos { line: number; ch: number }
export interface LineEdit { from: Pos; to: Pos; text: string; cursor: Pos }

const CHECKBOX = /^[\s>]*(?:[-*+]|\d+[.)]) +\[.\]/u;

/** Mirrors the edit and caret rules of Tasks' own "Toggle task done" command. */
export function planLineEdit(
  before: string,
  after: string,
  cursor: Pos,
  isLastLine: boolean,
): LineEdit | null {
  if (after === before) return null;
  const { line } = cursor;
  if (after === "" && !isLastLine) {
    return { from: { line, ch: 0 }, to: { line: line + 1, ch: 0 }, text: "", cursor: { line, ch: 0 } };
  }
  const lines = after.split("\n");
  const last = lines[lines.length - 1];
  const becameCheckbox = !CHECKBOX.test(before) && CHECKBOX.test(after);
  return {
    from: { line, ch: 0 },
    to: { line, ch: before.length },
    text: after,
    cursor: {
      line: line + lines.length - 1,
      ch: becameCheckbox ? last.length : Math.min(cursor.ch, last.length),
    },
  };
}
```

### A-2. 명령과 단축키 연결 (`src/commands/toggle-task.ts`, `src/integrations/hotkeys.ts`)

`main.ts`의 `onload()`에서 `registerToggleTask(this, () => this.settings.reuseTasksHotkey)`를 호출한다.

```ts
import { App, Editor, MarkdownFileInfo, Plugin } from "obsidian";
import { winningCommandId } from "../integrations/hotkeys";
import { planLineEdit } from "../integrations/tasks-transform";
import { isFeedEmbed } from "../note-embed";

const TASKS_TOGGLE = "obsidian-tasks-plugin:toggle-done";

interface PrivateApp {
  plugins?: { plugins?: Record<string, { apiV1?: TasksApi } | undefined> };
  commands?: { commands?: Record<string, { checkCallback?(checking: boolean): unknown } | undefined> };
}
interface TasksApi { executeToggleTaskDoneCommand?(line: string, path: string): string }

export function toggleTaskDone(app: App, checking: boolean, editor: Editor, ctx: MarkdownFileInfo): boolean {
  if (!isFeedEmbed(ctx) || !ctx.file) return false;
  // Look the API up every time: Tasks can be disabled or updated meanwhile.
  const api = (app as unknown as PrivateApp).plugins?.plugins?.["obsidian-tasks-plugin"]?.apiV1;
  if (typeof api?.executeToggleTaskDoneCommand !== "function") return false;
  const selections = editor.listSelections();
  if (selections.length !== 1 || selections[0].anchor.line !== selections[0].head.line) return false;
  if (checking) return true;

  const cursor = editor.getCursor();
  const before = editor.getLine(cursor.line);
  const after = api.executeToggleTaskDoneCommand(before, ctx.file.path);
  const edit = planLineEdit(before, after, cursor, cursor.line === editor.lastLine());
  if (edit) {
    editor.transaction(
      { changes: [{ from: edit.from, to: edit.to, text: edit.text }], selection: { from: edit.cursor } },
      "input.toggle-task", // Without an origin, undo would merge this with recent typing.
    );
  }
  return true;
}

export function registerToggleTask(plugin: Plugin, reuseTasksHotkey: () => boolean) {
  const { app } = plugin;
  plugin.addCommand({
    id: "toggle-task-done",
    name: "Toggle task done",
    icon: "check-in-circle",
    editorCheckCallback: (checking, editor, ctx) => toggleTaskDone(app, checking, editor, ctx),
  });

  // Obsidian handles hotkeys on window (capture) and stops propagation, so
  // only another listener on the same window still sees the event.
  const onKeydown = (event: KeyboardEvent) => {
    if (!event.defaultPrevented || event.isComposing || event.repeat || !reuseTasksHotkey()) return;
    if (winningCommandId(app, event) !== TASKS_TOGGLE) return;
    // In a normal tab the original command has already done the work.
    if ((app as unknown as PrivateApp).commands?.commands?.[TASKS_TOGGLE]?.checkCallback?.(true)) return;
    const ctx = app.workspace.activeEditor;
    if (ctx?.editor?.hasFocus()) toggleTaskDone(app, false, ctx.editor, ctx);
  };
  plugin.registerDomEvent(window, "keydown", onKeydown, { capture: true });
  plugin.registerEvent(
    app.workspace.on("window-open", (_, win) => {
      plugin.registerDomEvent(win, "keydown", onKeydown, { capture: true });
    }),
  );
}
```

```ts
import { App, Keymap } from "obsidian";

interface PrivateApp {
  hotkeyManager?: { bake?(): void; bakedHotkeys?: unknown[]; bakedIds?: string[] };
  commands?: { commands?: Record<string, { checkCallback?(checking: boolean): unknown }> };
}
const matcher = Keymap as unknown as { isMatch?(hotkey: unknown, context: unknown): boolean };

export function hotkeyContext(event: KeyboardEvent) {
  const held = [event.altKey && "Alt", event.ctrlKey && "Ctrl", event.metaKey && "Meta", event.shiftKey && "Shift"];
  // Letters and digits must match under a Hangul layout, where event.key is a jamo.
  const code = event.keyCode;
  const latin = (code >= 65 && code <= 90) || (code >= 48 && code <= 57);
  return { modifiers: held.filter(Boolean).join(","), key: event.key, vkey: latin ? String.fromCharCode(code) : event.key };
}

/** The command Obsidian runs for this key: the first registered match wins. */
export function winningCommandId(app: App, event: KeyboardEvent): string | null {
  const { hotkeyManager, commands } = app as unknown as PrivateApp;
  if (typeof matcher.isMatch !== "function" || typeof hotkeyManager?.bake !== "function") return null;
  hotkeyManager.bake();
  const { bakedHotkeys, bakedIds } = hotkeyManager;
  if (!Array.isArray(bakedHotkeys) || !Array.isArray(bakedIds)) return null;
  const context = hotkeyContext(event);
  const index = bakedHotkeys.findIndex(
    (hotkey, i) => !!commands?.commands?.[bakedIds[i]] && matcher.isMatch?.(hotkey, context),
  );
  return index < 0 ? null : bakedIds[index];
}
```

### A-3. 행 모델과 포커스 고정 (`src/model/feed-rows.ts`)

```ts
import { flattenThreads } from "./threads";

export interface GroupInput<F> { id: string; label: string | null; files: F[] }
export interface Pin<F> { file: F; groupId: string; groupLabel: string | null; groupIndex: number; index: number }
export type FeedRow<F> =
  | { kind: "group"; key: string; groupId: string; label: string; count: number; collapsed: boolean }
  | { kind: "note"; key: string; file: F; groupId: string; indexInGroup: number; depth: 0 | 1; replyCount: number; collapsed: boolean };

/** Keeps the focused note where it was until focus leaves. */
export function applyPin<F>(groups: GroupInput<F>[], pin: Pin<F> | null): GroupInput<F>[] {
  if (!pin || !groups.some((g) => g.files.includes(pin.file))) return groups;
  const result = groups.map((g) => ({ ...g, files: g.files.filter((f) => f !== pin.file) }));
  let target = result.find((g) => g.id === pin.groupId);
  if (!target) {
    target = { id: pin.groupId, label: pin.groupLabel, files: [] };
    result.splice(Math.min(pin.groupIndex, result.length), 0, target);
  }
  target.files.splice(Math.min(pin.index, target.files.length), 0, pin.file);
  return result.filter((g) => g.files.length > 0);
}

export function buildRows<F>(
  groups: GroupInput<F>[],
  options: {
    idOf: (file: F) => string;
    collapsedNotes: ReadonlySet<string>;
    collapsedGroups: ReadonlySet<string>;
    parentOf?: (file: F) => F | null;
  },
): FeedRow<F>[] {
  const rows: FeedRow<F>[] = [];
  for (const group of groups) {
    if (group.label !== null) {
      const collapsed = options.collapsedGroups.has(group.id);
      rows.push({ kind: "group", key: `g:${group.id}`, groupId: group.id, label: group.label, count: group.files.length, collapsed });
      if (collapsed) continue;
    }
    const position = new Map(group.files.map((file, index) => [file, index]));
    const threads = flattenThreads(group.files, options.parentOf ?? (() => null));
    const replyCount = new Map<F, number>();
    for (const t of threads) if (t.depth) replyCount.set(t.root, (replyCount.get(t.root) ?? 0) + 1);
    for (const { file, depth, root } of threads) {
      if (depth === 1 && options.collapsedNotes.has(options.idOf(root))) continue;
      const id = options.idOf(file);
      rows.push({
        kind: "note", key: `n:${id}`, file, groupId: group.id, indexInGroup: position.get(file) ?? 0,
        depth, replyCount: replyCount.get(file) ?? 0, collapsed: options.collapsedNotes.has(id),
      });
    }
  }
  return rows;
}
```

### A-4. 임베드의 모드 전환과 저장 경합 수정

현재 [note-embed.ts](../src/note-embed.ts)와 [FeedNote.tsx](../src/FeedNote.tsx)에 대한 변경이다. `FeedView`와 `FeedReactView`는 `displayMode` 값을 `mode`로 전달하기만 한다. 클래스 이름은 치환 전의 `bases-feed-*`이므로 0단계 규칙에 따라 바꾼다.

```diff
--- a/src/note-embed.ts
+++ b/src/note-embed.ts
@@ -9,4 +9,6 @@
   loadFile(): Promise<void>;
   showEditor(position?: { x: number; y: number }): void;
+  showPreview(save?: boolean): void;
+  savePromise?: Promise<unknown> | null;
   getMode(): string;
   requestSave?: { run(): void };
@@ -26,8 +28,16 @@
 
 const renderedFiles = new WeakMap<Element, TFile>();
+// A card can be recreated before the write started by its predecessor ends.
+const pendingSaves = new WeakMap<TFile, Promise<unknown>>();
+
+const feedEmbeds = new WeakSet<object>();
+export const isFeedEmbed = (ctx: object) => feedEmbeds.has(ctx);
+
+export type DisplayMode = "live" | "reading";
 
 export class NoteEmbed extends Component {
   private disposed = false;
   private embed?: MarkdownEmbed;
+  private ready = false;
 
   constructor(
@@ -35,4 +45,5 @@
     private readonly file: TFile,
     private readonly host: HTMLElement,
+    private mode: DisplayMode,
   ) {
     super();
@@ -53,4 +64,6 @@
     }
     renderedFiles.set(this.host, this.file);
+    await pendingSaves.get(this.file);
+    if (this.disposed) return;
     const container = this.host.createDiv({ cls: "bases-feed-embed" });
     try {
@@ -69,12 +82,16 @@
         typeof embed.loadFile === "function" &&
         typeof embed.showEditor === "function" &&
+        typeof embed.showPreview === "function" &&
         typeof embed.getMode === "function"
       ) {
         embed.editable = true;
         this.embed = embed;
+        feedEmbeds.add(embed);
         this.addChild(embed);
         await embed.loadFile();
         if (this.disposed) return;
-        this.openEditor(embed);
+        this.attachListeners(embed);
+        this.ready = true;
+        if (this.mode === "live") this.showLiveEditor(embed);
         placeholder.remove();
         return;
@@ -91,5 +108,13 @@
   }
 
-  private openEditor(embed: MarkdownEmbed) {
+  setMode(mode: DisplayMode) {
+    this.mode = mode;
+    if (!this.embed || !this.ready) return; // open() applies the latest mode.
+    // Obsidian saves the pending text and renders that same text.
+    if (mode === "reading") this.embed.showPreview(true);
+    else if (this.embed.getMode() === "preview") this.showLiveEditor(this.embed);
+  }
+
+  private showLiveEditor(embed: MarkdownEmbed) {
     // showEditor normally focuses the editor. Preloading another row must
     // leave the active caret, selection and scroll position untouched.
@@ -101,5 +126,7 @@
       this.host.inert = false;
     }
+  }
 
+  private attachListeners(embed: MarkdownEmbed) {
     this.registerDomEvent(this.host, "focusout", (event) => {
       if (!this.host.contains(event.relatedTarget as Node | null)) {
@@ -109,5 +136,6 @@
     // A command can switch Obsidian embeds back to reading view.
     this.registerDomEvent(this.host, "click", (event) => {
-      if (embed.getMode() !== "preview" || event.defaultPrevented) return;
+      if (this.mode !== "live" || embed.getMode() !== "preview" || event.defaultPrevented)
+        return;
       if (
         (event.target as Element).closest(
@@ -161,4 +189,6 @@
     renderedFiles.delete(this.host);
     this.flush();
+    const saving = this.embed?.savePromise;
+    if (saving) pendingSaves.set(this.file, saving.catch(() => undefined));
   }
 
--- a/src/FeedNote.tsx
+++ b/src/FeedNote.tsx
@@ -1,6 +1,6 @@
 import { TFile } from "obsidian";
-import { useLayoutEffect, useRef } from "react";
+import { useEffect, useLayoutEffect, useRef } from "react";
 import { useApp } from "./hooks";
-import { NoteEmbed } from "./note-embed";
+import { DisplayMode, NoteEmbed } from "./note-embed";
 
 // Spread editor creation over frames when the viewport changes completely.
@@ -35,4 +35,5 @@
   file: TFile;
   showProperties: boolean;
+  mode: DisplayMode;
   scrolling: boolean;
   enqueue: ReturnType<typeof createEditorQueue>;
@@ -42,4 +43,5 @@
   file,
   showProperties,
+  mode,
   scrolling,
   enqueue,
@@ -48,9 +50,13 @@
   const hostRef = useRef<HTMLDivElement>(null);
   const initiallyScrolling = useRef(scrolling);
+  const noteRef = useRef<NoteEmbed | null>(null);
+  const latestMode = useRef(mode);
+  latestMode.current = mode;
 
   useLayoutEffect(() => {
     const host = hostRef.current;
     if (!host) return;
-    const note = new NoteEmbed(app, file, host);
+    const note = new NoteEmbed(app, file, host, latestMode.current);
+    noteRef.current = note;
     note.load();
     const placeholder = host.createDiv({
@@ -72,8 +78,15 @@
       win.clearTimeout(timer);
       note.unload();
+      noteRef.current = null;
       host.empty();
     };
   }, [app, file, enqueue]);
 
+  // Switch the mounted embed in place. Only editor creation needs the queue.
+  useEffect(() => {
+    if (mode === "reading") noteRef.current?.setMode(mode);
+    else return enqueue(() => noteRef.current?.setMode(mode));
+  }, [mode, enqueue]);
+
   return (
     <div
```

### A-5. 테스트 실행기 (`scripts/test.mjs`)

`tests/obsidian-stub.ts`에는 테스트 대상이 실행 중에 쓰는 값만 둔다. 현재는 `Keymap.isMatch` 하나다.

```js
import { spawnSync } from "node:child_process";
import { globSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import esbuild from "esbuild";

const outdir = mkdtempSync(path.join(tmpdir(), "live-feed-test-"));
try {
  await esbuild.build({
    entryPoints: globSync("tests/**/*.test.ts"),
    bundle: true, platform: "node", format: "esm", outdir,
    outExtension: { ".js": ".mjs" }, sourcemap: "inline",
    alias: { obsidian: path.resolve("tests/obsidian-stub.ts") },
  });
  const files = globSync("**/*.test.mjs", { cwd: outdir }).map((f) => path.join(outdir, f));
  process.exitCode = spawnSync(process.execPath, ["--test", ...files], { stdio: "inherit" }).status ?? 1;
} finally {
  rmSync(outdir, { recursive: true, force: true });
}
```

### A-6. 스레드 평탄화 (`src/model/threads.ts`)

```ts
export interface ThreadRow<F> { file: F; depth: 0 | 1; root: F }

/** One-level threads. Every input file is returned exactly once. */
export function flattenThreads<F>(files: F[], parentOf: (file: F) => F | null): ThreadRow<F>[] {
  const members = new Set(files);
  const rootOf = new Map<F, F | null>(); // null: the chain ends in a cycle
  for (const file of files) {
    const path = new Set<F>();
    let current = file;
    let root: F | null;
    for (;;) {
      const known = rootOf.get(current);
      if (known !== undefined) { root = known; break; }
      if (path.has(current)) { root = null; break; }
      path.add(current);
      const parent = parentOf(current);
      if (!parent || parent === current || !members.has(parent)) { root = current; break; }
      current = parent;
    }
    for (const node of path) rootOf.set(node, root);
  }
  const replies = new Map<F, F[]>();
  const roots: F[] = [];
  for (const file of files) {
    const root = rootOf.get(file);
    if (!root || root === file) { roots.push(file); continue; }
    const list = replies.get(root);
    if (list) list.push(file);
    else replies.set(root, [file]);
  }
  return roots.flatMap((root) => [
    { file: root, depth: 0 as const, root },
    ...(replies.get(root) ?? []).map((file) => ({ file, depth: 1 as const, root })),
  ]);
}
```

## 6. 구현 결과

### 계획과 달라진 점

| 항목 | 바뀐 내용 | 이유 |
|---|---|---|
| 단축키 리스너(A-2) | 창마다 달지 않고 주 창에 하나만 둔다 | Obsidian이 분리된 창의 키를 주 창으로 다시 보내므로, 창마다 달면 두 번 전환되어 취소된다 **[실측]** |
| 저장 대기(2단계) | `savePromise`가 다시 생기지 않을 때까지 반복해서 기다린다 | 저장 중에 입력한 글은 다음 저장으로 줄을 선다 **[코드]** |
| `applyPin`(A-3) | 빈 그룹을 먼저 없앤 뒤 고정한 노트를 되돌린다 | 원래 코드는 위치가 한 칸 어긋난다 |
| 읽기 모드 전환(4단계) | 이 피드에서 바꾼 글이 있을 때만 저장한다 | `showPreview(true)`는 바뀐 것이 없어도 파일을 쓰므로, 다른 탭에서 되돌린 글이 되살아날 수 있다 **[코드]** |
| 포커스 고정(2단계) | 포인터를 누르는 동안 목록 전체의 순서와 누른 행의 위치를 고정한다. 스레드의 부모 관계도 함께 고정한다 | 위쪽 노트가 늦게 열리면 클릭이 빗나간다 **[실측]** |
| 활성 편집기 | 포커스가 피드를 떠나면 Obsidian에 임베드를 해제하라고 알린다 | 바깥 노트로 옮겨도 명령이 피드의 노트를 바꾼다 **[실측]** |
| 뷰 해제 | 언마운트하기 전에 빈 트리를 한 번 커밋한다 | React가 `document`에 남긴 리스너가 닫힌 뷰를 계속 붙잡는다 **[실측]** |
| 수명 계측(4장) | 코드에 계수기를 넣지 않고 DevTools로 남은 객체를 센다 | 배포 코드가 단순하고, Obsidian이 만든 객체까지 셀 수 있다 |
| 배포 단위 | 0~7단계가 0.1.0 하나에 들어 있다 | 5~7단계는 기본값이 꺼짐이다. 나눠 내보내려면 `view-options.ts`에서 해당 옵션을 뺀다 |

### 확인한 것

- 단위 테스트 59건과 격리된 Obsidian 1.16.2의 시험 77건. Tasks 시험은 8.7.0과 8.8.1에서 모두 통과했다.
- 뷰를 40번 열고 닫은 뒤와 플러그인을 10번 끄고 켠 뒤 편집기, 임베드, 관찰자 수가 늘지 않았다. 플러그인을 다시 켤 때마다 React의 리스너 약 140개는 남는다. 0.3.0도 같은 구조다.
- 0.3.0과의 비교(중앙값, 5,000개는 3회, 나머지는 5회)

| 노트 수 | 첫 편집기까지(ms) | 프레임 간격 p95(ms) | 화면의 편집기 수(최대) |
|---:|---|---|---|
| 100 | 88.7 → 88.3 | 16.9 → 16.8 | 5 → 5 |
| 1,000 | 106.2 → 94.2 | 17.0 → 16.9 | 5 → 5 |
| 5,000 | 132.2 → 143.9 (+9%) | 33.5 → 33.4 | 4 → 4 |

  5,000개에서 스크롤 한 프레임의 작업량은 15.4 → 16.2 ms(+5%)다. `onDataUpdated()` 한 번은 약 3 ms, 그룹을 쓰면 6 ms, 스레드를 켜면 14 ms다. 0.3.0은 0~2 ms로 측정 오차와 구분되지 않는다. 비율로는 15% 기준을 넘지만 한 프레임보다 짧아 더 줄이지 않았다.

### 확인하지 못한 것

- 실제 Windows 한글 입력기. 조합 이벤트를 흉내 낸 시험만 통과했다.
- 다른 창으로 오래 옮겨 가 있는 동안의 포커스 고정. 실제 비활성 상태는 짧게만 확인했고, 나머지는 이벤트를 흉내 냈다.
- 실제 iOS·Android 기기, macOS, Linux. 휴대폰 화면은 Windows용 Obsidian의 모바일 모사 기능으로만 확인했다.
- 1.16.2 이외의 Obsidian. `minAppVersion`은 1.16.0이지만 1.16.0과 1.16.1은 공개 배포 목록에 없어 실행해 보지 못했다.
