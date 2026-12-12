# Citation Quick Insert

- The `즉시 송출` checkbox sits directly below the `실시간 말씀` label and is enabled by default. The 35px address input sits to the right of that group and moves below it when the group is too narrow. Both controls expose a visible keyboard focus.
- The live scripture composer sits at the right edge of the controller toolbar and wraps within the toolbar when space is limited. The citation section keeps its existing editing controls and has no duplicate shortcut to the toolbar input. Rerendering preserves the toolbar draft and caret.
- The controller session retains the setting across board renders. Changing the checkbox never changes the current output.
- Enter captures the setting before asynchronous verse lookup. When enabled, successful lookup jumps to the first added verse and opens the output if needed. When disabled, it adds and saves without explicit selection, output opening, or scrolling.
- Enter submits the address field. Keep the toolbar compact, with no persistent hint or space reserved beneath the field before feedback appears. After an immediate send, move focus from the cleared field to the existing Next control so the normal direction keys work before saving finishes. Keep focus with any newer input or another control, and leave focus in the field when immediate send is off.
- The composer reports `추가됨` after a successful save with immediate output off. With it on, `송출됨` requires a matching committed frame receipt from the current output window. A failed save takes priority over the receipt and retains the submitted address for Enter retry whenever the input is still empty.
- A browser window is reserved synchronously within the Enter gesture when output is closed. It navigates to the presenter only after lookup succeeds, and closes on lookup failure.
- An existing or opening output is reused. While the output is frozen, or a different service owns it, adding a citation saves it as `추가됨` without changing the visible frame.
- Duplicate Enter requests for the same element are ignored while resolving. IME composition does not submit. Switching services while resolving prevents automatic navigation on completion.
- Tests: `smoke_citation_sidebar.py`, `smoke_citation_output_navigation.py` and `smoke_citation_toggle_layout.py`.
- Previous/next within the same loaded citation element reuses the mounted
  outline. Active state and output still update on every verse. A changed deck,
  an element boundary, or a deferred inline-editor patch uses the normal outline
  refresh. The save path remains independent from PC slide navigation.
- Citation submission preserves the scroll position of the slide board and the order list. The toolbar input retains its draft across slide board refreshes. Explicit slide navigation retains its normal scrolling. Regression coverage: `smoke_citation_sidebar.py` (Chrome/WebKit).

## Shared scripture input contract ·2026-10-20

Worship reading titles, scripture bodies/citations, live scripture and song
scripture metadata share `inspectScriptureReferences` and
`validateScriptureReferences`. Korean/English aliases, chapter/verse notation,
ranges and contextual comma/semicolon lists use the existing Bible parser.
Canonical references use full Korean book names and an en dash for verse ranges.
Per-reference worship editions and explicit live edition selection are retained.

Unrecognized fragments remain in the draft. A mixed valid/invalid list is rejected
as a whole instead of silently dropping fragments. Before saving or live output,
resolve the selected edition and verify that requested range endpoints exist in
its chapter data (including combined-verse rows). Lookup failures block the
operation; current live output and typed text remain intact. Manual scripture
bodies are user text and bypass reference validation. Empty optional fields are
allowed. Validation never bulk-updates stored records.

Song reference fields show syntax errors inline. Service saves retain the atomic
save path and reject edits arriving during asynchronous reference verification.
Tests: `smoke_reference_validation.py`, `smoke_scripture_aliases.py`,
`smoke_citation_translation_editor.py`, `smoke_atomic_save_runtime.py`.

## Equal verse endpoints ·2026-10-24

The shared Bible reference parser collapses equal start/end verses to a single
verse (`삼하 2 4-4` → `사무엘하 2:4`). This applies to worship preparation,
reading/citation inputs, song references and live scripture. Non-equal ranges
and invalid/reversed-range rejection are unchanged. No stored records are
bulk rewritten. Covered by `smoke_reference_validation.py`.

## Context and numeric guards ·2026-10-24

Normalize NFKC before contextual list parsing. A bare number after a chapter-only
reference denotes another chapter; after a verse reference a comma continues
verses in that chapter. A semicolon or newline resets the chapter context. Special chapter labels reject explicit zero endpoints
instead of dropping them. Invalid fragments still invalidate the complete input.

## Live input feedback ·2026-10-24

Scripture address fields validate the current draft for field/wrapper colors and
accessible error text while typing, including after rerender. This is syntax
feedback only: presenter text/model/output stays committed until Enter. Existing
endpoint verification and atomic save remain unchanged. Version selection refreshes
form-field/header warnings immediately before persistence completes, without
changing form drafts or replacing focused controls.


## Chapter and verse separators · 2026-11-01

In shorthand references, a comma continues verses in the previous chapter;
a semicolon or newline starts a chapter context while retaining the book.
`살전 1:2-3, 6-8; 2` means chapter 1 verses 2–3 and 6–8, followed by all of
chapter 2. Display it as `살전 1:2–3, 6–8; 2`, without inserting `장`.
Explicit `장` input remains supported. Reference order and existing verse content
are preserved across formatting, saving and re-entry.

