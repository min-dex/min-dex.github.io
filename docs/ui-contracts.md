## 공통 검색과 탭

- 왼쪽 검색창은 패널 안쪽 너비에서 양쪽 여백을 뺀 폭으로 표시하고 지우기 버튼도 그 안에 둔다.
- 검색어가 있을 때만 지우기 버튼을 표시한다. 지우면 기존 검색 입력 경로로 목록을 갱신하고 입력창에 포커스를 돌려준다.
- 터치가 기본이고 호버가 없는 환경에서는 비활성 탭에도 닫기 버튼을 표시한다. 데스크톱은 활성·호버·포커스 동작을 유지한다.
- 사이드바 목록의 키보드 포커스는 선택 표시와 별도로 행 안쪽에 표시한다.

## Shell polish · 2026-11-13

- User-facing product names, document/window titles, installation messages and
  manual prose use `Mindex`. BI wordmarks remain `MINDEX`; internal identifiers,
  storage keys and user-entered names are unchanged.
- The worship output panel extends the top-right action column downward when
  a service is open. The vertical boundary continues along the shared column.
  The top bar uses surface contrast between the tab lane and the side panels.
  Header action slots retain 40px controls and existing icon/spacing tokens.
- BGM embedding review: existing two prayer audio files total 135,975,049 bytes
  (129.7 MiB). No per-BGM hard limit is configured. A 50–100 MB addition is
  a size-budget proposal, not an accepted maximum or new embedded audio. MP3
  128 kbps requires about 57.6 MB/hour; bundled additions require a desktop
  update and increase download/extracted sizes. Existing URLs remain unchanged.
- Closing the installed controller or quitting the app while presenter output or
  YouTube output is active asks for confirmation, defaulting to continue. Cancel
  prevents downstream output teardown. Unsaved-input cancellation rearms this
  guard. Browser controller close/reload uses the browser-native unload warning
  while output is active; browsers control that warning's text/availability.

# Mindex UI Contracts

Read `HANDOFF.md` first. This file is the short UI contract for Codex threads so layout work does not require rediscovering the same app-shell rules.

## Shell

- The shared unsaved-change dialog keeps its initial save-button focus. Tab and
  Shift+Tab cycle through its currently enabled, visible choices; an async disabled
  state must not send focus into the page. With no enabled choice, focus remains
  on the dialog. Escape keeps editing. Closing restores the opener when it still
  exists. Choice resolution and dirty data remain unchanged. This is covered by
  `smoke_unsaved_dialog_focus.py` with the actual dialog handler and no writes.

- Use one desktop shell at every viewport width: a persistent 260px left sidebar, a single 50px topbar, and an in-flow right panel. No mobile drawer, auto-collapse, portrait navigation variant, or stored sidebar-collapse state.

- Praise sidebar filters use three equal columns: all/empty/review, then hymn/CCM/children. Keep this 3-by-2 layout at every sidebar width; do not override it with auto-fit.

- Detail pane page padding: `25px` by default and `15px` at viewport widths up
  to `860px`, with bottom safe-area padding via the `--content-pad-*` tokens,
  unless a feature has an explicit fullscreen/presenter reason to override it.
- New app-layout spacing should use the shared `5px`/`10px` rhythm instead of
  adding one-off numbers.
- App UI typography is separate from presenter output typography. Use the
  compact app scale by role: labels `12px / 600`, supporting metadata
  `12px / 500`, normal rows and form controls `14px / 600`, card titles
  `16px / 700`, and page titles `22px / 700`.
- Weight should communicate hierarchy, not decoration: primary labels and
  titles may use `700`, routine editable values should usually use `600`, and
  helper/meta text should stay at `500` unless it is an actionable label.
- Icon sizing follows a separate glyph rhythm because Lucide-style interface
  icons are optically tuned around `16px`: use `16px` for normal icons, `14px`
  for dense helper icons, and `20px` for large home/action tiles. Topbar buttons
  stay `40px`; normal icon buttons stay `35px`; dense inline controls may use
  `30px` or `28px` only when they sit inside compact editor/tool rows.
- Opening the right panel must not change the detail pane gutter.
- The desktop right panel and its topbar action column use the same `260px`
  width as the persistent left sidebar. Responsive breakpoints may reflow the
  presenter into one vertical flow, but must not introduce a wider desktop rail.
- Topbar icon buttons are square, `40px` by `40px`.
- Home, theme, and save controls share the same button geometry at all widths.
- The left module buttons and the right desktop utilities share a row, 40px slots,
  zero gap and matching outer insets. Right-side order is Save, theme, Remote,
  Broadcast, update, then device status. Broadcast and update are desktop-only.
- Mindex brand/home buttons may navigate home, but should not add hover motion.
- Keep inputs responsive inside their panels. The screen canvas has a minimum
  width of `max(700px, left sidebar + 320px content + right panel)`; below it,
  horizontal page scrolling keeps all controls reachable. This minimum is
  screen-only and must never constrain printed bulletins.
- Exception: an open presenter at980px or below uses one vertical flow without
  page-level horizontal scrolling. Existing output/navigation controls precede
  the board; input and the existing service list follow it. Focus view retains
  its hidden right panel but mirrors the existing output action in its transport and
  places transport before previews. Below500px previews stack. Controls and
  input DOM are retained during resizing; no new panel toggles or save actions.
  Above980px the existing three-column layout remains unchanged.

## Color And Surfaces

- Keep `accent`, `warn`, and `danger` semantically distinct in both themes:
  accent is primary/selection, warning is incomplete attention, and danger is
  destructive or failed work. Do not make them aliases of one another.
- All normal-size text on a solid UI surface must meet at least WCAG AA `4.5:1`.
  Accent-colored text needs a text-safe accent token; do not reuse a low-contrast
  decorative fill color for labels or buttons.
- Keyboard focus must remain conspicuous in both themes: use a `2px` accent
  outline with an offset rather than a low-contrast neutral hairline.
- Shell controls should stay neutral. Theme, navigation, and disabled save
  buttons should not pull accent color into the app chrome.
- Use accent for active/primary/data emphasis, such as selected rows, brand
  accent, enabled primary save/present actions, and linked/reference states.
- Search shares the global field surface; focus uses the same visible accent outline as other editable controls.
- Presenter item editors reserve one fixed 60px status slot beside their existing
  save action. It reads `미저장`, `저장 중`, `저장됨`, or `저장 실패`; status changes
  must not move the editor or save button. Typing while a save is pending keeps
  the button disabled until the receipt and marks edits made after the saved snapshot as unsaved.
  Thumbnail metadata distinguishes the
  selected slide from the actual output with `선택` and `송출` without changing
  jump, double-click, keyboard, output, or save behavior.

## Navigation

- Worship song search results use available width for the title and first-line metadata; narrow screens wrap instead of imposing a fixed-width ellipsis.
- Global search Enter navigation consumes result objects, not rendered markup.
  Ignore IME composition confirmation and stale queries after async lookup.
- Scripture result labels and click navigation retain the ending verse.
- Praise global search includes loaded lyrics in every module, supports hymn
  number labels and title/artist combinations, and ranks exact field matches
  above cross-field matches. Cross-field matching is opt-in for global search;
  worship automatic matching is unchanged.
- The count describes displayed matches, excluding the Bible text-search action.

- 예배 검색 결과는 `7월 19일 주일예배 [3부]`처럼 날짜와 정규 예배 종류를
  한 줄로 표시한다. 요일, 예배 별명, 설교 미리보기는 검색 결과 행에 붙이지 않는다.
  검색 매칭과 클릭 시 열리는 예배는 기존 동작을 유지한다.

Primary app modules:

1. `service` - Worship and presenter work.
2. `praise` - Song database.
3. `scripture` - Bible/search/copy tools.
4. `calendar` - Home utility.
5. `references` - Home utility.

Home hierarchy:

- The Home action resets the detail and list scroll positions. Re-rendering the
  current screen still preserves scroll normally.
- The dashboard and sidebar `전체 예배` actions share the same navigation handler.
- Home sidebar worship shortcuts open the same presenter working surface as the
  central Home worship buttons. Navigation changes the screen before awaiting
  detail hydration; selecting a worship record never starts output. Explicit
  `최근 예배` and `전체 예배` destinations remain available from the sidebar.
- Week headers use `주일` for Sunday and keep weekday/date labels at readable
  row size and contrast, including days with no service.
- Today stays visually highlighted and explicitly labeled even without a service;
  its day section exposes `aria-current="date"`.

- Worship is the primary operational area.
- Home summarizes all five modules equally: this-week registered worship count, bulletin-linked departments, known Praise catalogue size, installed Bible editions, and operations/calendar context. It never renders a service order/editor or duplicates the sidebar catalogue. Counts use loaded data only, exclude expected/no-gathering services, and distinguish unknown/read errors from zero. Bulletin department counts describe eligible linked services, not saved/published issue counts. Home triggers no service-detail fetch. Module headers and operations links use existing guarded navigation.
- Module rail icons open verse landing pages titled 예배, 주보, 찬양, 말씀 and 운영.
  Re-clicking an icon clears its selection/search after the existing unsaved-edit
  confirmation. Page tabs, history and explicit detail links retain their target.
  `최근 예배` and `교회력` are sidebar destinations, not default rail targets.
- Praise and Scripture are major resources.
- Calendar and References are home utilities.
- Template structure is an internal management concept. Do not surface it in
  the ordinary home/sidebar worship path unless the user is explicitly editing
  templates.
- Prefer direct action labels over explanatory copy in operational screens. If a
  button already says what will happen, do not add a nearby sentence that repeats
  it.

Inactive module tabs should stay visually quiet. Active tabs may show a clearer label and accent.

- When two or more page tabs are open, tabs can be dragged to reorder them.
- The active page remains active after reordering, and the new order is persisted with the existing tab session state.
- The add-tab control is not part of the draggable sequence.
- Every page-tab render hydrates its own icons, including title/history refreshes.
  Close controls remain visible on tab hover or keyboard focus; a lone home tab
  has no close control.
- Page tabs remain in the single header row, scroll horizontally, and keep the
  active tab visible after selection or resizing at every width.
- Page tabs use `14px / 600`; the active tab uses `700`. The add-tab control is
  a `40px` square command with a direct neutral hover surface and a centered
  `16px / 1.5` Lucide Plus icon. Active tabs use continuous full-height 1px side separators and mask the
  bottom border edge to edge inside the 50px topbar.

## Sidebar

- Worship section headers expose compact up/down controls beside the section
  name. A move swaps the whole authored section, not individual elements, marks
  the service structure dirty and is committed only through the existing atomic
  save. Element content, song forms, audio timing, presenter selection/output
  and unsaved field values remain unchanged. First/last boundary controls stay
  visible but disabled for stable geometry and keyboard discovery.

- At every width, the module strip and sidebar form one continuous
  left panel: same background and right boundary, with no horizontal divider
  between module navigation and search. Module controls and search remain fixed;
  only the list scrolls.

- Draw the left panel's outer right boundary once in the full-height shell.
  Left and right panel boundaries and home cards use the same 1px separator
  tone. Left sidebar section headings use spacing without horizontal strokes.
  The empty page-tab lane and active page tab are separated by surface color.
  The selected module indicator is a pink underline in light and dark themes.
- Sidebar width stays at 260px, independent of viewport orientation.
- Sidebar row padding uses the shared sidebar spacing tokens.
- Sidebar content should feel relaxed, not cramped.
- Home utility pages should keep the integrated Mindex search available.

## Empty States

- Home, Praise, and Scripture empty states should use the shared UI verse system when available.
- Do not hardcode live content into empty states.
- Setup errors may name the required SQL file, but should not become a visually separate design system.

## References

- Reference links are database-managed.
- Groups are the organizational model. Avoid category/description UI unless there is a new product need.
- Groups should be editable and reorderable.
- Link move buttons inside a group should reorder only within that group.
- Group move buttons should move the whole group.
- References should remain visually neutral unless the design system intentionally changes.

## Calendar

- Metadata and headers use 12px; table body uses 14px / 500. Editable
  values use 14px / 600 while focused.

- Upcoming Sunday uses an accent date-edge marker and its date label, not a
  full-row accent fill. Hover uses a neutral surface; keyboard editing uses a
  stronger neutral cell surface and inset outline, independent of date status.

- Calendar is a home utility, not a Praise or Scripture filter.
- Active calendar handling starts at `2025-11-30`.
- Opening Calendar should scroll to the current month when data exists.
- Header summary may show church year and series, such as `2026 · Series A`.
- Fixed feasts may appear visually, but should not behave like editable Sunday services.

## Presenter

- Preparation input rows reserve 55px for labels with a 5px column gap.
  Longer labels wrap without covering the flexible value input.

- The right-panel slide navigation row uses a 48px number input, tabular
  total, and 35px square command buttons aligned in a 35px row. Enter jumps
  directly without a second jump button. Keep the input accessible and
  preserve blank and invalid-number behavior. The scoped app renderer owns
  both the service toolbar and its board.
- In presenter view the sidebar provides media management. In focus view
  the toolbar launcher sits before Save and anchors the same popover.

- With the right panel open, the start command beside the preview is primary;
  the left start command remains available with a neutral surface. Closing the
  right panel restores the left command's accent. Stop styling and button
  dimensions do not change with this hierarchy.
- The open worship panel places the preview and slide navigation together at
  the top, with output commands next and display/media controls last. While
  output is active, scrolling and changes in slide titles, video recovery, or
  PPT media controls keep the preview and previous/next positions stable.
- Bulk worship input remains expanded. Keep drafts, inline per-line examples,
  focus and save/apply behavior intact; do not add automatic collapse.

Presenter details live in `docs/thread-worship-presenter.md`. Keep shell edits out of presenter internals unless required for integration.

- Chromium may suppress CSS transitions inside the `service` and `presenter`
  modules to keep worship loading, thumbnail sizing, and live controls stable.
  Keep that safeguard scoped to those operational modules; home and resource
  modules should retain their normal interaction feedback.
- Dense presenter status, navigation, help, and section metadata must still use
  the shared `11px` label and `12px` metadata scale. Reserve smaller text for
  nonessential thumbnail annotations only.

## Individual Save Draft Retention

- The topbar save follows the visible worship service's changed fields, order
  and text drafts, including text still waiting for Enter. A clean editor keeps
  the button disabled and Cmd/Ctrl+S does no write. Other worship tabs keep
  their drafts. A pending linked-service retry uses an amber icon and its own label.
- Returning to a worship tab restores a typed draft against the newly mounted
  input's baseline. Transient preview state does not identify an input.
  A restored unsaved field enables Save without submitting or publishing it.
- The header save command must preserve the editor DOM, current draft, focus,
  and text selection while its response is pending and after failure. Failure
  re-enables retry; retry reads the current fields, not the previous snapshot.
- A failed save in the worship outline keeps the same editor, field values and
  save button visible. The button becomes available again when the request ends.
- Worship item actions reserve the save status width even when the label is
  empty so that status changes do not move the editor or save button.
- An older successful response must leave newer typing marked modified. Only
  success for an unchanged input snapshot may display saved.
- Repeated identical feedback does not rewrite matching DOM text/attributes.
  Compare each target value, rather than skipping solely on editor status, so a
  replaced header/status node still receives its current label and busy state.
- Cross-app source: STUDEX `dbSaveEntry` retains drafts when its conditional
  update is not confirmed; VITEX `backup_once` distinguishes local verification
  from cloud upload. MINDEX adopts the confirmation boundary, not their storage
  mechanisms or an implied server transaction guarantee.
- Regression: `python3 tests/smoke_header_save_draft_retention.py` exercises the
  real header renderer and commit/feedback lifecycle in Chromium and WebKit,
  with deferred persistence doubles. It does not verify production writes,
  cross-client conflict rejection, durable recovery, or multi-row atomicity.

## Assignee Terminology

- 전역 UI에서 개인·단체 공통 입력 label과 placeholder는 `담당`으로 통일한다.
  `title_person` 유형의 표시명은 `제목 / 담당`이다. 특송도 같은 용어를 사용한다.
- `인도`, `설교` 등 구체적인 역할명은 유지한다. 옛 담당 명칭을 위한 레거시 별칭과
  기본값 판별은 두지 않는다. 예배 DB 10개 테이블 전수 검사에서 옛 명칭이 없음을
  확인한 뒤 해당 호환 처리를 제거했다 (2026-09-06).
- 내부 `person`/`assignee` 필드와 DB 값은 이 용어 정리를 위해 변경하지 않는다.

## Bulletin Workbench

- Keep service selection, history, save, and print in the primary toolbar; source
  reload actions stay in the quieter secondary row, with errors visible there.
- Content/layout controls and the preview header share a 45px height. The desktop
  inspector is 300px wide; narrower workbenches use 240px before stacking.
- Respond to the workbench container width, including when the app sidebar is
  open. Do not infer available editing width only from the browser viewport.
- Preview face controls scroll to the existing outside/inside sheets without
  switching documents, changing output, or resetting edits.

- Bulletin face navigation indicates the sheet with the greatest visible height,
  updates on scrolling/resizing, and is disabled until sheets are available.
- Respect hidden recovery actions in CSS. Saving shows progress on the existing
  save button; normal successful saves do not add a persistent status sentence.
- Source-action tooltips distinguish reloading the saved bulletin from refreshing
  its worship/calendar source. Short scripture references use a single-line input.

## Setlist archive record scope

- 역대 콘티 includes actual imported worship records and saved worship services,
  regardless of date or whether praise items are filled in.
- Do not synthesize missing departments or empty weeks from a weekly template.
  Preserve explicitly recorded 집회 없음 and mark saved services without praise
  as 콘티 미등록.

## Worship date context

- Past-service date labels remain plain text with no badge background or border.
  Keep the date wording and historical editing notice; sidebar today/upcoming
  labels retain their existing plain accent treatment.

- Week boards and service cards explicitly distinguish 지난 예배, 오늘 예배 and
  다가오는 예배 by local calendar date, without relying on color alone.
- Past-service controllers and order editors show the full date and explain that
  edits save to that historical service. These cues never enter output slides.

## Announcement region editor geometry

Announcement region labels stack above their textareas inside worship boards.
Reset the board's inline-field flex basis inside this column editor; otherwise
its 220px basis creates an empty vertical gap. Keep common fields collapsed by
default and use the shared compact disclosure rhythm. Verify open/closed states
at desktop and narrow widths with `tests/smoke_announcement_editor_layout.cjs`.

Announcement editors use a transparent, horizontally unpadded board container
and 5px textarea side padding to avoid nested panel gutters.

## Scripture loading ownership (2026-10-14)

- Returning to a memory-cached or browser-cached Bible chapter immediately
  clears the reader loading state and displays its text. Completion or failure
  from another chapter must not replace it or clear a newer chapter's loading.
- A successful saved-scripture list request is complete even when it returns
  no visible rows. Tab reentry reuses that result; explicit refresh still reads
  the database, and a new client connection resets the completion marker.
- Regression: `tests/smoke_scripture_loading.py` (Chromium and WebKit).

- Concurrent first entries share the in-flight saved-scripture/reference-list
  request. Explicit refresh after completion still performs a new read; errors
  release the request so retry remains available.
- Bible chapter reads share an in-flight request per translation/book/chapter.
  A quick A → B → A return waits for the original A read, and only the currently
  selected chapter owns reader text, errors, and loading completion.
- Concurrent-entry regression: `tests/smoke_loading_reentry.py`.

## Initial loading identity

- Until authentication and the initial active-page data settle, show the existing cross silhouette and MINDEX
  wordmark at viewport center, respecting the saved/system light or dark theme.
- Keep the first paint self-contained (inline SVG/CSS), with one short reveal,
  no looping animation and no artificial minimum loading duration. Existing
  runtime readiness dismisses it after those requests complete or fail. Background
  catalog warming does not block entry. Signed-out users reach sign-in without
  waiting for unavailable data. The top-left cross remains a static home button;
  it never becomes a global loading spinner. Later loads use their own view status.
- Reduced-motion mode is static. The status is named for assistive technology
  and becomes hidden after readiness. Presenter output routes never show the
  branding; their existing black startup and safety behavior remain unchanged.


## Setlist archive under Operations (2026-10-14)

- Move the archive entry from the worship/home sidebar into the Operations
  navigation alongside calendar, references and worship manuals (`setlists` route).
- Reuse the same archive records, filtering, song links and service links. Opening
  a service enters its worship screen; Back restores the archive search, view,
  month and scroll. Existing legacy archive links remain readable.
- This is navigation only: no record migration, backfill or worship writes.

## Recent worship heading and boot motion

- The recent-worship tab supplies the page title. Its body starts directly with
  the first week heading/date; keep All Worship on that same row, not a separate
  empty title/action row. Search results retain their contextual heading.
- Boot reveal uses a short ease-out rise, with a slight wordmark stagger. Keep
  child animations alive during overlay dismissal so a fast load does not snap
  them to their end positions. Readiness still controls dismissal without delay;
  reduced-motion and presenter-output exclusions remain in effect.

## Tab-owned headings

- All Worship, Setlist Archive, Calendar, References, Manuals and Bulletin use
  their tab title instead of repeating a large generic body heading. Preserve
  contextual search headings, selected content titles, dates and editing fields.
- Keep setlist view controls/count/refresh on one wrapping toolbar. Keep calendar
  year context/view tabs and reference summary/create actions, with compact header
  padding. Manuals start with their specific introduction without extra top padding.
  Bulletin begins with its service selector; save, print and history remain intact.

## Resource UI rhythm

- Empty states fill the detail pane's available content height, without adding
  viewport-based overflow. Missing song/scripture descriptions render no empty row.
- Resource edit/delete and song-form controls use 30px dense geometry; metadata
  dialogs use 35px inputs/close controls, 12px labels and 14px editable values.
- Legacy page-title CSS aliases and JavaScript tokens match the documented
  12/14/16/22 scale. Presenter output and bulletin print typography stay separate.
- Manuals and calendar use 5px/10px spacing. Calendar labels may wrap within the
  existing horizontally scrollable table; never shrink essential text to fit.

## Operational utility geometry

- Unsaved-change dialogs wrap actions within the viewport, including 320px, and
  scroll internally in short windows. No save/discard semantics change.
- Background inputs and upload/download actions align at 35px.
- Presenter toolbar utility containers retain the documented 34px slot; nested
  zoom/music controls use 28px. Preserve the toolbar's horizontal scrolling.
- Conflict review and section editor use the shared typography and 5px/10px
  spacing rhythm. Section editor contents scroll without losing draft or focus.


## Startup branding and recovery · 2026-10-15

- Keep the centered cross/MINDEX identity. Both marks fade in together from transparent over
  140ms with ease-in-out, without position changes or stagger. Exit opacity
  takes 40ms. When initial data
  finishes early, complete only the running reveal before exposing the shell.
  Reduced-motion users have no reveal or artificial minimum wait.
- After auth, the shell can open while the initial data loads. Never reopen startup
  branding for later background requests or restore the home-icon spinner.
- Release lookup aborts after 3s and uses the index-pinned version. Required
  styles must load before scripts execute; CSS and script loads fail after 15s.
- Asset/runtime failures show an inline-styled accessible recovery screen with
  a manual retry; hide the incomplete shell. Keep presenter-output failures
  black rather than showing app recovery UI on the projection screen.
- Manual retry requests fresh asset URLs, bypassing cached failed preloads,
  without clearing storage or saved content. Remove the retry stamp from the
  address bar after capturing it. Normal startup retains normal asset caching.

## Restored Scripture text search (2026-10-15)

On initial reload, a persisted Scripture text query reruns after translations
load, preserving its selected translation and result page. A changed query,
translation or module, a read error, or a user search already in flight suppresses
this restoration. The initial loader still settles all required reads.
Regression: tests/test_bible_search_restore_20261015.cjs; actual browser reload
restored the combined GAE JER33:10–11 result without another Enter press.

## Worship editor spacing (2026-10-15)

- Keep combined title/form/assignee/media rows, but separate preparation fields by
  10px with 35px input height. Use balanced 15px input-rail padding.
- Give board editors and the expanded source panel 15px padding; separate
  board subgroups by 20px and their headings/content by 10px.
- Preserve narrow-window wrapping and scrolling. Do not recreate a mobile view
  or enlarge presenter output/printed content to loosen editor spacing.

## Publisher HAN source cache (2026-10-15)

All1189 chapters of the explicitly adopted HAN electronic edition use the
han-bsk-canonical-20261015 key suffix by stable translation UUID, including
before translation metadata loads. Prior KRV repair keys and their content
remain recoverable; other canonical scopes are preserved. Explicit combined
1SA30:30–31 resolves a31 lookup once, without duplicating its included body.

## Publisher-directed Easy source cache (2026-10-15)

All1189 chapters of the adopted GODpia Easy electronic corpus now use
easy-godpia-canonical-20261015 keys by translation UUID, before edition metadata
loads. Prior scopes and persistent originals remain recoverable; source literal
combined labels retain their complete body through reference lookup and output.
No old XML heading is used as canonical paratext when the source omits headings.

Slot music controls remain with their worship item. Rendering them must not select or load the shared audio source; slot-owned playback is not exposed by the generic toolbar. Navigating or rendering never stops active audio.

Live scripture drafts are keyed by service ID. Foreign-service clear actions do not change live output or invalidate pending requests; foreign show actions cannot replace an open output. Slot music ownership includes service ID as well as source URL. A foreign service cannot pause, stop, adjust volume, or replace active/pending playback; opening a view never changes playback.

## Plain informational labels (2026-10-16)

Worship date status, linked-song `Linked`, subsection sequence labels and background
registry `등록됨`/`기본` use plain text without decorative fills or badge padding.
Keep their wording/colors, missing-background warnings, interactive focus outlines
and selectable control surfaces. This applies only to controller UI, not output
slides or bulletin print.

Scripture sidebar filters occupy four equal columns in one row (전체, 구약, 신약,
제2경전/외경). The longer label may wrap inside its own cell at narrow widths;
never give the supplemental category a separate full-width row.

Changing Bible editions synchronously refreshes the sidebar filter, book list
and visible count before starting reader/search requests. Search-mode switches
must not retain the previous edition catalogue; unavailable supplemental books
reset to the existing GEN/all selection before rendering.

The Scripture edition selector lives below sidebar search and above the filters,
so global search stays first in every module. It controls both the
book catalogue and reader/search results. Reader/search controls do not repeat
it. Keep the sidebar select DOM stable during renders to preserve focus. Hide
it outside Scripture, and disable it while the edition catalogue is unavailable.

Edition switches clear verse selections/anchors, normalize unavailable chapters
and empty testament filters before persisting or syncing the URL. Source-native
verse numbers are not assumed to align across editions. Empty reader/search
states retain their message but do not repeat edition buttons; use the sidebar.


## Controller essentials and conflict choices · 2026-10-17

The presenter keeps preview, slide navigation, start/stop, blackout and live
scripture immediately available. Live scripture follows the preview in the right controller.
The single `예배 순서 입력` editor and Apply live above the outline in the left sidebar;
its disclosure, draft parsing and atomic save remain unchanged. Same-service list and
preview refreshes preserve the mounted editor while focused, including IME composition.
Keep the same focused inline editor mounted if the service reload invalidates its
loaded marker before the save click reaches the atomic path.
The board toolbar sticks inside the actual scroll container (detail pane on desktop,
document on narrow screens); view/scale/music/help controls keep their existing actions. The separate order editor retains
structural editing without a duplicate preparation form. Screen detection and always-on-top live in the `송출·음악` popover.

A compact topbar launcher opens it without widening tabs or extending a sidebar.
State refresh preserves the open panel; Esc closes it without stopping output.
`송출 종료` and `음악 정지` use explicit text and keep independent owners/actions.
The launcher is available before output in Presenter and across modules during
active output/music. Blackout uses the existing jump-to-zero pipeline and is
available only for this service's open output.

Within one outline render, build the preparation field definitions from a single
editor-item projection. Use those definitions for both field ownership and
draft display, including projected templates. The next render reads fresh items
and preserves the existing field labels, edit targets and save flow.

Conflict review labels pending fields as `내 편집 항목`, not proven conflicts.
`편집 계속하기` closes without saving and works even when inspection fails.
`초안 보관 후 최신본 열기` retains the existing draft archive and revision guards.
Show the first differing source line and offer inspection retry after read failure
or unresolved save outcome; never imply automatic merge or successful save.


## Explicit transport and context-editor controls · 2026-10-17

The transport launcher displays a monitor icon, 송출·음악 label and a reserved
activity dot so playing/stopping does not resize the header. The separate read-only
monitor uses only an activity icon, with 기기 상태 retained as its tooltip and
accessible name; it is not an output controller.
Right-click section editing labels 항목명, 담당, 내용 and 표시 형식 explicitly,
with visible input surfaces and responsive columns. Existing stored strings,
field bindings, playback ownership, keyboard focus and output are preserved.


## Worship view readiness · 2026-10-17

Before an opened service has its stored rows and linked songs, show a dedicated
예배를 준비하고 있어요 status in its content pane and a compact loading notice
in its outline. Projected template placeholders are not missing-input warnings
until readiness completes. The content pane shows the startup cross, MINDEX wordmark, service name and spinner until its saved document, linked songs, scripture and pending slide reads settle. Cached services reopen immediately.

Failures expose retry with aria-busy=false. Completion only replaces the selected
service's loading view; navigating elsewhere cannot be undone by an old request.
Local drafts and an existing live controller are protected from loading/error
replacement. Audio and output ownership remain unchanged. Media prefetch continues in the background. The selected cold view announces completion when the ready screen replaces the loader.
Offline Chromium/WebKit checks cover delayed rows/songs, genuine missing input
after completion, cached revisits, failure/retry, stale completion and live controls.


Worship loading/error content fills the available detail pane height, with its
normal asymmetric content padding removed only while that state is present.
Do not center within a capped 480px/vh block. Chromium/WebKit layout checks
measure actual content centering across five viewport sizes and both themes,
including the failure/retry state. Regular editor padding is unchanged.


## Full-pane empty/loading alignment (2026-10-17)

Center the common loading skeleton only when it is a direct detail-pane child.
Embedded list skeletons retain their normal flow and padding. No-gathering and
deferred past-service notices use the shared centered empty-detail layout.
The deferred action uses the existing data-open-presenter-service handler in
both service and presenter contexts; sidebar-only data-service-id cannot open
a service from the detail pane. No production data, output or print changes.
Offline smoke_empty_state_layout.py covers Chromium/WebKit, four viewport sizes,
both themes, nested loading preservation and actual deferred button clicks.


Worship lyric/photo timing uses the song's existing board controls and one
dialog. Show form labels and photo thumbnails in ordered cue rows. Sequential
recording follows the preview audio clock; individual timestamps remain editable.
Start synchronized playback explicitly; pause/stop/seek stay in the existing
송출·음악 panel. No new permanent sidebar or production timing auto-save.


## Praise workbench refinement ·2026-10-17

Keep the existing side-by-side version comparison and three-by-two sidebar filters.
Group version copy/add/delete controls separately from praise-type tags. Version
names use14px text; the active header uses a thin accent border/left inset rather
than a filled accent panel. Lyric blocks use16px/25px text,15px padding and10px
internal spacing, with30px controls. The toolbar labels its block-add actions.
Empty active versions offer first-verse creation; inactive empties offer selection.
Adding a block focuses and reveals its new lyrics field. No song/version data is
rewritten by rendering, and confirmed deletion/linked worship guards remain.

Praise visual refinement: version columns and headers share15px gutters. Lyric
cards use panel surfaces without nested outlines; editable fields retain the
shared field surface and10px inset. Keyboard focus stays explicit. Review-warning
backgrounds retain their semantic styling; empty states use the same quiet panel.


## Single-song board controls ·2026-10-18

Single lyrics/score song rows share the medley inline control layout, including
when their section label/title header is visible. Mode, song, version, form,
photo disclosure, audio upload and Save occupy one row in a wide container.
The header retains navigation and warnings; it does not duplicate action buttons.
Narrow containers wrap, and expanded photos/audio management stay below.
No input values, song/version links, medley order or persistence behavior change.


찬양 출력 유형의 표시 순서는 DB: 가사, DB: 음원 (어린이),
DB: 악보 (찬송가), 직접 추가: 가사, 직접 추가: 음원이다.
기존 내부 mode 값과 기본값 lyrics_db는 유지한다. 어린이 음원에는
가사·송폼·음원·자동 넘김을 함께 불러온다는 안내를 표시한다.
예배 찬양의 출력 유형을 바꾸면 슬라이드가 같아도 입력 행을 갱신한다.
`DB: 가사`는 편집 가능한 송폼을, `DB: 음원`은 음원 세트 송폼 안내를 표시한다.

## Synchronous theme switching ·2026-10-18

Apply the entire controller palette in one style update. Suppress CSS transitions
only during that update, then restore normal hover/disclosure transitions before
returning. Do not animate opacity or replace editor nodes. Refresh only the theme
button icon; keep other icons, focused fields, selection, scroll and textarea
geometry intact. Presenter output documents retain their own transition rules.

Theme suppression must resolve descendant computed styles before being removed.
A body-only style flush can leave nested presenter controls transitioning later.
Read-only real-tab DOM replay covers Scripture, service board, presenter inputs
and bulletin editor/preview in Chromium and WebKit; no service data is saved.


## Praise version comparison

- 찬양에 같은 곡으로 묶인 판본이 둘 이상이면 판본 선택 옆 `판본 비교`로 나란히 본다. 현재 판본은 편집할 수 있고 나머지는 읽기 전용으로 표시한다. 비교 열기와 닫기는 선택, 미저장 가사, 원본 레코드를 유지한다. 좁은 화면에서는 비교 영역 안에서 가로로 스크롤한다.

- Version columns share row heights by displayed block position, including linked songs. Editing/read-only headers reserve the same 30px minimum. Longer lyrics expand the corresponding row in every column; shorter versions do not fabricate lyric blocks. This is visual alignment only and never changes forms, order, or source lyrics.

- Song form UI labels separate numbered parts from A/B and put a space before @ (Verse 2 B, Chorus @, Verse 1 @A). Stored/copy labels and canonical playback tokens are unchanged; readonly editor rendering formats the label only at display time.


## Worship entry and controller rail

- Presenter topbar utilities align to the fixed right rail width and continuous left boundary. Existing playback controls remain mounted; navigation never restarts transport.
- Operations leader inputs use 30px minimum height, 5px/10px padding, standard corners and visible keyboard focus. Content width includes padding; blur-save behavior is unchanged.
- The manual DB refresh button and module-wide refresh entry point are removed. Explicit service navigation and tab re-entry check that service only after hydration, with a bounded wait. Drafts, saves, output, navigation and input races defer application. Source song records, transport and other services are not replaced. A failed fetch retains current content. A tab finishes switching after the required
  hydration. Its revision check runs in the background and skips rendering an unchanged revision.

- Reselecting the currently open worship service retains the mounted editor, caret, selected item and clean fingerprint. Each navigation invalidates prior entry requests before awaiting navigation; completed responses require the same entry token. Deferred text is protected even without a modified-status badge.

- Worship sidebar announcement entries show their label only, like liturgical entries. Announcement source text and output are unchanged.

- Presenter text-item assignees use an internal 담당 placeholder instead of an external label; filled inputs show the name only and keep aria-label.

- Reference-screen titles, attached-file names and site-link titles use internal placeholders without duplicated external captions. Retain explicit accessible names, values and persistence attributes; other field labels remain unchanged.

- Link groups use an internal placeholder and explicit accessible name. Reference editor columns align at the bottom without stretching caption-free inputs; URL captions and focus indicators remain.

- Worship item settings use 30px single-line input/select controls with identical vertical sizing. Keep field captions, focus styling and the existing multiline textarea sizing/resizing unchanged.

- Timing dialogs constrain audio/photo file selectors to the available content width and wrap unbroken audio filenames. Labels, focus styles, multiline sizing and audio/playback/save behavior remain unchanged.

- Worship sidebar section dividers stay attached to the heading and leave 15px before the list (10px heading margin plus 5px section gap). Preserve title padding and list-row spacing.
- Show the starting slide number beside the section title. Outline reorder and edit controls use icon-only, unpadded, borderless faces with 30px targets and visible keyboard focus.
- The Home cross uses the same icon size and button slot as the neighboring module buttons.

- 예배 매뉴얼, 민덱스 매뉴얼, 버전 일람은 본문을 최대 1000px로 제한하고 상세 패널 안에서 좌우 여백을 같게 맞춘다.

- Manual table-of-contents activation (click or Enter) scrolls only the detail pane and focuses the target heading. Preserve the app hash route and browser history; never invoke fragment navigation.

- Operations navigation order: 교회력, 찬양 콘티, 매뉴얼, 참고자료. 매뉴얼 groups 예배 매뉴얼, 민덱스 매뉴얼 and 버전 일람. Original Notion links stay at the bottom of the worship manual. Manual source links remain external new-tab anchors with noopener/noreferrer; TOC links alone scroll internally.

- Home weekly worship cards show abbreviated scripture references and the sermon assignee separated by ` / `. Omit the separator when either value is empty; allow wrapping and expose the complete metadata on hover. This is display-only and does not rewrite worship records or output/print references.

All app verse screens use one 45-character (including spaces) wrapping rule.
Sentence punctuation splits first; long segments split at commas and then word
boundaries. Input newlines and repeated whitespace normalize to one space. There
is no module-specific comma rule or manual line-break mode. Source text stays intact.

## Module verse landings ·2026-10-20

NIV defaults: service Psalm95:6; bulletin Psalm133:1; praise Psalm96:1; scripture
Psalm119:105; operations1Corinthians14:40. Stored UI-verse records override these
small display defaults; Bible corpora and operational records are not rewritten.
The home weekly board is retained. Operations has its own `operations` route;
calendar/manuals/setlists/references remain explicit sidebar routes with their
existing titles. Root landing snapshots contain no selected detail or search.

NIV source checks: [Psalm95:6](https://www.biblegateway.com/passage/?search=Psalm+95:6&version=NIV),
[Psalm133:1](https://www.biblegateway.com/passage/?search=Psalm+133:1&version=NIV),
[1Corinthians14:40](https://www.biblegateway.com/passage/?search=1+Corinthians+14:40&version=NIV).

Built-in verse defaults apply to normal landing/empty views. Unavailable/read-error
views retain their existing message or stored UI verse; defaults cannot hide a new error.


### Static shell icons and announcement labels · 2026-10-20

Normal app startup hydrates static shell icons after caching DOM refs, without
depending on a later detail renderer. Restored and empty tabs retain icons on
reload. Presenter output uses its existing separate initialization.
Announcement editor disclosure reads 상하단 문구; fields read 상단 / 하단,
including accessible labels. Stored content and output remain unchanged.
Coverage: tests/smoke_shell_icons.py (offline Chromium/WebKit).


### Quiet server persistence ·2026-10-20

Routine background state/draft persistence does not show a global progress
banner. Failed persistence keeps the actionable warning and retry button; the
pending queue and beforeunload protection remain unchanged. No success toast
is added. This changes only the bridge status presentation, not save receipts.


### Week today marker and sidebar filter inset ·2026-10-20

The current day has a 2px accent inset border and an accent date with a small
오늘 marker, even without services. Preserve aria-current=date and separate
service temporal labels. Sidebar filters share the search/translation 15px
horizontal inset; button padding, focus and grouping remain unchanged.


### Bible source disclosure placement ·2026-10-20

Place 출처·판본 directly below reader controls so it is reachable without
scrolling through a chapter. The native disclosure and its nested review record
start closed. Source text/history/links remain available on request. This
supersedes the earlier bottom-of-chapter placement; preserve all source evidence.
### Concise explanatory copy ·2026-10-20

Keep helper copy in the order scope, next action, then necessary caveat. Avoid
repeating scope or save completion across adjacent paragraphs. Preserve distinct
service-only versus shared-version effects, one-second lyric lead, manual-switch
behavior, failure/recovery choices and source evidence. User-authored content,
manual body, projection text and print content are outside editorial cleanup.

Timing dialogs consolidate repeated save scope; photo-specific guidance stays
with photo controls. Empty states describe the current state or useful next
action. Manual source links need no redundant prose footer. Use 송폼 for forms
and explicit keyboard instructions (same-item newline versus next item).

### Presenter topbar alignment correction · 2026-10-20

Presenter topbar utilities use the same 40px slots, zero gap and centered icons
as the left module buttons. Remove the presenter-only right-rail header width,
separator and 35px overrides. This supersedes the fixed-rail toolbar clause;
output controls in the content sidebar do not move. Add/Save edit buttons share
70px width, 30px height and 16px icon slots; Save uses the shell's save icon.

Popup copy: unsaved-change choices are explained by action labels. Beat setup retains existing-time preservation, with variable-beat guidance in an initially closed, keyboard-accessible disclosure. Photo filenames stay on individual photo rows; no repeated aggregate list.

Home uses a compact MINDEX / Ministry Index wordmark and date header with a five-module overview with shared neutral surfaces, type and 5/10px spacing. Responsive columns keep summaries visible without a large hero. Errors are local to the affected module and never fall back to scripture.

Service-data detail refresh must dispatch home to renderHomeDetail, including delayed supplemental data and background song completion. Home must not fall through to the service empty-state renderer after initial load.

Praise creation controls and reference header add buttons use the shared neutral utility button surface/border/hover rules. Retain existing30px size, icon labels, disabled state and global accent focus outline; do not restyle other reference-new-btn consumers.

### Peer command icon sizing · 2026-10-20

Presenter toolbar, sidebar, shell navigation and inline editing commands use
16px fixed Lucide slots and 1.5 strokes, including Add/Save and media actions.
Placeholders and SVGs share dimensions to avoid load-time shifts. Small helper
indicators remain 14px; artwork and slide previews are outside this rule.

Lyrics block/first-lyrics creation, service list creation, preparation header item creation and unlinked-song creation share the existing neutral utility button surface/border/hover rules. Existing dimensions, focus, disabled states and creation handlers remain unchanged.

## Hymn measure metadata ·2026-10-20

Praise version cards display read-only approximate stanza and saved-block measure
counts from `mindex.hymn-structure.runtime.json`. Amen/Coda and chorus are separate;
these values never generate or rewrite forms, lyric pages, audio timing or worship
content. Unknown, recitative, partially measured, stale and fetch-error states are
distinct. The same version and unit IDs, kinds and text hashes must match. Editing
lyrics invalidates the visible measurement immediately without replacing editor
DOM/focus; late responses cannot overwrite a newer draft. New version IDs do not
inherit reviewed measurements. See `hymn-musical-structure.md` for evidence scope.

Music management uses a 40px icon-only topbar button. Keep the music icon, active indicator, tooltip and accessible name; the opened panel retains its title.

The nested music launcher participates in the same topbar button selectors as its siblings: 40px fixed slot, zero padding, shared hover face and pressed transform. Its active indicator stays absolutely positioned.

Presenter toolbar music uses 35px height and 10px horizontal padding; sidebar previous/next use 35px square targets. Preparation Apply uses 10px horizontal padding and 600 label weight, matching peer commands.

### Presenter navigation rail ·2026-10-21

오른쪽 제어판의 이전·다음은 기본 상태에서도 테두리/표면으로 버튼임을 구분한다.
번호 입력과 이동 버튼의 부모 높이는 공통35px control token을 사용해 높이 잔차를
없앤다. hover/focus와 disabled 규칙, 송출·음악 동작은 변경하지 않는다.
격리 Chromium/WebKit254/320/390px에서 순서·넘침·실제 배치 확인.

### Home continuation ·2026-10-21

Home keeps the whole-app overview and adds up to six deduplicated recent item
links above it. Deduplicate a song across versions while retaining the latest
selected version. Record concrete worship/bulletin/song-version/Bible-chapter or
saved-scripture destinations, plus operations pages; omit root landings/searches.
Reuse the existing session/server page-tab payload and guarded history restore.
Store navigation IDs and a short label only, never document/draft bodies. Reopening
does not save or start output. Known-deleted/no-gathering destinations are hidden;
unknown catalogues retain captured labels until the normal module read resolves.


### Home catalogue totals ·2026-10-21

Home independently reads the exact visible song count with a HEAD-only query,
and the active edition catalogue (id/name/source marker only). Apply the same
canonical-source eligibility as the Scripture reader. Never load song versions,
lyrics or Bible bodies, change reader selection, or set full-catalogue-loaded
flags. Coalesce reads per client with a one-minute in-memory freshness window;
ignore old-client completions and never replace a different view on completion.
Unknown/error states remain distinct from zero and offer an explicit retry.

### Presenter input spacing ·2026-10-21

Live scripture outer edges share the controller’s12px inset; inner padding stays10px.
Preparation disclosure retains its35px click target and focus; the following gap is5px,
removing stacked heading whitespace. Labels, input heights and output behavior remain unchanged.


Home places the next calendar date/liturgical label below today's date in the
header. It links to the existing Calendar route; operations retains only its
navigation commands and does not repeat the calendar summary. Preserve the same
next-date selection and error state; stack the context naturally on narrow views.


Home header calendar context uses the compact-title 16px/700 scale and primary
ink for its date and liturgical name. Today's date remains secondary metadata.
Keep 10px icon/text spacing, responsive wrapping and the existing calendar action.

### Version title row and popup disclosures ·2026-10-21

Version name and optional output title share a wrapping row (150/250px bases;
output title grows twice as much). Review status retains its own row. Input values
and save behavior stay unchanged. Timing/help and draft pairing disclosures use
30px minimum targets,10px expanded spacing, hover and2px inset focus. Keep all
labels, pairing warnings and multiline fields; never trigger playback/save during UI QA.

## Home recent destinations

Home offers `최근 작업` (opened destinations) and `최근 수정` (confirmed saves),
with the selected view retained in private page-tab state. Each list is bounded
to six destinations and uses the existing unsaved-change navigation guard.
Recent saves bootstrap worship/bulletin timestamps through two body-free reads
(limit12 per table,60-second cache,15-second abort); Praise and saved Scripture
start tracking successful receipts when this feature is installed. Never infer
modifications from visits, draft input, failed saves or deletion notifications.

Reference editing cards use the available group width; read-only cards retain their compact grid. Title/URL fields stack below 600px of card content, use 1:2 columns from 600px, and include the group field in a third column from 900px. Labels, focus and save behavior remain unchanged.

Home recent views reserve six80px card slots (10px gaps) in the shared responsive grid, while destinations are present. Loading/empty states collapse to the notice height. Titles occupy one20px line (ellipsis with full title available on hover) and save time its own18px row only in recent edits; recent work centers its two-line text block vertically; switching between populated views must not move the module cards below. No routine footer explanation; read failures retain an inline retry in the selector row.

Praise/Scripture metadata popovers use their own content width, not viewport breakpoints: below400px one column; from400px two columns; Praise alone uses three columns from570px. Preserve labels, input order, focus and existing popup width.

Section editor item name/assignee and new type/name/add rows use the editor body content width: retain side-by-side controls from550px, stack below550px. Long item content stays on its separate row; labels, focus and input order remain unchanged. Viewport rules only position/size the floating panel.

Lyric block headers wrap the form/variation and action groups according to their actual available width, without the860px viewport column override. Keep lyrics on their separate row, DOM/tab order, labels, focus and disabled actions unchanged.

### Metadata validation alignment ·2026-10-22

Metadata grid items and their internal label/input tracks align to the start.
Validation hints grow below the relevant input without distributing spare height
into neighboring label/input gaps. Keep hints, focus outlines and container-width
3/2/1-column rules intact.


### Editor and home summary ·2026-10-23

Wide worship song rows allocate equal tracks to the title and form fields; narrow
rows retain the separate full-width form field. Medley unlink remains available.
Home edition summaries use the reader language/name sorting rule and compact
KJV/ASV names, both before and after summary loading. Canonical edition names,
source metadata and stored records remain unchanged.

### Cross-screen controls ·2026-10-23

Praise version headers share their title/review, management and measure tracks.
Reference edit cards keep the panel surface on hover so fields remain distinct.
Scripture chapter/copy controls share 35px height and visible neutral action
borders. Bulletin save uses the primary action surface; reload/refresh use
35px neutral actions. Preserve labels, keyboard focus and disabled states.
These rules do not affect output slides, printing or stored content.


### Praise input actions · 2026-10-23

Background, audio upload and save use equal 60×30px quiet outlined controls,
10px horizontal padding and the label type token. Audio/save omit redundant
icons; background retains only its small open/closed disclosure indicator.
File selection, save feedback and keyboard focus semantics remain unchanged.


### Inactive version block actions · 2026-10-23

Unselected versions of the current song retain their block move/copy/delete
buttons. Copy reads that version directly; mutations select the target version
through the existing draft-preserving path before acting, with identity checks.
Move boundaries use that version's form count. Linked other-song previews remain
read-only navigation. No automatic save or source data migration is introduced.

Unselected same-song versions also retain all three praise-type toggles
(찬송가/CCM/어린이). Each toggle carries its target version ID and updates only
that version without changing the active editor or its unsaved lyrics.


### Praise compact control alignment · 2026-10-23

Version classification pills use the 28px compact minimum height and 10px
horizontal padding. Review-complete actions use a 30×30px target with the
existing 16px icon; their status row accommodates that target. Form-add buttons
keep their 30px height and use the shared 5px icon/text gap.


### Praise empty-state actions · 2026-10-23

Empty active/inactive version actions use the same 30px editor button height,
10px horizontal padding and 5px icon gap as the populated form toolbar. Keep
metadata close controls at the shared 35px dialog size. Version-name prompts
and deletion confirmations remain native browser dialogs; cancellation must
retain drafts and perform no persistence writes.

### Popup actions and help alignment ·2026-10-23

Device-status refresh and unsaved-dialog secondary decisions use the shared
neutral action border/surface/hover rules; primary save, focus and disabled
states retain their semantics. Presenter help aligns to the toolbar trailing
edge beside its utility trigger, bounded by the actual toolbar width so narrow
editors do not clip the panel. No save, recovery, playback or output changes.

### Praise narrow and long content ·2026-10-23

Bound the form-add button group to its toolbar width, wrapping whole 30px
buttons instead of shrinking targets or overflowing the editor. Long lyrics
keep source line breaks and wrap within their editable/read-only cards. Version
comparison retains its existing horizontal scroll and 320px column minimum;
the desktop shell retains its existing minimum width on phone-size windows.
Metadata dialogs remain viewport-bounded with container-driven field columns.
Offline coverage: `tests/smoke_praise_narrow_content.py`, Chromium/WebKit,
390/600/768/1024/1440px and both themes; no operational data writes.

### Praise discard after failed save ·2026-10-24
“저장 안 함” reads the complete atomic praise snapshot before replacing the
selected song. A failed read or input/selection change during the read blocks
navigation and retains dirty input and the outstanding save request. Only a
successful unchanged read replaces the selected song, clears its pending retry,
and captures the clean baseline. Other songs and playback are untouched.


### Presenter input row density ·2026-10-24

Worship controller fields wrap by available width with 180px general field,
140px assignee, 144px linked version and 110px form preferred widths. Keep
song titles at their existing 140px minimum and allow whole controls to wrap
on narrow cards. Corporate prayer assignees stack only below361px of group
width. Expanded lyrics, announcements and multi-part scripture retain their
separate content rows. Values, tab order and atomic save behavior are unchanged.


### Utility input density ·2026-10-24

Supersedes earlier column thresholds: metadata uses two columns from340px of
content width and Praise three from520px. Reference title/URL use two columns
from440px, with group as a third from680px. Section name/assignee and add controls
remain side by side from420px. Background target/file/actions wrap by actual
panel width with170/220px preferred field widths, independent of viewport.
Keep narrow layouts, labels, focus, input order and draft/save semantics.
## Retired editor recovery/source entry points ·2026-10-24

The global temporary-draft recovery notice/button/dialog and the Worship source
editor are no longer mounted in the app. Keep private archived drafts and source
document/history data; no migration or deletion accompanies this UI retirement.
Silent draft capture, device handoff, failed-save input retention, exact-request
retry/conflict review and unsaved-navigation confirmation remain active.
Individual Worship fields remain the editing interface. Internal source/history
compatibility helpers are retained for existing save/import records.


### Editor action/disclosure consistency ·2026-10-24

Praise empty-state and form-add labels and Bulletin save/print/source-refresh
actions use text without decorative icons. Keep accessible names, targets and
actions. Bulletin optional monthly information starts collapsed in every design;
retain the existing per-document user disclosure-state map across content/layout
renders. Primary weekly fields, print content and stored records are unchanged.


### Disclosure preferences ·2026-10-24

Editor disclosures retain explicit open AND closed choices across rerenders,
leaving/returning to the screen, and same-tab refresh. Use the existing
project/session server-state store, not worship/Bulletin content or new browser
content storage. Per-item controls use service/item identity; Bulletin sections
use scope/document/section identity. Missing/malformed values preserve original
defaults. Disconnected startup keeps an in-memory fallback only until storage is
ready; existing state retry/conflict UI reports persistence failures.

Covers citation translations, manual lyrics, announcement headers/footers, item
settings, authoring/source/recovery panels, template inventories/guides, media
previews, Bible edition/source notes, presenter help, timing help/bulk input and
Bulletin property/help sections. Add/upload action menus, pairing dialogs and
conflict confirmations remain transient actions. Display preferences contain
only identities and booleans, never draft field values or media URLs.

### Worship sidebar child-name weight ·2026-10-24

Individual item names under worship outline sections use600 weight. Preserve
the12px size,16px line height, existing spacing, truncation and parent heading
weights. This sidebar rule does not change presenter output typography.

### Song form input help ·2026-10-24

Worship form fields reserve a right-hand help button. Its read-only popover uses
the actual normalizer for examples, distinguishes CB from C-B and preserves
unknown labels. Pointer activation must not blur/normalize unfinished input;
keyboard activation and Escape preserve selection and return to the input.
The help does not write worship data or re-render the editor.


### Section editor song-form row ·2026-10-24

The section-editor song-form wrapper, input and adjacent help button share the
existing 30px field height. Do not leave the compact wrapper at22px around a
30px input. Keep the existing field widths, wrapping, help behavior and focus.

### Preparation and timing field alignment ·2026-10-24

Preparation-editor song-form help shares the dense field height, as in section
editing. Timing rows retain their associated lyric/photo label above a wrapping
row of start-time input and stamp/nudge buttons. Align controls to each other,
not to the combined lyric/photo height; preserve labels, focus and timing values.

### Song-form help surface ·2026-10-24

The song-form help wrapper is layout-only: transparent with zero inset, including
when later workspace styles load. Keep the controller input underline and adjacent
help icon, without a second filled box. Retain the existing field geometry,
keyboard/pointer help behavior, selection and focus indicators.



### Input error and disabled states ·2026-10-24

Both aria-invalid=true and is-invalid retain warning text, background and border
under the shared field geometry rules. Error state owns the field border/ink
tokens; normal background excludes both error markers. Disabled selects keep
the shared not-allowed cursor rather than the ordinary pointer. Preserve focus
outlines, dimensions, input values and selection; adjacent wrappers stay neutral.

### Setlist archive metadata and period ·2026-10-24

Reserve 30px for the month selector arrow independently of the common input
inset. Keep leader metadata right-aligned, with a transparent resting input
and field surface on hover/keyboard focus. Editing, auto-save, draft retention
and focus outlines remain unchanged. Background archive and song-link loads
keep the focused leader input mounted. The deferred view updates when focus
leaves the archive or the operator changes the archive view.

### Select arrow clearance ·2026-10-24

Ordinary workspace selects use one shared arrow and a 30px trailing inset.
The common field padding consumes the same inset token so later specificity
cannot collapse text clearance. Version/type wrappers do not draw a second
arrow. Preserve native selection, labels, focus, disabled and error states.

### Praise leader defaults ·2026-10-24

New worship services start with a blank praise leader for every type/date.
Changing the date or alias never replaces the entered name. Existing saved
leaders and explicit blank values remain unchanged in worship and setlist views.

### Setlist leader save completion ·2026-10-24

Leader saves retain the attempted value and expected name after failure. Retry
resolves that attempt before saving newer input; equal server values acknowledge
a completed save without another write. Live saves replay only their own atomic
request identity. Other pending requests and genuine remote-name conflicts remain
blocked. Completion updates an open service only when its identity, leader fields
and local-draft state are unchanged. Newer/replaced archive drafts remain intact.


## Catalog score and audio previews ·2026-10-25

Praise record headers expose a quiet native disclosure for available score/audio
media, including linked comparison records. New-hymnal editions reuse the shared
verified score manifest; unified/other editions never borrow new-hymnal pages.
Pages open as normal image links for enlargement. Audio uses only that record's
version audio_set, native controls and preload=none; no automatic playback,
service music takeover, cue edits or inferred audio from another record. Existing
audio/timing summaries stay visible. Missing assets are stated plainly and failed
score loads offer an explicit retry.

Media controls do not select the surrounding version header or discard drafts.
Only one catalog preview plays at once. Same-record/source rerenders retain its
audio node/clock; closing the disclosure pauses it, and leaving/removing its record
releases it. Worship transport and saved lyrics, forms, timing and version names
remain untouched. The reader accepts the existing record/version view shape and
does not depend on UUID format or perform database reads/writes.


## Controller video position and input preview ·2026-10-25

Controller Media management displays the acknowledged output video's position,
finite duration and remaining time. A looping video labels the remaining time as
one repetition; unknown/infinite duration stays unknown and cannot be sought.
Position updates use the existing output heartbeat and do not change Remote's
command signature. Slider gestures retain their draft across heartbeat patches.
Seek uses the existing acknowledged, deduplicated video transport, bound to the
current output/session/frame/revision and a valid seekable interval. It preserves
paused/playing state and never controls music. Stale gestures fail without seeking.

Video asset inputs show one compact live control row above the fields, matching
the audio control rhythm. No separate video player or disclosure is rendered.
The row shares the current output's play/pause, position and remaining-time state
with Media management, and only enables for its service/element/source owner.
Other items remain in output-waiting state. Controller slide previews retain their
existing silent first-frame behavior; these controls do not start a second player.

Praise audio input rows share the actual serviceMusic audio clock and transport.
Automatic lyric/photo playback derives its service owner from the presenter when
ownerServiceId is unbound, and keeps the timing-group element owner. Time updates,
automatic slide changes and seeks update the input bar; pause/resume preserves the
same Audio instance and cue profile. Another service/element's bar stays disabled.
No lyrics, forms, media timings, URLs or worship settings are saved by these controls.

Retained HTML must refresh through the existing bounded runtime upgrade when
the media controls owner or its stylesheet is absent. No partial media UI startup
or separate dynamic loader is added.

## Worship display names · 2026-10-25

- 모든 예배 이름은 **명시적으로 저장한 별칭 → 예배 종류의 공식 명칭** 두 단계만 쓴다.
- 공통 진입점은 `serviceDisplayTypeName(service)`이다. 본체 목록·탭·프레젠터·송출 이름·Remote registry/snapshot은 이 값을 사용한다.
- 공식 명칭은 `serviceTypeDisplayName(typeId)`에서 가져온다. 지원하는 모든 예배 종류는 구체적인 공식 명칭을 가져야 한다(주일예배 [1부/2부/3부], 금요기도회, 어린이부 예배 등). 제목 필드가 비었다고 `예배`로 대체하지 않는다.
- 온세대 찬양예배·삼삼오오예배 등은 저장된 별칭일 때 우선한다. 날짜, 예전 title, source_ref의 세부 유형 이름으로 표시 이름을 추론하거나 덮어쓰지 않는다. 별칭을 비우면 공식 명칭으로 돌아간다.
- 예전 title/source_ref는 자료·템플릿 판단을 위해 보존한다. 표시 이름 수정으로 운영 데이터나 예배 유형·순서·자동 생성 규칙을 변경하지 않는다.
- 실제 예배 레코드를 아직 찾지 못한 상태의 `예배` 표시는 별개다. 정상적으로 로드된 지원 예배의 이름으로 쓰지 않는다.

## 부서 예배 표시 순서 ·2026-10-26

부서 유형을 나열하는 목록·선택창·설정·콘티는 유치부 → 어린이부 → 청소년부 →
청년부 순서다. 공통 serviceTypeSortOrder가 저장된 부서 sort_order보다 이 표시
규칙을 우선한다. 저장 데이터와 예배 내부 순서, 날짜·시각 정보는 변경하지 않는다.


## 미디어 자동 동작 용어 ·2026-10-26

자동 재생은 미디어 시작, 자동 넘김은 음원 시각에 따른 가사·사진 이동,
종료 후 다음 이동은 시작 영상의 종료 동작, 예약 전환은 지정 시각의 다음 이동을 뜻한다.
동기화 시작 버튼은 `음원 재생 · 자동 넘김`, 시각 입력과 요약은 `예약 전환 시각`/
`예약 전환`, 사진 타이밍은 `사진 자동 넘김`으로 표시한다.
기존 동작·저장 키·단축키·입력값과 포커스 계약은 변경하지 않는다.
동기화 음원의 준비·재생·일시정지·수동 해제·자동 넘김 대기는 송출 조작부에서
표시한다. 다른 예배의 음원, 암전, 실시간 말씀과 일치하지 않는 음원 타이밍을
자동 넘김 중으로 표시하지 않는다. 상태 변화로 미리보기와 이전·다음을 움직이지 않는다.

## Worship navigation names ·2026-10-27

App cards, sidebar, tabs, search and setlist headings display an explicitly
stored alias alone, otherwise the official type name. Type-group headings always
show the type, not an individual alias. A normal Sunday third remains
`주일예배 [3부]`; an explicit 온세대 찬양예배 alias displays `온세대 찬양예배`.
Friday/monthly services follow the same rule without a synthetic parenthesized
name. Titles, dates and template variants never invent an alias. Stored names,
classification/order, output naming and print content remain unchanged.
This supersedes the earlier `종류 (별명)` display request.

### Presenter media launcher during loading

Basic presenter hides the topbar media launcher as soon as the presenter module
is selected, including before the right rail has mounted. Focus view exposes
the topbar launcher. Rail mounting must not briefly reveal a duplicate launcher;
shared media controls and playback stay mounted.

In the stacked basic presenter, the live rail starts directly below the topbar.
The 16:9 preview fits the rail's actual height budget so the preview and both
navigation buttons stay fully visible and stationary while the utility area
scrolls, including in short windows.

Reference images are listed under the preview. The file name and the move-up,
move-down and remove actions stay in one row even when the preview is narrow.

An inline praise form leaves at least 120px for editable text in an editor
800px or wider, with the adjacent 28px help control in the same field slot.

## Source editor residue removal ·2026-10-28

The unmounted source panel/history/recovery renderers, their delegated UI events
and dedicated CSS are removed. Internal source serialization, archived history,
pending-draft protection, atomic saves and conflict review remain unchanged.
No stored drafts or production records are deleted.

### Praise classification editor · 2026-10-28

Existing hymn classification remains stored and available to catalog filters.
The lyric editor has no hymn/CCM classification toggle. New manual praise drafts
default to CCM independently of the active catalog filter; rendering an existing
record must not change its classification, lyrics, audio or worship references.

### Setlist archive card headings · 2026-10-28

Archive card titles use the same card-title size/weight and 1.4 line height
whether the heading opens a service or is plain text (missing/absent/unknown).
Long titles wrap inside their card, including unspaced text; they must not
shrink the font, clip the title, or overlap the next card. Existing navigation
and service data are unchanged.
### Presenter view names ·2026-10-28

The visible view controls are 슬라이드 보기 and 발표자 보기. The presenter
panel accessible name is 발표자 보기. Internal basic/focus values, state,
DOM retention and the existing toggle behavior are unchanged. Earlier dated
records may use the previous 기본 보기/집중 보기 labels.

### Shared offering input actions ·2026-10-28

Offering keeps the hymn/special/video choices and their existing transitions.
Its fields now share praise/media layout and the same action renderer as other
service inputs: background, audio or attachment, then one Save action. Separate
offering-only save/tool rows and duplicate button styling are retired. Service
rules, persistence, generated defaults and existing records are unchanged.


### Presenter order-entry completion ·2026-10-28
The sticky toolbar masks the scroll container's top inset; scrolling thumbnails
must not show through above it. Order entry starts collapsed when every defined
field has applied content and there is no pending draft. Completing Apply collapses
it; typing never does. Manual reopen/collapse is retained per service for this
session, without writing a shared server preference. Existing input parsing and
normalization at Apply remain the single path; original text is not normalized
during keystrokes.
### Shared output screen management ·2026-10-28

슬라이드 보기와 발표자 보기는 같은 송출 화면 관리 렌더러를 사용한다.
송출 시작/종료, 전체 화면, 항상 위, 암전, 투명을 한 영역에 모은다.
화면 감지와 미디어 관리는 별도 도구 영역에 남긴다. 화면 버튼은35px 높이,
10px 좌우 패딩,16px 아이콘,5px 아이콘 간격을 공유한다.
암전·투명은 상호 배타적이며 다시 누르면 현재 슬라이드로 복귀한다.
기존0번 이동은 항상 암전이다. 투명은 기존 믹서 출력의 설정된 크로마키
단색이며 실제 브라우저 창을 투명화하거나 다른 프로그램을 드러내지 않는다.
음원 자동 넘김은 기존 암전과 동일하게 멈추며 수동 복귀할 수 있다.

Remote도 같은 영역으로 정리하되50px 터치 크기를 유지한다. 종료는 기존
관리자 권한을 유지하며 확인 후 실행한다. 전체 화면 요청·항상 위는 지원되는
데스크톱 호스트에서만 활성화한다. 출력 종료는 원격 세션도 종료하며, 대기 중
PC로 원격 송출을 시작하는 별도 연결 수명 확장은 이 변경의 범위가 아니다.

## 항목 미디어 재생 조작부 ·2026-11-01

슬롯 기본 음원, 직접/DB 연결 음원, 영상, Keynote는 기존 재생·일시정지·정지·
시각·음량 컨트롤을 해당 슬라이드에 연결한다. Keynote는 장수와 재생·복구
조작부를 썸네일 바로 위에 두고, 대기·송출 상태 모두 썸네일 행의 전체 폭을
사용한다. 파일 교체와 내용/타이밍 편집은 위쪽 편집 영역에 둔다. 좁은
폭에서는 슬라이드 옆 조작부가 위로 흐른다. 정지 버튼은 네모 아이콘과
`정지` 문구를 함께 쓴다.
Keynote 참고 화면의 제목은 헤더에서 직접 편집한다. 자료 교체와 원본
다운로드는 같은 자료 관리 메뉴에 두며, 원본 공개 저장 안내는 파일 선택에 붙인다.
지원하지 않는 재생 동작을 새로 만들거나 이미지에 재생 버튼을 붙이지 않는다.

기존 노드를 한 번 배치하고 증분 갱신의 비교 대상도 같은 구조로 만든다.
레이아웃/예배 이동/새로 그리기로 Audio·영상·Keynote 재생을 시작하거나
정지하지 않으며 source, 소유 예배/엘리먼트, 현재 시각, 초안과 포커스를 유지한다.
상단 미디어 관리는 전역 도구로 남기고 항목 조작부를 중복 렌더링하지 않는다.

자율기도는 저장된 날짜별 예외가 아닌 기존 slot/예배 종류의 의미로 판정한다.
`prayer.meeting.free`, `free_prayer`, 명시 자율기도와 새벽예배의 `response.prayer`를
순서·제목·화면에서 `자율기도`로 표시한다. 새벽의 말씀 전 기도와 금요의 결단기도는
바꾸지 않는다. 음원 표시명만 `<예배명> 자율기도 음원`으로 정한다. 저장 원본,
파일명, URL, 제목 본문과 typed slot identity를 자동 재작성하지 않는다.

다가오는 예배 사이드바는 별명을 먼저 표시하고 다른 기본 이름은 괄호 안에 표시한다. 외부 예배 유형은 이 바로가기에서 제외하며 전체 예배의 기타 예배에서 조회한다.

## Compact catalog edition controls ·2026-11-04

Single-edition lyric headers do not reserve the four shared tracks used by the
multi-edition comparison. When the native heading has no content, collapsed
score/audio disclosure and version-management buttons share one compact row.
Opening media expands naturally and keeps actions reachable. Saved audio summaries
keep their own non-overlapping row. Multi-edition row
alignment and explicit metadata remain intact. Same-song edition selectors use
an inline label/control beside the form toolbar on wide screens and stack on
narrow screens. Source values, selection, draft inputs and playback ownership
are unchanged; this is CSS layout only.


## Consistent counts and reviewed duplicate navigation ·2026-11-05

Home Praise counts the same selectable explicit same_song groups as the complete
Praise list, excluding only valid retiredInto sources. The count retains this grouping basis without an extra explanatory label on the home card. Native counting uses the
existing catalogue's ID/relation metadata, never a second lyric/audio payload
fetch. Category filters still show their own subset. Service/Section/Element/Slide
UI labels read 예배/섹션/항목/슬라이드. Default empty setlist reasons use concise
copy and keep words together; authored reasons and stored source text stay intact.

A reviewed duplicate can carry source_ref.navigation_duplicate_of. Upcoming/home and global search
projections hide it only when its target exists, date/Friday-monthly family,
nonempty alias and effective time range match; missing/changed targets fail open.
Both IDs and all history/data remain available in the ordinary archive. This is
independent of no_gathering and replacement navigation. Monthly auto-generation
also recognizes an already saved Friday with the exact target alias and ordinary
monthly time range, preventing that duplicate creation path. Other times, names
and service types remain separate. For a scheduled monthly Friday, manual creation
with the monthly alias resolves to the monthly type before saving. The form
rejects a second monthly service on the same date if one is already loaded.

## Presenter worship card and order scrolling · 2026-11-08

In the presenter left sidebar, the search field and selected worship summary
(name, date, status, output button and remote code) stay outside the order list's
scroll viewport. Only the current order rail scrolls, and search results have
a separate bounded viewport. Short orders keep their normal row heights and
gaps at the top of the rail. Chromium/WebKit checks at 600px and 900px cover
compact short orders and fixed summaries while long orders scroll.

### 설치 앱의 상단 도구

Mac과 Windows 설치 앱은 왼쪽 탐색 6개와 오른쪽 기본 도구 6개를 같은 순서로 상단에 배치한다.
오른쪽의 테마·저장·원격 조작·접속 현황 뒤에 업데이트와 방송을 둔다.
macOS 메뉴 막대에서도 두 명령을 사용할 수 있다. 업데이트는 기존 확인과
편집·송출 중 설치 차단을 사용한다. 방송 버튼은 방송 창을 열며 송출은
그 창의 기존 별도 조작으로 시작한다. 두 버튼은 데스크톱 브리지가 해당 명령을 제공할 때 표시한다.
설치 앱 UI와 동작의 변경은 Mac과 Windows에 같은 버전으로 제공하고, 두 플랫폼에서 검증한다.
내부용 설치 앱의 업데이트 안내는 파일 확인과 설치 화면 열기를 구분한다.
업데이트 기능이 꺼진 앱은 현재 상태를 안내한다.
업데이트 다운로드 중에는 업데이트 버튼 옆에 진행률(%)을 계속 표시하고, 버튼의 이름과 설명도
같은 진행률로 바꾼다. 다운로드가 끝나거나 실패하면 원래 아이콘과 이름으로 돌아간다. 확인 창이 떠
있거나 송출 중이어도 진행률 표시는 계속 갱신한다.

### 알림창 크기와 위치 ·2026-11-19

오른쪽 패널이 열려 있는 화면(송출 모듈 포함)에서는 알림창이 그 패널의 열과 너비를 따른다.
패널 가장자리에서 `--s3`만큼 안쪽으로 맞추고, 패널이 없는 모듈은 기존의 360px 떠 있는 크기를 유지한다.

## Compact home overview ·2026-11-09

Home places all five module cards before the recent-work/recent-edit switch and
list in DOM and visual order. Switching recent views must not move the overview,
including empty states and narrow widths. Keep the existing history, confirmed-save
receipts, navigation and persistence behavior.

The service count uses the short label 이번 주. Bulletin, Praise and Scripture
counts retain their existing units and counting rules without duplicate explanatory
labels. Normal Praise capability lists and Scripture edition-name lists are omitted
from overview cards; loading, error and retry states remain visible. Recent empty
states read 최근 작업이 없습니다 / 최근 수정이 없습니다. The home wordmark retains its approved Ministry Index subtitle.

## Save-conflict and presence actions · 2026-11-09

Open native/ARIA modal dialogs own their actions: Ctrl/Cmd+S must not save the
editor behind them, and dialog key/pointer interaction must not request music
resume. Normal editor save shortcuts, IME guards and output controls are unchanged.

Worship conflict review distinguishes loading, reviewed server content, unresolved
prior save, deletion and read failure. Initial focus is the non-writing return
action. The exact draft archive/revision checks remain mandatory. While a choice
is archiving/adopting, disable competing choices/close and defer Escape. An
outdated review disables adoption until an explicit reread; failed reads retain
the input and return action. Text actions use the standard 35px control rhythm.

Presence refresh exposes loading and disables duplicate clicks. Code-entry
expansion is accessible; PIN verification blocks competing code toggles. Connection
name save status is separate from heartbeat status, preserves later typing and
provides retry after failure. Enter/blur of the same pending name coalesces; server
refresh must not replace an unsaved name. Closing restores focus to the launcher.
No worship, permission, PIN-validation or remote command semantics change.

## Stable suggestions and inline structure controls · 2026-11-28

Song recommendations open as an anchored overlay below the title field. Showing,
replacing or clearing recommendations must not change the field width, height,
radius or its row geometry. A bold command with no selected text keeps the value,
caret and input history unchanged; raw `****` markers are never inserted.

The former full-screen section editor is retired. Section order and element
move/delete actions live in the controller beside their target. Empty order rows
scroll to their inline control instead of opening a dialog, and legacy entry
points remain inert. These controls keep the existing atomic save, confirmation,
template suppression and undo behavior.
- 예배 좌측 섹션 화살표는 이동할 섹션과 이웃 섹션 이름 및 방향을 확인한 뒤 적용한다. 다른 예배이거나 항목 ID가 맞지 않으면 이동하지 않는다. 화면 배열 위치 대신 최신 섹션 ID로 숨은 항목까지 함께 옮긴다.
- 예배 좌측 순서에서 사용자가 섹션 단위로 이동한 순서는 해당 예배의 명시적 override다. 템플릿 예배를 다시 열거나 새로고침해도 기본 템플릿 순서로 되돌리지 않으며, 다른 날짜의 예배·기본 템플릿에는 전파하지 않는다.
- 열린 Mindex 탭은 서로 독립된 작업 화면이다. 다른 탭으로 이동할 때 현재 탭의 미저장 편집값, 선택, 목록·본문·우측 패널 스크롤과 입력 포커스·caret을 메모리에 보존하고, 돌아오면 저장이나 실제 송출 상태를 바꾸지 않은 채 복원한다. 탭 전환 자체는 저장·폐기를 강요하지 않는다.
- 가사 풀스크린 하단의 송폼 표시는 전체 순서를 반복하지 않고 현재 구간 토큰 하나만 표시한다. 이 표시는 presentation-only이며 저장 송폼, 슬라이드 순서, 음원 cue·자동 넘김에는 관여하지 않는다.
- 송출 중 현재 장이 한 칸 밀려도 표시 내용이 같으면 기존 프레임을 유지한다. 같은 장의 역본, 성구 주소, 설교 부제 또는 담당자처럼 화면에 표시되는 정보가 바뀌면 프레임을 갱신한다.
- 보드와 우측 패널을 함께 갱신하는 경로에서는 우측 미리보기를 한 번 갱신한다. 썸네일 조작 중 보드 갱신을 미루더라도 송출 상태는 우측 패널에 바로 표시한다.
- 닫을 수 있는 활성 탭은 마우스 hover 없이도 닫기 버튼을 표시한다. 탭 이름은 닫기 영역을 비워 두며, 탭 이동·저장 확인·복원 순서는 기존과 같다.
- 미저장 탭을 닫으려고 불러오는 중 다른 탭을 선택하면 진행 중인 닫기는 취소한다. 마지막에 선택한 탭에만 초안·포커스 복원을 적용한다.
- 탭을 연속해서 전환할 때 느리게 완료된 이전 경로는 화면과 포커스, 새 경로의 로딩 상태를 변경하지 않는다.
## 풀스크린 광고 하위 항목

광고에서 `- `로 시작하는 줄은 원래 표시와 강조를 유지하고 본문 글자 크기의
80%로 표시한다. 메인 줄에서 하위 항목으로 넘어갈 때만 간격을 조금 더 둔다.
미리보기와 송출은 같은 크기로 계산하고 다음 장으로 이어지는 하위 항목에도 적용한다.
풀스크린 광고 하단 안내는 아래쪽에 고정하고 실제 사용 높이만 확보한다.
다음 번호 항목 전체가 남은 본문 영역에 들어가지 않을 때만 다음 장으로 넘긴다.

## 주보 성경 본문 연동

예배가 성경 주소 여러 개를 저장하면 주보의 성경봉독과 설교 본문 표시에
전체 주소를 순서대로 표시하고 `; `로 구분한다. 단일 주소와 발행본의
보존 규칙은 같은 경로에서 적용한다.

### Repeated workspace renders

Keep mounted tabs and the connection icon when their rendered state is unchanged.
Save state must still capture drafts and reflect the active module. Catalog sorting
uses the representative display title with the same hymn numbering and tie rules.
Build the relationship picker when its details open, preserving selection on reopen.
Measure synchronous work separately from painted output with
`python3 tests/benchmark_presenter_output.py --workspace` (1,400 synthetic songs,
300 slides, eight tabs, warm median). This is a diagnostic, not a timing gate.

### 주보 첫 조회와 부서 전환

주보 저장본과 목록의 부서에 해당하는 공통 양식은 병렬로 읽는다. 월 설정은 저장본을 읽은 뒤 반영한다. 공통 양식은 최신 연결 원본의 부서 키가 일치할 때만 사용하며 키가 다르면 올바른 양식을 다시 읽는다. 이전 화면의 응답이나 오류는 현재 화면에 적용하지 않는다.

한 주보 편집기 안에서 최근 세 가지 예배 ID·일정 월·위원 월 조합의 원본과 리비전을 보관한다. 다시 열 때마다 서버에 변경 여부를 확인하며 서버 응답이 누락되면 실패로 처리한다. 로컬 초안과 저장 절차는 기존대로 유지한다.

### 화면 복귀와 찬양 콘티 갱신

창 활성화·온라인 복구·탭 표시가 연달아 발생하면 현재 화면 진입 조회를 한 번만 예약한다. 별도 변경 알림, 예배 설정 동기화, 송출 중 변경 안내와 주기적 확인은 유지한다. 홈은 찬양 수와 성경 역본 수가 도착하는 대로 각각 표시하고 두 요청이 끝난 뒤 같은 화면을 다시 그리지 않는다. 이번 주 집계와 다음 예배 선택은 같은 목록을 사용하며 휴회는 제외한다.

찬양 콘티의 예배·가져오기 원본·후보 변경 확인은 동시에 최대 세 요청까지 진행한다. 변경이 없으면 전체 목록을 재구성하지 않는다. 후보가 이동하면 이전 원본과 새 원본을 모두 갱신한다. 변경 본문을 받은 뒤 리비전을 다시 확인하고 편집·이동 중인 화면에는 덮어쓰지 않는다. 실패해도 이미 시작한 조회가 모두 끝날 때까지 중복 갱신을 막는다.

찬양 콘티는 전체 이력을 주별로 한 번씩 분류한 뒤 연·월 범위 안의 곡만 검색한다. 연도 선택 목록과 한 주의 온세대·휴회 판단에는 전체 기간을 사용한다. 날짜가 잘못된 기록은 주별 목록에 넣지 않는다. 예배별 바로가기와 카드 목록은 같은 정렬 결과를 공유한다.

### 예배 곡 검색과 전체 검색

예배 곡 추천은 동일한 입력과 동일한 미디어 조건에서 기존 결과를 먼저 사용한다. 입력 유형·악보 상태·연결 판본·예배·검색 제한이 다르면 별도로 조회한다. 곡 목록을 교체하거나 편집해 검색 캐시를 비우면 추천용 제목·별칭 색인도 버린다. 사이드바는 렌더마다 독립 색인을 사용하고 저장 직전의 곡 확인은 추천 캐시에 의존하지 않는다.

전체 검색에서 모든 단어가 한 필드에 맞으면 해당 필드의 점수를 우선한다. 한 필드에 모두 맞지 않을 때만 제목과 아티스트 등 여러 필드의 단어별 최고 점수를 결합한다. 첫 소절 일부만 일치하면 기존처럼 자동 확정하지 않는다.

연결 찬양 본문을 이미 받은 경우에는 리비전과 내용이 모두 같을 때만 기존 카탈로그를 그대로 사용한다. 같은 리비전에서 곡 간 관계가 달라져도 받은 결과를 반영하며 이전 리비전으로 되돌리지 않는다.

### 2026-12-14 · Local render work
- Measure all controller thumbnail rows before changing background elements. A repeat with unchanged geometry must not write attributes or change children. Keep slide order and output untouched.
- Batch form textarea auto-height reads between the reset and final height writes. Preserve nested scroll positions and the single-field input path.
- Reuse plain Lucide SVGs only within one hydration pass, cloning each instance. Custom classes and accessibility attributes stay local to their placeholder.
- Bulletin change guards serialize the same snapshot fields synchronously. History, recovery, and asynchronous handoff retain detached copies.

### 2026-12-14 · 예배 목록·검색
- 최근 예배는 이번 주 일요일부터 다음 주 토요일까지 겹치는 실제 예배만 정렬한다. 연간 반복·기간 예배, 같은 날의 시간과 부서 순서, 명시적으로 연결된 중복 예배의 표시 규칙은 유지한다.
- 날짜·유형 색인은 검색 한 번에만 공유한다. 같은 날짜의 교회력은 첫 행을 쓰며 다시 읽으면 통합 검색 결과를 무효화한다. 순서와 고정 항목의 제목·라벨은 제자리에서 수정한 경우에도 다음 검색에 반영한다.
- 사이드바는 실시간 갱신 스크립트가 로드되기 전에도 서울 날짜를 계산한다. 포매터만 재사용하고 오늘 날짜는 그릴 때 한 번, 이후 자정·복귀 시 다시 확인한다.

### 2026-12-14 · 장시간 예배 화면
- 지연 표시 구역은 한 번의 관찰 알림마다 슬라이드를 한 번만 분류한다. 교체 전 위치를 읽고 화면 위쪽 구역들의 높이 차이를 한 번에 보정한다. 새 구역에만 선택 표시와 아이콘을 적용하며 우측 미리보기는 유지한다.
- 보드를 다시 연결하거나 마지막 대기 구역을 채우거나 화면에서 제거하면 이전 스크롤 핸들러와 관찰을 해제한다. 뒤늦은 알림은 새 보드를 변경할 수 없다.
- 숨긴 창의 부서 갱신 차단 여부와 오늘 날짜 표시는 DOM 조회를 생략한다. 창 복귀 시 서울 날짜를 다시 반영하고 송출의 실시간 동기화는 유지한다.

단일 찬양 판본에서 제목 없이 검토 상태만 있으면 접힌 악보·음원과 관리 버튼을 같은 줄에 둔다. 좁으면 줄바꿈하고 펼친 자료와 저장 음원 요약은 각각 전체 폭을 쓴다.

### 2026-12-19 · 찬양 송폼 삭제

편집기에서 번호가 1부터 이어지는 같은 종류의 송폼을 삭제하면 뒤 번호를 당긴다. 같은 번호의 다른 변형이 남으면 그 번호를 유지한다. 불러올 때의 의도적 결번, 남은 행의 ID와 가사, 다른 종류의 송폼은 유지한다.
