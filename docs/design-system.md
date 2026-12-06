# MINDEX Design System

This document is the stable UI design grammar for the app shell. It complements
`docs/ui-contracts.md`: this file owns reusable design tokens and migration
rules, while `docs/ui-contracts.md` owns screen-level behavior contracts.

## Runtime Owner

`mindex.design-tokens.js` owns the small set of app UI tokens that need to be
shared by multiple screens without turning `app.js` into a styling glossary.
It loads after `mindex.constants.js` and before `mindex.presenter.js`/`app.js`.

Mindex owns its design tokens locally. Workspace EX-series tokens and
`tools/check_ex_shell.py` do not govern this product. Existing numeric values
may remain where they serve the workflow, but future changes are judged by
ministry operations, live presenter reliability, accessibility, and internal
consistency rather than cross-product parity.

Keep presenter output typography and layout rules in `mindex.presenter.js` and
`styles.presenter-output.css`. The design-token file is for the controller app
shell, navigation, buttons, labels, and shared UI copy.

## Token Rules

- Use the current `5px` rhythm for shell spacing and `10px` steps for larger UI spacing.
- Use the local typography ladder before adding a new one-off size:
  `12/600` labels, `12/500` metadata, `14/600` rows and controls,
  `16/700` compact titles, `22/700` page titles.
- Controller badges, taxonomy metadata, setlist hymn numbers and song details use
  the 12px metadata token; do not shrink these with percentage/em font sizes.
  Source-panel labels use 12px / 600; auth and live scripture values use 14px / 600.
- Use established icon sizes before adding local values: 14px helper, 16px normal,
  20px large. Navigation rail and tab-bar controls both use 16px.
- Use the established 1.5 stroke for Lucide controls. Scope icon defaults to `.lucide`,
  never all SVGs; document previews and illustrations own their dimensions.
- Size both Lucide placeholders and rendered SVGs when styling an icon control.
- Use established button sizes: 40px topbar, 35px icon, 30px dense, 28px compact.
- Do not add accent color to neutral shell controls. Accent is for selected
  state, primary creation actions, or explicit attention.

## Button Grammar

- Sidebar and ambient utility actions should be icon-only with an accessible
  `aria-label`.
- Use text labels only when the command is primary, destructive, or ambiguous
  without text.
- Primary creation buttons may use accent fill; repeated inline add controls
  should stay visually quiet.
- Danger buttons must remain visually distinct from primary actions.
- Worship outline edit and section-order controls share the dense `30px` target,
  neutral field surface, visible `1px` stroke, stronger neutral hover and the
  standard `2px` accent keyboard focus. Disabled boundary arrows become quiet
  without removing their reserved space, so section labels do not shift.
- On the worship slide board, save, move, and delete share one right-aligned
  item group. The section's add action and the sidebar editor's save action use the same 30px square target and
  16px icon. Named tools such as citation translations and file selection use
  the same height, border, and corners, with room for their labels. Save status
  sits next to the save control and keeps its live announcement and retry state.

## Service Navigation Copy

- The root page tab label is `홈`; it names the location while the wordmark names
  the product. The internal route remains `home`.
- Home tab default: five-module overview of worship, bulletins, Praise, Scripture and operations; detail/editor work stays in its module; full week board remains an explicit `최근 예배` destination.
- Module rail defaults: show each module’s centered verse landing and its module name.
  Worship’s weekly board (`최근 예배`) opens explicitly from the sidebar.
- The weekly board groups this week and next week. Worship sidebar lists use
  `공예배`, `부서 예배` and `기타 예배`; preserve their existing classification.
- Template surfaces should not appear as ordinary default navigation unless
  the user is explicitly managing templates.

## Migration Rule

Do not split `styles.css` or mechanically move large UI blocks without smoke or
visual coverage. The safe sequence is:

1. Document the rule.
2. Add or reuse a token in `mindex.design-tokens.js`.
3. Replace narrow repeated literals.
4. Add smoke coverage if behavior can regress.
5. Only then extract larger CSS or JS modules.

## Feedback rail and file controls · 2026-11-27

- Toasts, deferred web-update notices and server-storage failures share one
  bottom feedback rail. Concurrent messages stack instead of occupying the same
  fixed coordinates. The rail follows the existing right-panel column and keeps
  retry/close controls interactive; normal content and output surfaces are unchanged.
- File inputs that are part of an app-managed toolbar use a stable Korean action
  label plus the selected filename. Keep the native input for keyboard and OS
  picker behavior, but do not expose platform-dependent English selector copy in
  the Mindex chrome.
- Bulletin logo and cover-art pickers use the same 35px managed control. Their
  native inputs, selected filenames, image validation and template persistence
  remain unchanged.
- The phone Remote keeps its fixed slide stepper, but reserves enough bottom and
  scroll padding for the disconnect action to clear the stepper and device safe
  area at 320px and wider.


## Semantic surfaces · 2026-10-17

The controller uses three opaque neutral surfaces in both themes: canvas
(`--ui-surface-canvas`), panel (`--ui-surface-panel`), editable field
(`--ui-surface-field`). Sidebar/chrome/cards share panel; nested grouping uses
spacing or a separator, not another shade. Legacy bg/panel/panel-2 aliases map
to these roles. Do not add percentage mixtures for routine neutral surfaces.
Hover may use field; selection uses accent-soft, a semantic state rather than
a fourth neutral depth. Editable inputs keep the same surface on every module.

Accent marks selection/current location, actionable links, primary execution
and active playback. Routine headings, counts, group labels, upcoming dates,
ready-but-idle statuses and auxiliary upload buttons stay neutral. Incomplete
or invalid input uses warning; failed/destructive work uses danger; confirmed
success uses success. Text and explicit labels remain alongside status colors.
Focus uses a visible accent outline. Placeholder ink is solid secondary text.

Persistent save labels and in-progress feedback use neutral text. The calendar
uses the success palette for its brief saved confirmation. Failed saves use
danger. The bulletin print control uses primary ink over its accent tint in
both rest and hover states. The tab lane uses a local separator so strengthening
the tabs does not draw a rule across the presenter output rail.

Incomplete `입력 필요` guidance is warning-colored text, not a filled pill. It
keeps its semantic warning color without adding a background, border radius or
horizontal padding inside the outline.

Slide artwork/chromakey/preview content, presenter-output stylesheet and printed
bulletin styling are excluded. Do not derive output colors from these UI roles.


## Control rhythm and feedback ·2026-10-17

Prefer multiples of5 for spacing/control dimensions, then even values. Keep
justified values such as1px borders,14/16px icons and the typography ladder.
Text utility controls have10px horizontal inset and5px icon gaps; bare DB links
and square icon targets retain their distinct roles. Neutral utility buttons
use transparent rest/field hover rather than an invisible panel-on-panel box.
Primary buttons retain accent colors and gain an inset hover ring; warnings,
keyboard focus and disabled feedback remain explicit.
Live scripture uses12px outer inset (aligned with controller controls),10px inner padding, a20px heading/checkbox line,10px
heading-to-input gap and35px input. The previous28px checkbox row added invisible
vertical centering space above the heading. Controller toolbar/panel controls
also use35px. Output artwork and bulletin print rules are outside this cleanup.


## Disclosure headers ·2026-10-18

Worship authoring panel headers and per-item settings summaries use the field
surface on hover and a2px inset accent outline for keyboard focus. Apply these
to the actual summary, not its details body; native Enter/Space toggling stays.
Per-item summary metadata is plain text with5px gaps, without panel-colored
pills or their horizontal padding. Preserve truncation and warning semantics.

## Device-status control · 2026-10-18

The icon-only device-status button inherits the standard topbar hit target;
remove obsolete text-button width/padding overrides. Both the Lucide placeholder
and rendered SVG reserve a centered 16px box. The global playback smoke checks
this at desktop and mobile widths and is included in the offline release gate.

## Unified editor fields ·2026-10-19

Single-line text, date/month, number and selection fields share 35px height,
10px horizontal inset, 5px radius and14px/600 type. Dense worship rows, section
editors and praise block controls use30px through --ui-field-height. Selects
reserve25px for the same chevron across engines; native selection behavior stays.
Textareas retain content sizing/resizing and their lyrics typography, with10px
insets and no border that would invalidate scrollHeight autosizing. Native
checkbox/radio/range retain their hit targets and use the accent; file pickers
retain filename and native selection. Search/transport geometry is excluded.
Warnings, disabled and keyboard focus stay explicit. Section template actions
use outlined neutral buttons with a plus,35px target and10px gaps; item-add
buttons align to their30px editor row. Screen-only; no output/print changes.


## Recognizable sidebar controls · 2026-10-19

Praise and Scripture filter buttons retain a neutral field surface, visible
border and 5px inset at rest. Selection uses accent fill/border; hover changes
the surface without losing selection, and keyboard focus has a separate outline.
Do not apply the bare DB-link style to filters. Keep Praise 3-by-2 and Scripture
4-column grouping. Presenter sidebar context uses a neutral bordered surface;
its left text column stacks title, date, then temporal status. The icon-only
35px launch control sits vertically centered against the whole text column,
with its existing start/stop tooltip and accessible name. Stop remains
danger-colored. This is appearance only: output lifecycle/data stay unchanged.

Sidebar summary hierarchy: keep the 16/700 title, 12/500 date and 12/500 neutral
temporal status. Today retains a 12/600 accent label in the same third row;
status changes never move or resize the launch control.

Reference view/editor and background-management card utilities use a neutral
field surface with a visible border at rest, stronger hover and 5px action gaps.
Keep existing target sizes, danger/disabled semantics and focus outlines.
Scope this to those card toolbars; navigation links and output are unchanged.

Reference group tools, version management and lyric block tools follow the same
card-utility surface/border/hover rule. Do not dim entire lyric toolbars; only
disabled controls are muted. Version deletion remains danger-colored at rest.
Selectable version/linked lyric cards use the shared 2px accent focus outline,
while preserving whole-card selection and all existing action handlers.

Song timing and draft-handoff dialogs share the neutral utility button
surface/border/hover rule for secondary actions. Timing save uses the existing
primary style; preserve its disabled/busy handling, hover ring and focus outline.
This is dialog chrome only; timing, playback and persistence logic are unchanged.


## Presenter popup rhythm ·2026-10-21

Reference insertion menu commands use the dense30px tier,10px horizontal
insets,600 weight and16px/1.5 icons, including native file-picker labels.
Help popups use16/700 headings,12/600 shortcut labels and5/10px spacing.
Music popup transport retains its30px tier with10px insets and600 weight;
selected, pending, disabled and keyboard-focus states retain their semantics.


## Recovery and timing dialogs ·2026-10-21

Draft handoff uses the shared panel/ink/line tokens,5px radius,20px
padding and10px wrapped action gaps. Do not use undefined border/text aliases.
Timing and server conflict dialogs share the same radius and border-box sizing.
Draft restore, conflict decisions and playback semantics are unchanged.

## Remote utility icon ·2026-10-22

The topbar remote control uses the pinned Lucide smartphone icon and shared
icon-btn sizing, padding and stroke. It sits after the theme control and before
Broadcast, update, and device status. Preserve the 원격 조작 tooltip and accessible label; hydrate the dynamic
button immediately so initial load does not depend on a later view render.

## Remote controls ·2026-10-22

Remote dialog close uses Lucide X with shared icon-btn dimensions; dialog radius
is5px, padding20px and gaps follow5/10px rhythm. Phone navigation uses20px
Lucide arrows; audio and blackout controls use16px/1.5 icons alongside labels.
Preserve50px phone buttons and70px navigation targets. Insets are10px with5px
icon gaps; the three audio controls use5px horizontal insets at360px and below
to retain readable labels. Blackout updates both its icon and text.

## Remote concise copy ·2026-10-23

The personal remote page omits repeated code instructions, target-PC footer and
normal wake-lock narration. Keep actionable connection/error feedback and
wake-lock failure/retry visible. Installation help stays collapsed and brief.
Empty status regions occupy no space; phone touch target sizes are unchanged.

## Remote identity ·2026-10-23

Use one compact Mindex Remote heading with the existing mindex-cross.svg mark
(20×25px) in the shared accent color. Avoid repeated wordmarks or explanatory
subtitles; status text only appears when present.

## Connection status dialog ·2026-10-27

The connection-status dialog shares the Remote dialog shell: token radius (`--r`),
20px insets at desktop and phone widths, card-title size/weight, and a non-wrapping
header with 10px gap and 20px bottom margin. Close and refresh retain the standard
35px icon target with 16px/1.5 Lucide icons. Code actions use neutral 35px buttons,
5px corners and 14px/600 text. The PIN and device name use the shared field
size and focus treatment. Presence and refresh behavior are unchanged.

## Default webfont ·2026-11-03

The app shell, Remote and default presenter text use self-hosted Paperlogy
WOFF2 faces (100–900). Face URLs contain their SHA256 prefix and never use
`local()`, so an installed font cannot silently select another version. Both
controller and output preloads reference these exact same files. The pinned official WOFF2 faces cover all 11,172 modern Hangul syllables.
Existing Pretendard/Freesentation fallback remains available for other characters
Paperlogy does not include. Explicit service artwork, scripture reading and
bulletin font choices retain their own typography. Font loading still invalidates
presenter fitting; lyrics, forms, timing and operational data are unchanged.
School computers need no font installation; the app must finish loading its
font files before use. This is browser verification, not school-device proof.

### Scope correction ·2026-11-03

Paperlogy is now an explicit preview/output exception only for union service
99df9e1b-1716-41fb-9ea0-f5ca4c99ee45. The app/Remote UI and other services
retain their existing default fonts; vendored Paperlogy faces remain available
without local installation for that service. This supersedes the global default
paragraph above and does not change authored service/bulletin/reading typefaces.


## Broadcast and preparation controls · 2026-11-09

The broadcast window and its sanctuary popup share the bundled Pretendard UI
font, 5px control radius, 35px standard button height and 14px/600 controls.
The sanctuary canvas remains square at the edges. Home recent-view tabs keep
the same 14px/600 type in both states. Keynote's utility disclosure uses a
30px target, 5px radius, 12px/600 label and visible keyboard focus.


## Controller toolbar · 2026-11-10

View and scale share a 35px outlined group, 28px segments, 5px radius,
12px/600 text, neutral hover, accent-soft selection and inset keyboard focus.
Toolbar command icons use the 16px/1.5 tokens. The radio icon beside live
scripture is a decorative 14px helper, with the same stroke. BGM and Help use
the shared neutral hover and inset focus. Desktop icon-only shortcuts use the
same accessible name and tooltip for YouTube broadcast and update checking.

Web tab icons use the same approved Dawn PNG artwork as the native icon. Main and Remote reference assets/favicon-dawn.png so browsers refresh the tab icon after the earlier SVG path.

Safari fallback ICO and Apple touch icons also use dedicated Dawn paths (assets/favicon-dawn.ico and assets/apple-touch-icon-dawn.png), preserving the approved artwork byte-for-byte. Changing only query parameters is insufficient for browsers that retain icon associations by path.

## Whole-app button audit · 2026-11-13

Generic `.btn` text controls use 12px/600, 10px horizontal inset and 5px
icon gap with the shared 5px radius. The former 12px/500 and 15px/10px
insets/gap were stale defaults. Keep explicit 40px topbar, 35px ordinary,
30px dense and 28px compact targets. Output artwork, 50/70px Remote targets,
media transport and document controls retain their role-specific geometry.

## Global shell foundation · 2026-11-25

The app shell exposes one control ladder (`35/30/28px`) and one feedback-notice
grammar. Status notices use the shared 5px radius, panel surface, line, soft
shadow, 12/600 type and 10×15px inset in both themes; update/output behavior is
unchanged. Dialogs use a 20px outer inset and 10px internal rhythm. Floating
editor panels have a visible 1px boundary, while repeated editor rows use quiet
separators instead of nested card backgrounds. File and secondary controls keep
their existing native behavior but use the same surface, type and focus grammar.

This foundation applies only to app chrome. Presenter output, artwork and
bulletin print remain independently authored surfaces.

The refinement pass keeps role-specific sizes but gives interactive shell
controls one 5px icon/text gap, a 120ms color/surface transition and an immediate
reduced-motion fallback. Form and presenter help popovers share a 15px inset,
5px radius, panel surface, border, shadow and 12px label type. Their anchors and
content remain contextual; this rule only removes visual drift between modules.

The shell uses an inset keyboard focus outline on topbar actions and tab close
controls. Tab close uses the compact 28px target and reserves label space
before hover or keyboard focus.

## Christmas shell · 2026-11-29

탭이 없는 영역은 밝은/어두운 테마 모두 작업 캔버스보다 한 단계 어둡게 둔다.
열린 탭의 선택·포커스와 양쪽 도구 영역의 기존 표시는 보존한다.

2026-11-29부터 2027-01-05까지 한국 날짜로 시작 화면과 홈 버튼의 십자가
로고에 성탄 색을 적용한다. 컨트롤러 배경에만 CSS 레이어 하나를 36초 주기로
이동시킨다. 입력이나 클릭을 가로채지 않고 움직임 줄이기 환경에서는 표시하지
않는다. 별도 송출 문서·썸네일·주보 출력에는 시즌 장식을 적용하지 않는다.


### 1.2.1 성탄 로고와 탭바·미리보기

시작 화면, 홈 버튼, 원격 화면은 같은 `assets/mindex-christmas.svg`를 사용한다.
웹 탭·홈 화면 및 macOS·Windows 설치 아이콘은 같은 원본을 크기별로 변환한다.
1.2.1의 제품 아이콘으로 사용하며 컨트롤러 눈 효과의 적용 기간은 기존대로 둔다.

탭이 없는 면은 밝은 테마와 어두운 테마 모두 작업 캔버스보다 확실히 어둡게
구분한다. 빈 영역과 비활성 탭 밑의 1px 경계를 이어 주고 활성 탭은 작업
화면과 연결한다. 슬라이드 보드가 한 열로 좁아지면 기본 295px, 크게 400px을
상한으로 사용한다. 작은 창의 송출 미리보기는 16:9와 최대 폭 600px을 유지한다.
