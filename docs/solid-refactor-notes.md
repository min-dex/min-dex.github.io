# SOLID Refactor Notes

This note is the lightweight guardrail for Mindex refactors. The app is still a
static HTML/CSS/JS app, so the goal is not to force a class-heavy architecture.
Use SOLID as a way to keep change boundaries small and predictable.

## Current Risk Shape

- `app.js` is the main pressure point. It contains app shell logic, data loading,
  persistence, rendering, editor events, Worship templates, Presenter controls,
  Presenter output, Praise, Scripture, Calendar, and References.
- Small visible bugs can take too long because the same change often crosses
  slide rendering, presenter output, preview thumbnails, DB fallback/loading,
  and service templates. Treat this as an operational bottleneck, not just a
  code-style concern.
- The main SOLID risk is `SRP`: several functions own event routing, state
  mutation, DOM rendering, and persistence decisions at the same time.
- `OCP` is the second risk: adding new service element types or presenter output
  behavior often means editing large conditional functions.
- `DIP` is a future risk: domain decisions are close to Supabase, localStorage,
  BroadcastChannel, and DOM APIs.
- `LSP` is not a major current concern because the app does not rely on class
  inheritance.

## Refactor Rules

- For live-service bugs, prefer a narrow hotfix first, then a minimal targeted
  smoke test. Batch broader verification after related fixes are grouped.
- Do not split files just to split files. First create small stable boundaries
  inside the current file, then move them if the boundary holds.
- Prefer registry/table-driven dispatch for action handlers and presenter
  element builders.
- Keep behavior-preserving refactors separate from feature work.
- Avoid touching broad dispatcher functions when another thread is likely editing
  `app.js`; add tests or docs first, then perform narrow extraction.
- Every important behavior refactor should add or update smoke coverage.

## Safe Sequence

1. Add guardrails and diagnostics.
2. For urgent Presenter/Worship fixes, make the smallest safe hotfix and add a
   regression smoke where possible.
3. Extract pure helpers from large functions without changing call sites.
4. Convert presenter element building to a type-to-builder map.
5. Convert detail event handling to action registries.
6. Move stable modules out of `app.js` only after their boundaries stop changing.

## Operational Speed Goal

The practical goal is faster live-service maintenance:

- Simple UI/display regressions should be fixable without reading unrelated
  Praise, Scripture, Calendar, or persistence code.
- Presenter output behavior should be isolated from controller rendering and
  authoring UI wherever possible.
- Worship service templates, slide builders, and output contexts should have
  clear boundaries so `fullscreen`, `chromakey`, `preview`, and `output` changes
  do not repeatedly touch the same large conditional blocks.
- Verification should scale with risk: hotfix + targeted smoke first, full app
  audit before commit/deploy or after a batch of related changes.

## Guardrail

Run:

```bash
python3 tests/solid_audit.py
```

The audit is intentionally conservative. It does not demand a perfect SOLID
score today. It prevents the known large functions and global coupling markers
from growing silently while Mindex is still being stabilized.

## 2026-10-06 Persistence Checkpoint

Save-row construction, validation, ordering, and preservation now have one
owner in `mindex.worship-persistence.js`. The 19 moved function bodies are
unchanged; RPC orchestration remains in `app.js`. Local functional checks cover
atomic full/partial saves, linked services, rollback, lifecycle, citation
editing/deletion, image round-trips, and the app shell. Production-config-dependent
smoke cases were skipped; this is not production-data verification.

The unchanged SOLID audit still fails against existing baseline debt. This is
not a passing audit and no thresholds were raised:

| Metric | Baseline `06e800e7` | Checkpoint | Limit |
| --- | ---: | ---: | ---: |
| app.js lines | 34209 | 33569 | 27268 |
| presenter lines | 5495 | 5495 | 4259 |
| styles lines | 8837 | 8837 | 7629 |
| app functions | 1821 | 1802 | 1472 |
| presenter functions | 305 | 305 | 251 |
| global coupling markers | 3156 | 3156 | 2519 |

This narrows ownership, but does not reduce the total runtime code size or
global coupling. Function-name collisions remain zero and navigation geometry
remains 47/47. Further extractions require independent regression coverage.

### Media Model Checkpoint

The next bounded extraction moves seven media-payload helpers and their two
kind constants into `mindex.worship-model.js`. Declaration bodies and all
remaining app statements are unchanged. The model executes in an isolated VM
without app globals; tests cover ordered decks, alias normalization, audio,
timing, input immutability, and canonical round-trips. UI, upload orchestration,
and RPC behavior remain with their existing owners.

After this phase, app.js has 33440 lines and 1795 functions: 129 lines and seven
functions fewer than the persistence checkpoint. All other audit metrics above
are unchanged. The six global ratchet failures remain baseline debt, not a pass.

### Form Preset Checkpoint

Ten form-preset normalization helpers and four related constants move from
app.js to the existing model. Default application and editable item state stay
with the caller. The declarations and remaining app AST are unchanged. Tests
pin token aliases, order/repeats, singleton and variant identity, default hymn
upgrades, explicit manual/forced/song-default preservation, metadata precedence,
and JSON persistence round-trips.

Against `c593f5f4`, app.js drops from 33440 to 33191 lines and from 1795 to 1785
functions. The audit's coupling marker count drops from 3156 to 3152 because
the extracted singleton helper has a local variable named `state`; this is
not a reduction in actual global state access. Presenter/CSS metrics, thresholds,
and geometry are unchanged; the same six global ratchets still fail.

### Release Integration

Release `20261006-domain-rules` integrates the three checkpoints on top of
`7a2047b4`. Its upstream repeated-form numbering fix is preserved in the moved
model; repeated `V1-C1-V1-C1` therefore retains its numbers. Upstream's updated
audit thresholds are retained unchanged, not attributed to this refactor.
The stricter pre-integration thresholds above remain outstanding structural
debt even if the current upstream audit passes.

Integration testing also caught an upstream regression where a saved preset
with `suggested` strength could be replaced during playback. The release restores
stored-sequence precedence for every strength, covered by the special-hymn
browser test; repeated-number handling remains unchanged. Three stale recovery
snapshot assertions now check capture-before-RPC-commit/remove ordering.

### Pure Source Serialization Checkpoint

Based on deployed `0db4e94e`, only portable item text emission is extracted into
`serializePortableServiceSourceItem` in the existing source grammar module.
The app wrapper still resolves songs, translations, sermon references, and
normalized media in the same order. Item selection, document ownership, RPCs,
save timing, and conflict handling are untouched. This is intentionally smaller
than moving the state-dependent source builder wholesale.

Golden byte tests were run before and after extraction. A comparison against
the deployed implementation covered 256 field combinations; an isolated VM
test proves the formatter needs no app globals. Existing source parsing and all
other app AST nodes remain unchanged. Browser tests cover source round-trips,
duplicate preflight, sermon references, linked saves, and conflict review.

App size changes from 33191 to 33166 lines (-25); app function count 1785,
presenter 5488 lines/305 functions, styles 8867 lines, coupling markers 3152,
and zero collisions remain unchanged. The current upstream audit passes; the
prior strict thresholds still fail in six metrics. No thresholds were changed.
This reduces the stateful wrapper's responsibility, not total runtime size.
Production-config-dependent smoke cases remain unverified without credentials.

## 2026-12-05 광고 페이지 분할

1.2.7 합본의 순수 텍스트 페이지 분할은 기존 `MindexInlineText.announcementPages`에
둔다. presenter는 그 결과를 슬라이드로 구성하고 원문은 바꾸지 않는다. presenter
line ratchet을 5,130에서 5,118로 낮추고 동일한 광고·주보 browser 회귀를 유지한다.
