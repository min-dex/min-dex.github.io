# Current Worship Persistence Contract

## Optional Pages route for worship sync

Keep the Workers URL as the logical project ID for drafts, notices and device
identity. Only single and snapshot preparation, save, aggregate and conditional
reads, and the shared /notices channel may use the release-pinned Pages origin.
All other paths, including Remote /socket and media, keep their current host.
An empty pin uses Workers. Older desktop shells without an identical preload
pin keep Workers even after a UI-only update. No automatic cross-host retry
on a lost response. The existing pending journal and request ID own retries.

Use the same APP, HISTORY and private REALTIME service on both hosts. Preserve
the same notice topic and durable object. Close writes on both hosts before
rollback. See tools/mindex-edge/README.md for the pre-release checks.

## D1 save and live refresh · 2027-01-01

D1 supports both input_mode and content_state without column discovery.
Legacy backends still probe. A committed notification for the open D1
service schedules a refresh on the next task. Read the aggregate directly,
validate its identity and revision, and retain all draft, focus, playback
and stale-response guards. Other checks retain conditional reads.
If a D1 worship broadcast fails or its relay acknowledgement times out,
retry the same identifier-only notice once while the original project and
client remain active and online. Peers deduplicate the id. Never repeat
a save or Remote control command on a missing broadcast acknowledgement.
An acknowledgement confirms relay reception only. Reconnect and periodic
revision checks remain necessary for disconnected peers.

For a D1 worship edit, read the head and the requested revision together.
Reject absent heads and future revisions. If the head covers the requested
revision but the hot row was archived, read that exact revision from HISTORY.
Never substitute a newer body for the base of a replay. Keep the durable
draft, compare-and-swap commit and rollback journal separate from this read.

Before saving, confirm recovery and pending journal state as before.
Read the operation receipt and device heads in one D1 batch. On a receipt
miss, batch missing-key import probes and rollback owner registration.
Verify existing imported values before use. The final atomic write still
checks each expected revision. A replay cannot create another revision.
Run tools/mindex-edge/test-device-sync.mjs locally without remote flags
to check round trips, replay and conflict handling.

## Direct lyrics · 2026-12-22

Save standalone interlude screens in manual and audio praise as `[INT]`.
Accept case-insensitive `[Int]`, `[간주]`, `[Interlude]` and `[Instrumental]`.
Preserve `[후주]`, mixed lyric text, screen order and audio timing. Use the
same canonical spelling for the body, screen lengths and portable source.

## Server-state implementation · 2026-10-19

The deployed server-state path replaces browser journals with confirmed private
server journals scoped by device identity and project. Writes await journal RPC
confirmation before the existing atomic worship RPC. Recovery captures also await
server confirmation; failure retains editor input. Unknown outcomes keep the exact
request identity. See [server state](server-state-current.md) for migration, access
and verification boundaries. The older storage-scope description below is historical; the server-state
contract and its deployment receipts are authoritative.

## Production Boundary (2026-10-06)

- Worship aggregate reads and instance writes require the RPC client and expected
  revisions. The cutover switch and direct-table fallback branches are removed.
  Card/archive listings and the read-only refresh module still use table reads.
- Pending writes are tab-scoped and project-scoped. Unknown outcomes retain the
  exact request for retry; a conflict must not silently replace newer data.
- The worship editor's full-save patch leaves server-managed `worship_leader`
  out of its metadata. Existing values survive normal saves and retries.
- If an edit arrives while a full save is preparing its recovery copy or RPC
  payload, stop before writing and keep the newer input ready for retry.
- An element patch serializes only its target, preserves other local drafts,
  and updates only the corresponding source block. Identical duplicate source
  blocks may be collapsed only for a single canonical item. Differing duplicates
  remain blocked for review.
- Full/element saves, linked-service sync, creation, deletion
  and live setlist-leader edits have only one instance-write path. Import-source
  archive edits are a separate, unchanged storage contract.
- Offline browser fixtures now exercise RPC rollback, frozen-request replay,
  conflict review, draft isolation and save queues. A resolved uncertain request
  requires reload; it never acknowledges a newer editable draft.
- Navigation requested during a worship save waits for the existing save to
  settle before checking for unsaved changes. A completed save can proceed
  directly. New edits and failed saves still use the usual unsaved-changes guard.
- With no linked Sunday worship jobs and a loaded, empty retry record, save
  completion skips the empty state write. Existing retry records, queued or
  uncertain writes, and confirmed cleanup of completed jobs retain their
  original path. The worship commit and draft/recovery checks are unchanged.
- Independent cold reads for typed element columns and Bible reference metadata
  overlap during save preparation. Both checks still finish before the values
  are used. Recovery, journal confirmation, and revision checks retain their
  existing order.
- Existing document slide arrays remain readable for fallback/recovery. This
  code cleanup does not remove production content or change DB permissions.
- `tests/test_worship_store.mjs` and `tests/test_worship_atomic_client.mjs`
  cover retry/revision handling. `tests/check_worship_atomic_live.py` checks a
  read-only production aggregate; it does not prove write permissions or writes.

## Element content patches preserve order (2026-10-16)

A content-only patch retains the target's committed `sort_order` when its
section is unchanged. Recomputing just that row from visible array position
mixed compact ordinals with untouched sparse/hidden-row ordinals and could move
an edited praise ahead of its siblings on reload. Full structural saves remain
responsible for renumbering the complete payload after add/delete/move.

Offline Chromium/WebKit coverage: sparse 10/20/30 positions, middle insertion,
explicit deletion, repeated single-item edits and database projection/reopen.
Production records are not repaired or reordered by this client fix.

## Scheduling preserves existing services (2026-10-13)

Scheduling creates missing eligible instances only. Calendar changes never
automatically delete existing services, including empty auto-generated drafts.
Deletion requires an explicit user action through the atomic delete path. The
unused automatic-cleanup helper was retired; lifecycle fixtures now call the
actual scheduler and verify existing services remain unchanged.

Creation stores the same DB element types as the normal save path
(`worshipDbElementTypeForSave`, e.g. template `title` → `plain_text`), including
frozen retry rows. Each service is its own transaction: one failed service no
longer stops the independent services after it in the same automatic batch,
and the first error is still reported. (2026-12-08: the children placeholders
`결단기도`/`반별 모임` violated `mindex_worship_elements_element_type_check`, so
the 2026-12-13 run stopped after 3부 and skipped every department and the
afternoon service.) The creation fixture enforces the schema's type check.

## Worship-owned audio bundle (2026-10-17)

`audio_praise` is stored through the compatible DB input mode with its exact mode
in config/content state. The item owns `audioAsset`, lyric screen boundaries and
`config.audioTiming` version1 (audio URL/hash/duration, lyric-layout fingerprint,
start times and enabled state). Portable source includes the same timing record.
The existing atomic element-save path commits the bundle; no new schema, song DB
write or separate shared-package lookup is involved. New uploaded objects are
immutable. An uncertain commit must not delete audio that may already be referenced;
the draft retains its upload URL for retry. Remote timing takes precedence over
legacy local cache; changed lyrics/photos/audio invalidate playback cues.

## Children song/version audio sets (2026-10-17)

Children audio remains a separate DB-owned mode. The existing song memo stores
`childrenAudioSets[versionId]`: immutable Storage audio URL/hash/duration, designated
forms, source/page fingerprints, cues and enabled state. New browser contexts read
the set with the song; local/shared bundles are migration inputs only. Normal song
serialization retains sets, and memo CAS rejects concurrent replacement. This
does not convert children items to worship-owned `audio_praise`.

## Historical Pre-Cutover Audit

The remainder records the September 11-16 non-atomic implementation. Its gaps
and proposed next steps do not describe the enabled production RPC path.
The former non-atomic fixtures were replaced on October 6. References to those
reproductions below describe historical tests, not the current test behavior.

## Element document isolation (2026-09-16)

An element Apply now builds its document from committed section/element rows
plus the target element, not the other local item drafts. It preserves existing
section metadata and replaces only the target's block in the committed source
text when one exists. A whole-source draft remains local. Ambiguous source blocks
are rejected before row writes rather than guessing.

Document slides use the explicitly supplied service/items without consulting the
live slide cache or scheduling Scripture hydration. The normal presenter path is
unchanged. Browser tests cover sibling/source draft isolation, preserved unknown
source text, late edits, failures and queue release. These changes do not make
the multi-request save atomic or add cross-client revision protection.

## Client payload validation (2026-09-16)

The client now rejects sections whose service_id differs from the save target,
elements whose section_id is absent from the submitted sections, and duplicate
section/element IDs. Full and single-element save tests inject a foreign section
and verify zero DB writes, retained drafts and released save locks.

This validates the submitted payload only. It does not verify ownership of an
existing ID against the live database, replace server constraints, make separate
requests atomic, or prevent stale-client document replacement. The partial-write
and cross-client overwrite reproductions below still succeed.

## Save receipt hardening (2026-09-11)

Full and element saves now request an exact affected-row count for the service
update and reject zero or missing counts without clearing the local draft.
Full saves advance the local source document baseline only after all row writes
succeed. Recovery-history equality compares the complete compact document,
excluding only its timestamp, so linked-source, layout and exception changes
are retained even when text/slide signatures are unchanged.

This is not transactional saving or cross-client revision checking. Partial
writes and concurrent ID-only replacements remain possible. No production
data, authentication, grants or RLS changes are included.

Offline verification: `tests/test_worship_save_receipts.cjs` exercises the
bundled SDK and history comparison; `tests/smoke_service_save_safety.py`
exercises draft retention and save queues in Chromium and WebKit.

Reviewed 2026-09-10 against the shared checkout of `app.js`,
`scripts/worship-schema.sql` and the existing save-safety tests. The checkout
contains concurrent work. This is a code/schema-source audit, not a production
catalog inspection or evidence of a specific lost production record. No data,
constraints or migrations were changed by this audit.

## Current representation

### Full-save failure boundary coverage (2026-09-14, offline verification)

`python3 tests/smoke_full_save_failure_boundaries.py` adds six synthetic cases in
each of Chromium and WebKit: failure before a write and response loss after a
committed write, at the service update, section upsert and element upsert stages.
The test runs the current browser save lifecycle and row conversion against a
stateful in-memory API double; all Supabase browser traffic is blocked.

Assertions cover immediate stop at the injected boundary, retained item content
and dirty IDs, unchanged local committed rows/source_ref, captured recovery draft,
released save lock, and a subsequent explicit successful retry with fake-server
state comparison without
duplicate stable IDs. Earlier fake-server writes remain committed: this deliberately
characterizes partial persistence, not transaction rollback. An all-written but
unacknowledged save must still retain the local draft.

Learning sources: FINDEX's
[`config-atomic-write-smoke.mjs`](../../Findex/scripts/config-atomic-write-smoke.mjs)
injects persistence failures and checks memory separately from disk; STUDEX's
`dbSaveEntry` checks its `updated_at` conditional-write receipt before finalization;
VITEX's [`Store.save`](../../Vitex/tools/local_store.py) preserves a recovery copy
on a revision/save error. MINDEX reuses the failure-boundary testing principle,
not those storage implementations or a second atomic-save protocol.

Not covered by this matrix: structural deletes, sibling synchronization, service
type defaults, concurrent clients, PostgreSQL rollback/locks, durable recovery,
and idempotent exactly-once retries. These remain separate acceptance work in
[the existing atomic-save design](worship-atomic-save-design.md). No runtime code,
production records, migration, permission or deployment changes accompany this test.

| Surface | Current implementation | Limit |
| --- | --- | --- |
| Service identity | `mindex_worship_services.id`, section and element UUIDs | Display labels and sort order are not stable IDs. |
| Instance data | Service row, section rows, element rows | Saved through separate API requests, not one transaction. |
| Content | `input_mode`, `content_state`, `asset`, `config`, `source_ref` and typed links | Optional column detection retains compatibility; JSON references are not foreign keys. |
| Behavioral slot | Persisted `source_ref.slotKey`; legacy `config.slotKey` / imported `slot_key` read adapter; runtime `_worshipSlotKey` | Current validator detects duplicate slots in its input only; no service-wide SQL uniqueness guarantee established by this audit. |
| Service document | `source_ref.mindexServiceDocument`: sourceText, sourceRecords, slides, exceptions, signatures | Coexists with normalized rows; not yet a single authoritative transactional aggregate. |
| Canonical content | `song_id`, `song_version_id`, `scripture_id`; resolved Scripture references and asset URLs | Canonical ownership stays outside Worship; persisted source/slides may also contain copied content. |
| Recovery | Browser-local snapshots and bounded, slim `mindexServiceDocumentHistory` in source_ref (source text + counts, not slides) | Best effort / bounded, not an independent durable audit log or rollback transaction. |

`buildServiceDocumentSnapshot` derives source text from an explicit draft or
current items, and slides from the presenter builder. Source records link text
records back to item/section/slot identities. These are coordinated projections,
not a completed source-text-only storage model. Do not remove compatibility
fields or the normalized rows on the assumption that the migration is complete.

The checked SQL declares foreign keys for service -> section -> element -> slide
with cascading child deletion, and nullable canonical references with SET NULL.
It does not declare JSON-to-record foreign keys, or a composite constraint proving
that a song version belongs to the linked song. Deployed constraints/triggers
must be inspected separately before asserting production integrity.

## Write paths

- `runServiceSave`: serializes saves in the current JS runtime; saves dirty
  service-type defaults first. It does not coordinate another tab/computer.
- `saveWorshipServiceInstance`: validates rows; updates service metadata/document;
  upserts sections; upserts elements; deletes removed elements; deletes removed
  sections; then updates local state. Earlier requests remain committed if a
  later one fails. The in-memory source_ref advances only after these instance row
  writes complete; retaining it on failure does not roll back earlier remote writes.
- `saveWorshipServiceElementPatch`: validates current rows; upserts the target
  section and element; updates the document from committed rows plus the target;
  then acknowledges only the target item's local dirty state. Other item/source
  drafts remain local. The requests still are not a transaction.
- Both paths use ID-only predicates for service updates, not an expected revision
  or updated_at comparison. Local signatures protect edits made during this
  runtime's request; they do not prevent overwriting a newer remote document.
- `saveDirtyServiceTypes` updates defaults independently. Success there followed
  by instance failure is not rolled back. Treat defaults as a separate operation.
- `syncSharedSundayContentAfterSave` runs after a successful source save, only
  for explicitly edited content whose persisted before/after values differ.
  Read-time sibling projection is disabled. Each service displays its own values.
  Existing same-date standard elements synchronize only when their content matches
  the source's previous value (or a retry value). Different values, local drafts,
  live output, duplicate slots, replacements, and absent rows are not overwritten.
  Targets use updated_at CAS with exact row receipts. Target document writes
  separately compare the previous source_ref. These writes are not transactional;
  a failed document write is reported and retried with the durable local job.
  A subsequent source save retries pending jobs; merely loading a service does not.

## Verified gaps and existing protections

1. **High: partial commits.** Failure of the document update after an element
   upsert leaves a new element with an old document. Full saves have the opposite
   write order and can leave a new document with old rows. UI error handling is
   not DB rollback.
2. **High: cross-client lost updates.** ID-only document replacement accepts a
   stale client's source_ref. A same-tab save queue is not compare-and-swap.
3. **Scope validation, partially hardened 2026-09-16.** The client now checks
   payload service/section membership and duplicate IDs, in addition to timestamps,
   modes and duplicate slots. Live database ownership of submitted IDs still needs
   server validation. Ordinary FK existence alone does not establish ownership.
4. **Recovery is limited.** Local snapshot failure warns but does not prevent
   save. Remote history shares the same overwrite path. The history size constant
   is measured with JS string length, and trimming retains one entry even above
   that limit; it is not a hard UTF-8 byte cap.

Existing protections remain valuable: loading rows before first persistence,
typed-state normalization, pre-write validation, retained content/suppression
markers, local dirty-state signatures, and same-runtime save serialization.
Do not remove them when adding server-side protection.

## Reproduction and next acceptance criteria

Run `node tests/audit_worship_persistence_contract.cjs`. It uses extracted current
functions with an in-memory API double; no browser, credentials or network. It
characterizes known gaps rather than proving safety. If a gap is fixed, replace
the corresponding characterization with the required safety assertion.

Next implementation should be separately scoped and reviewed:

The proposed protocol and rollout are in
[Atomic Worship Save Design](worship-atomic-save-design.md); this is design only,
not an implemented guarantee.

1. Define an expected aggregate revision and an atomic server operation for
   service document + sections + elements, including deletes. All instance write
   paths must participate; adding CAS only to the last document write is not enough.
2. Validate service ownership, canonical pair consistency and slot identity inside
   that operation. Reject stale/mismatched input without any committed row changes.
3. Define whether saving one element excludes other unsaved drafts from the
   authoritative document or intentionally saves the whole aggregate. Align the UI
   acknowledgement with that choice; do not silently change existing behavior.
4. Retain a recoverable previous revision and introduce idempotent request IDs.
   Test retries after uncertain network outcomes, failure at each write stage,
   stale clients, concurrent structure edits and fresh-client readback.
5. Confirm live schema/RLS and client rollout compatibility before any migration.
   A new client guard cannot constrain old clients still writing directly.

No broad JSON cleanup, curated-record normalization, table deletion or production
migration is authorized by this audit document.

## Read-only audit lookup cost (2026-09-14, offline verification)

`scripts/audit_mindex_content.py` now indexes song versions once instead of
linearly searching every version for each linked worship element. The first
matching duplicate ID is retained, matching the old lookup behavior; missing
references and warning order/content are unchanged. This adds an in-memory map
of references, not copies of version payloads. Fetch calls and selected columns
are unchanged; no production bandwidth or latency improvement is claimed.

`python3 tests/test_audit_version_lookup_cost.py` replaces fetches with synthetic
rows and counts version-row visits (not elapsed time):

| Versions / elements | Before | After |
| --- | ---: | ---: |
| 100 / 200 | 20,300 | 300 |
| 200 / 400 | 80,600 | 600 |

Both fixtures assert the complete expected warnings and counts. A separate case
protects first-duplicate and missing-reference semantics. The existing
`tests/test_audit_mindex_content.py` structural-warning test remains enabled.
This tool-only optimization is separate from the full-save failure matrix above;
it does not modify app runtime, Storage metadata, production DB or permissions.

Focused timing check on Python 3.9.6 / Darwin arm64, using the same 200-version /
400-element fixture: three warmups followed by 20 timed calls per variant in
alternating before/after order. Median was 18.641 ms before and 5.227 ms after;
nearest-rank p95 was 35.479 ms before and 11.527 ms after. Both variants produced
identical complete counts/issues/warnings on every call. The before variant
restored only the prior lookup in an in-memory module; no runtime file was reverted.
Timing includes the complete mocked audit invocation, excludes fixture creation,
imports and compilation, and makes no live network requests. These local samples
are not a production database, UI latency, or guaranteed speedup measurement.


### Linked-song presentation isolation · 2026-10-17

Sunday sync compares linked DB song score/lyrics display modes equivalently.
Mode-only changes do not enqueue sibling writes; song edits preserve each target's
existing score/lyrics and output mode. Retry records with older signatures are
normalized in memory, not rewritten. Shared song/version/form content and explicit
formPresetDisabled differences retain existing conflict rules. Manual lyric
conversion is still a content change. All writes keep the existing atomic path.


## Linked-song clear and vacant-hymn protection · 2026-10-17

Score/lyrics mode equivalence also covers an empty DB-song selection. Clearing
a shared song preserves the target service's score/lyrics input and output mode;
a subsequent mode-only edit of that empty slot does not enqueue sibling writes.
Manual-lyrics conversion remains a content change.

When the existing empty third-service hymn receives song 3 from service 1/2,
fill song/version but preserve any existing form hint, preset, preset rules or
explicit formPresetDisabled choice as a unit. A slot without form configuration
receives the source form as before. Populated targets retain the previous-content
conflict guard; local drafts, live output, all-generation and custom media guards
are unchanged. No new write path or production repair is introduced.

Validation covers both score/lyrics directions, clear, blank-mode comparison,
custom/disabled/unconfigured hymn forms and atomic row read-back in offline
Chromium/WebKit. Existing sync scope/CAS/retry and Cloud baseline checks remain.


## Linked-song hydration and retry guards · 2026-10-17

A vacant third-service hymn is determined from persisted song/version IDs, title
and manual slides, never from whether its song catalogue is already loaded.
Existing independent content retains the normal signature conflict guard. Form
configuration alone still permits the existing vacant-hymn fill with local form
preservation.

Pending Sunday sync requires exactly one eligible saved source matching the
queued content signature. Deleted, ambiguous, replaced or changed source items
cancel the stale job and report incomplete linked propagation without writing
the target. A unique unchanged source retains normal retry behavior.

Offline Chromium/WebKit regressions exercise actual mocked atomic rows with an
unhydrated independent hymn and pending retries with zero, one and two source
matches. Production data and schema are unchanged.

## Unchanged saves and document construction (2026-10-17)

The atomic client skips a write only when prepared rows, structure, metadata and
the document match its committed baseline. JSON object key order and the top-level
generated document updatedAt are ignored; arrays, lyrics, versions, forms and
medley order are not. Pending requests and known-conflict guards run first.
An unchanged save is not a remote refresh: later real edits still use the stored
revision and the server CAS guard. No schema or response contract is changed.
Full saves construct the outgoing document once, after canonical rows are built,
instead of building and discarding an earlier copy.

## Independent worship photo cues (2026-10-18)

Worship-owned `audioTiming.photos` stores ordered `{at,url,name}` records in the
existing atomic bundle. `at` is an absolute media time, with no lyric lead. The
original lyric starts, fingerprint, text and audio identity remain unchanged.
An optional zero-based `slideIndex` links a photo to a base lyric/blank slide.
Its effective time follows that slide's display start (including the existing
lyric lead); `at` is also saved as a resolved value for compatible readers.
Old entries without `slideIndex` remain absolute and are never auto-linked.
Photo assets use existing immutable worship media storage. Partial uploads and
uncertain saves retain uploaded URLs for retry; unlinking does not delete blobs.
No Praise DB or children-version attachment changes.


## Shared offering integrity · 2026-10-18

All-generation services share only the ordinary offering hymn with same-date
first/second services. Their praise sets and other formerly independent content
stay independent. Dated or explicit offering media/special songs remain replacements;
suppressed/hidden slots and concurrent/independent edits keep their existing guards.
An empty persisted offering can receive shared content while retaining local forms
and score/lyrics mode. A missing ordinary offering target reports incomplete sync
instead of silently succeeding; sync never creates a substitute element.

Ordinary all-generation templates include offering hymn then prayer. Source-text
insertions retain the existing section identity and relative order. Projection
deduplication includes semantic slot identity, not just ordinal; an entrance song
and a numbered praise item cannot donate/drop each other's content. All writes
still use the existing revision-checked atomic save. No schema change.

## Offering hymn/special toggle (2026-10-18)

The offering praise editor switches between 봉헌찬송 and 봉헌특송 using the
existing atomic element patch. It preserves song/version, lyrics, form, assets,
assignee and order; only the label, semantic slot and modified flag change.
Projection matches both variants to one offering position, preserving the chosen
slot. Special/media replacements are excluded from shared offering writes after
a fresh aggregate read, including ordinary Sundays. Returning to hymn keeps the
current content; it does not immediately replace it with another service's song.

## Three-way offering choice (2026-10-18)

The instance offering editor offers 찬송 / 특송 / 영상 at the same position.
Switching across praise/video retains separate compact content snapshots in
`config.offeringVariants`; snapshots exclude the snapshot container itself.
Atomic saves and row reloads preserve both sets. Hymn/special share praise
content; video restores its own title and asset. Video and special remain
excluded from shared hymn synchronization. No historical instances are migrated.

## Cross-device saved worship refresh (2026-10-18)

Successful atomic save/create/delete receipts emit identifier-only invalidations
through the shared Realtime socket and a local tab channel/storage fallback.
Receivers never write. The currently open clean worship reads one atomic aggregate
and adopts that exact revision and model together, including lyrics, ordering,
versions, forms and attachment/timing configuration. Other cached services are
invalidated for their next entry; new-list discovery remains the existing list load.
Selected editor rows follow their IDs across reorder, presenter anchors and scroll
are retained. Deleted open services retain their view and receive a one-time notice.

Focused inputs, local drafts, failed/pending saves, visible dialogs, output and
active media block adoption, including when they begin during the network read.
Conflicted atomic clients cannot silently adopt a new baseline. Wake/reconnect and
a visible idle 60-second check read only the selected service ID/save_revision to
recover missed signals. Equal revisions do not re-render. Both clients must load
the new release. This does not synchronize unsaved keystrokes, Praise DB/catalog
edits, templates or bulletin edits. No production schema/permission changes.

## Worship membership realtime · 2026-10-18

`operations-realtime.md` supersedes the new-list discovery limitation above.
Successful create/delete receipts now trigger read-only list reconciliation.
Open/deferred drafts survive remote deletion until the user leaves the editor
and draft protection clears. Existing aggregates/baselines are not list data.

Common settings/reference invalidations now share content realtime; see
`content-realtime.md`. Remote default changes are deferred while a worship,
Presenter or bulletin document is open; atomic baselines/documents stay intact.

List summary and archive invalidations now follow confirmed atomic saves as well
as create/delete. Remote list reads never adopt atomic baselines; archive reads
are detached metadata only. Existing live/import leader CAS paths are retained.
See operations-realtime.md for draft, playback and mixed-snapshot guards.

## Scripture catalogue readiness ·2026-10-24

Validation and direct verse fetch re-resolve an explicit edition captured before
the catalogue loaded, using its original ID after catalogue readiness. An edition
that is still unavailable never falls back to the default. No saved selection,
verse body or worship record is changed by this resolution. Delayed catalogue
coverage exercises both paths and retains the existing cache/stale-load checks.

## Setlist leader conflicts · 2026-10-24

A known rejected leader save discards only its retry attempt, retaining current
input. A leader mismatch records the observed remote name as the next comparison
baseline; the next explicit save uses the current input and checks again for
further remote changes. Proven SQL rollback also clears the obsolete attempt.
Unknown transport/journal outcomes retain exact-request replay before any newer
input is saved. Neither path reloads the editor or discards unsaved input.

## Legacy department announcement creation ·2026-10-25

Copied department announcements preserve valid input_mode values. Legacy empty
modes fall back to source config then the copied element type using existing DB
compatibility rules, avoiding explicit null in the required column. Previous
services, announcement text/media, forms and versions remain unchanged. Creation
still uses the existing atomic aggregate path.

## Native praise content preservation ·2026-10-25

The persistence sanitizer and retained-content classifier recognize
`praise_record_id` as a linked song alongside legacy song references. Native
records intentionally have null legacy IDs; that alone must not change their
content state to missing or discard an otherwise content-only retained row.
The single-song browser regression covers sanitation of both content-state
copies and preservation of a native-reference-only row. This does not establish
that every UI save path preserves identity; operational readback remains required.

DB presentation-mode changes capture the native song reference before handling
the selector. Both element and full-save preparation reject a different or lost
reference before the atomic commit. Explicit direct-audio conversion is outside
this preservation guard. The observed production reference loss has been rolled
back; its exact initiating cause remains under investigation.

Native entry refresh includes `praise_record_id` in its detached element query.
Previously the initial atomic read showed correct links, then the delayed entry
refresh replaced them with legacy-only rows. The entry regression applies the
actual selected-column projection and verifies native identity and forms remain
unchanged after refresh. This reproduces the missing-reference UI path.


## Semantic row differences · 2026-10-25

Atomic row preparation compares JSON values structurally: object key order is
irrelevant, while array order and every nested value remain significant. PostgreSQL
JSONB key ordering previously made a one-person edit resend unchanged config and
source_ref values for every element. Only changed rows/columns are now sent;
explicit removed keys, ordered forms/medley IDs, and audio cue edits still persist.
This changes neither stored worship content nor the atomic CAS/journal protocol.
For an atomic save with SQLSTATE 57014 and an explicit statement timeout, retry once after 250–499 ms with the same journal entry, request ID, revision and payload. Never retry a manual cancellation, conflict, create, delete or uncertain transport response automatically. A replaced pending request must survive.
A final SQLSTATE 57014 proves rollback and clears the matching pending request while preserving the
draft and committed baseline; uncertain transport failures still retain the exact
request for replay. Tests cover both cases. No DB timeout or permissions are raised.

## State quota and save latency · 2026-12-15 (local candidate)

The device and its sessions share a 32 MiB quota. The private owner_usage
counter is seeded under a write lock, then adjusted by the actual row change
in the same transaction. Preserve UTF-8 sizing, 4 MiB entries, CAS, replay,
tombstones and all legacy ID guards. Validate counter parity, private access
and concurrent writes in an isolated database before any operational change.
Rebuild counters under lock after any trigger-disabled data restore.

On a confirmed statement timeout, a full or delta read can fall back to
keyset pages. Publish the mirror only after full count, unique keys and
matching scope versions. A concurrent change aborts the entire read.
A fresh critical recovery or journal write may retry the same request once
after explicit SQL timeout. Other background retries retain their bounds.
Local performance measures retain only the latest duration by timeout stage.
Skip consecutive equivalent pre-save snapshots, ignoring only capturedAt and
the generated serviceDocument.updatedAt. Preserve nested metadata, edits,
history limits and recovery after lost responses. A missing editor collection
during reload must never become a bulk deletion.

## Repeated prayer identities · 2026-10-30

New `holy-week-dawn` scaffolds use `prayer.representative` before the sermon and
`response.prayer` after it, retaining the two existing prayer labels and order.
The explicit slot adapter keeps `slotKey`, then `slot_key` precedence; the runtime
`_worshipSlotKey` is only a fallback after all explicit sources are checked.
Invalid explicit metadata on a row is not reinterpreted through its runtime
value. Source ordering and the numbered-main-praise rule remain unchanged.

Preparation updates preserve distinct slots even when section keys and labels
match. Cache updates prefer the exact persisted element ID. A second stored ID
is not deduplicated to hide a legacy slot collision: the existing validator still
blocks that save, with both records and the editable draft retained. There is no
read-time or bulk operational rewrite of old duplicate slots. Such records need
separate reviewed repair; this change only makes new scaffolds valid and protects
independent existing identities during normal edits.

The default offline gate runs `test_worship_slot_identity.cjs` and the three-case
`smoke_holy_week_prayers.py` on Chromium/WebKit. The full template save matrix
remains an explicit audit in `smoke_inline_template_save_audit.py`.

## Item-save failure stays scoped (2026-11-03)

`saveServiceItemMutation` delegates once to the existing patch path. That path
already selects a full save for new identities, structural changes or an explicit
unsupported-patch result. A failed, blocked or uncertain save must not trigger a
second whole-service attempt. Retain the draft and immutable pending request for
the existing explicit retry/reconciliation flow; do not save sibling drafts as an
implicit fallback. This removes redundant failure latency without bypassing any
journal confirmation or atomic revision checks.

An unchanged inline editor closes without a write only when the service is clean
and no save is active. Dirty drafts and uncertain outcomes still use the normal
save path; this is not a replacement for server acknowledgment.

## Inline conflict review (2026-11-03)

An explicit inline Save requests conflict review even when success toasts are
quiet. Revision/reload-required conflicts open the existing comparison and
archive-before-adopt flow instead of inviting repeated blind saves. Network
errors retain the existing retry behavior; no automatic overwrite or baseline
adoption is introduced.

## Legacy-ID guard cache operational repair (2026-11-03)

Approved administrator investigation of the ON FIRE sermon save found SQLSTATE
57014 inside `mindex_state_write_v1` while constructing `id_alias_mapping()`.
Every private draft/journal write scanned the 1,659 full song payloads to derive
only 60 prior IDs. The private derived `state_id_alias_cache` now supplies that
identical mapping and guard. A trigger synchronizes record insert, payload/ID
update and deletion. Existing mapping signature, legacy-ID rejection, revision
checks, namespace quota, immutable requests and public privileges remain intact.
The cache has RLS and no anon/authenticated access. Unknown function definitions
abort the migration; it never edits worship or song payloads.

Operational SQL was validated with rollback first: exact alias parity and a
temporary fixture's insert/update/delete synchronization passed. Committed
application repeated those assertions. The 1MiB guard scan inspected 60 cache
rows in 17.911ms. This measures the guard, not end-to-end network latency. The
existing UI atomic save then confirmed sermon `It's NEW`/이태엽 목사 at revision
300. Independent RPC readback matched; sections/slides, all record identities,
lyrics, references, media URLs and song/version links were retained. Full-save
canonical metadata normalization also materialized slot keys, praise_db→lyrics_db,
Title→T and empty asset shapes; these are not claimed byte-identical row storage.

Source: `migrations/2026-11-03-state-alias-guard-cache.sql`. Explicit opt-in,
rollback verification: `tests/fixtures/state-alias-cache-verification.sql`.
This already-applied operational repair is separate from web Pages publication.

The original cache repair omitted its existing `mindex_single_writer` caller.
Explicit user-approved SELECT plus a role-specific SELECT RLS policy restores
only that caller's already-authorized derived mapping read. It has no table
write grant; anon/authenticated remain blocked and mapping stays invoker-rights.
A real create→save(revision2)→get RPC test succeeded inside ROLLBACK. Independent
post-rollback lookup returned no fixture, and record/issued-ID/receipt counts plus
allocation-counter hash matched the pre-test values. The initial SET ROLE test
was rejected and rolled back; validation uses the real SECURITY DEFINER RPC path
instead, without changing role memberships.

A completed full save refreshes the current Presenter board through the existing
incremental update. If that service is still mounted, save completion refreshes
the sidebar without replacing the preparation editor.

### Worship stale Praise ID guard cache · 2026-11-08

The existing private alias cache also serves the atomic worship request guard.
The guard serializes the request once and checks the same substrings, including
nested text, without scanning song payloads. The function owner, grants,
security mode, validation limit, errors, CAS and immutable retries stay in
place. The migration requires the existing cache trigger and recognized guard
definition. It changes no worship, song or draft rows.

## Targeted praise read alias lookup · 2026-11-08 candidate

The targeted praise reader resolves current and previous IDs through the existing
private alias cache before fetching matching payloads. It retains result ID order,
deduplication, full payload/revision, null/empty input behavior, the existing
security-definer owner and grants. The guarded SQL refuses unknown function bodies
or cache/source drift. No operational song/worship rows are rewritten.
`tests/test_praise_reader_alias_cache.mjs` verifies parity, RLS/privileges,
transaction rollback, migration replay and drift rejection on isolated PostgreSQL.
Operational application and deployed verification remain separate receipts.

### Save scheduling · 2026-12-15

Adjacent requests waiting on one active save share one follow-up only for the
same service, element and options. Resolve temporary IDs from the first receipt
and read the latest draft when resuming. Full and element saves remain distinct.
The Performance timeline keeps one local duration per stage under
`mindex.save.{recovery,prepare,rpc,retry,cleanup}` without identifiers or content.
A retry sample describes the last retry, which may belong to an earlier save.

### Atomic patch size · 2026-12-15

Compare metadata to the confirmed revision before cloning the outbound patch. Existing asset, config, content_state and source_ref JSONB objects send changed top-level keys only. Send complete replacement values for changed nested objects, arrays and explicit nulls. Keep removeKeys for omitted row keys and preserve the metadata source_ref merge contract. Keep the canonical document complete. When adding sections or elements to an existing service, omit only values guaranteed by the insert_children skeleton and schema defaults. Compare existing rows against confirmed values so explicit clears still reach the server. On first projection of typed lyrics_db and score_db songs, persist the output mode used on reload if absent. Preserve explicit modes and flexible offering behavior. A subsequent notes-only save must not rewrite those songs. Request identity, revision checks, replay and rollback are unchanged.

## 예배 복구 이력 묶음 저장 · 2026-12-20

한 번의 곡 교체에서 최신 복구본, 재시도 요청 기록, 예배 저장, 재시도 기록 삭제는
각각 기존 확인 순서를 지킨다. 이력 추가는 최신 복구본이 확인된 뒤 즉시 쓰기 대기열에
등록해 창 닫기 경고에 포함하고, 다음 이벤트 루프에서 처리해 재시도 기록 전송을 우선한다.
같은 기기의 같은 이력 키에 연속으로 대기 중인 추가 작업만 최대 12건씩 합친다.
앞선 불확실한 요청을 먼저 동일 ID로 재시도하고 확인된 값에 순서대로 적용한다.
각 단계에서 기존 중복 판정과 12건·4 MiB 제한을 지킨다. A → B → A는 모두 보존한다.
전송할 값을 만들기 시작했거나 다른 쓰기가 끼면 다음 묶음을 연다.
한 건만 저장할 때는 별도 이력 요청이 남는다. 운영 SQL이나 권한 변경은 없다.

## Optional paired device writes · local candidate

After confirming the latest snapshot, a fresh device journal prepare may
wake an adjacent queued recovery history append. Only those two writes share
`mindex_worship_prepare_v1` in one transaction. This invoker calls the existing
state writer twice, retaining device ownership, quotas, CAS and per-key IDs.
The history key is fixed. Never wait beyond one event-loop turn for a
blocked history queue. A missing function disables pairing for this store.
Explicit application rollback permits independent writes with the original
IDs. An ambiguous result keeps each unconfirmed request pending for exact
single-key replay. Never submit a worship mutation without a valid prepare
receipt. Cleanup stays separate after the worship receipt.

Use `tests/test_worship_atomic_migration.mjs` on disposable PostgreSQL 17.6.
Set `MINDEX_TEST_RTT_MS=40` to simulate transport delay. Each arm changes
songs 14 times, excluding two warmups. Measure from latest snapshot through
journal cleanup. A paired save has four calls versus five with parallel
history and prepare. Both still require four sequential stages.

Set `MINDEX_TEST_DB_TIMINGS=1` for DB-only samples in the snapshot arm.
The fixture measures each RPC once between two PostgreSQL clock reads
using materialized CTEs. It prints phase, function and milliseconds only.
Execution excludes transport, client queuing and transaction commit.
Never subtract local fixture timings from live HTTP samples. The browser
interval from sendEnd to receiveHeadersStart includes network, gateway,
database and response preparation. Compare cleanup joins separately.

To retire the optional endpoint drop only
`public.mindex_worship_prepare_v1(text,text,text,text,uuid,text,text,uuid)`
and reload the PostgREST schema cache. No stored row migration is required.

## Single-element recovery and prepare · local candidate

After the paired migration, install
`2026-12-21-worship-snapshot-prepare.sql` to enable the optional
`mindex_worship_snapshot_prepare_v1` path. For a changed, non-bulletin
element the editor freezes the pre-save draft. With
`2026-12-22-worship-background-history.sql`, send all three history
parameters as null for the original full receipt. With
`2026-12-23-worship-compact-receipt.sql` and Web Crypto, send
`receipt-v1` in the unused history revision slot with both history value
and ID null. This opt-in returns each stored UTF-8 value's SHA-256 plus
key, request ID and next revision. Compare both digests against the frozen
strings and validate both identities and revisions before updating either
mirror. Missing or mismatched confirmation retains both exact requests for
ordered replay. Older clients still receive complete values. A server that
rejects the option with a definite rollback can use the ordered fallback.
The invoker transaction commits latest and retry journal
together. Validate both keys, values, request IDs and next revisions before
updating the mirror or sending the existing atomic save. Await the save
receipt before separate journal cleanup. The full-service path uses the same
sequence. Bulletin guards and deletes keep their existing order.

Queue the frozen history copy separately after preparation, including on
an uncertain response. Use the serialized history writer, pending/unload
protection, failure warning and retry. With `2026-12-24-worship-history-cleanup.sql`, confirmed cleanup can
collect a queued history append for the same pending key. Pass null as
the pending value to the existing invoker pair RPC after matching the
canonical request ID. Both CAS writes commit together. This brings the
normal path to three calls, with
only prepare and mutation blocking a fresh save. Register the writer
immediately and give the mutation priority over the history upload.
Never wait for an already busy history writer. Fall back to separate
requests on a definite pair rejection or unavailable RPC. On unknown
outcomes, retry each unchanged state request with its own original ID.
A delayed pair can hold the next same-key edit until cleanup settles.
An uncertain worship save keeps its journal and releases history alone.
Rollback by restoring the original pair body from the December 21 migration. Release
on success or failure. Reserve unsent burst history at the start of the next same-service prepare.
If that prepare or the current mutation still runs at the one-second
burst deadline, wait for its settlement or four seconds from writer start,
whichever comes first. Later appends never restart either timer. This affects
only archival history. Latest snapshot and retry registration still precede
the mutation, with unload protection while the archive waits. Callers supplying history retain the
three-write contract.

Busy or equivalent snapshots use the previous path. A missing endpoint disables
the optimization for the store. Explicit application rollback or SQL statement
timeout returns to ordered writes. Unknown outcomes retain both original
requests for replay, with latest confirmed before journal recovery. Never
replace a recovered pending journal with a new edit. Isolated PostgreSQL tests
hold the history response open and drop a committed preparation response.
To roll back, restore the preceding snapshot function body and reload the
schema cache. Keep the signature, grants and stored rows unchanged.

## Full-service recovery and prepare · local candidate

Full saves freeze the input and metadata before projection. Use the same
snapshot/prepare endpoint as element edits and the existing full aggregate
RPC, including deletions, source document and expected revision. Preserve
the snapshot on projection/validation failure. Check the original input again
after journal confirmation and before sending the mutation. If it changed,
discard only the matching unsent request. Within the same store a failed
discard retries cleanup only. An edit during the actual mutation remains
dirty. Uncertain sent requests keep their original replay behavior.

The isolated PostgreSQL test benchmarks six sections, 24 elements and a
metadata/document change per full save, with two warmups and 12 measured
saves per arm. Timing includes snapshot serialization through save confirmation and
excludes browser rendering, initial loading and linked service follow-ups.
No additional SQL migration is needed beyond the optional snapshot endpoint.

## Grouped praise selection and single-item save

Refresh only the selected grouped DB song controls and the first song's
shared form controls in the preparation editor. Preserve sibling inputs.
Use the full render for structural edits, manual lyrics, connected medleys
and other editor layouts. After asynchronous validation and schema reads,
compare the selected item against the validated input before writing.
Build the pre-save recovery document from that same projection, including
sibling drafts. Build the canonical patch from persisted siblings only.
Re-read the current editor after the receipt to protect in-flight edits.
Keep the independent history append and order cleanup after confirmation.

## Confirmed save cleanup

Only for a new snapshot-backed save with a tracked server journal and a
validated aggregate at the committed revision, start journal removal after
confirmation and return without waiting for removal. The recovery snapshot
and retry request must already be durable. The bridge marks the cleanup
pending synchronously for unload protection. Until it settles, suppress
only the confirmed request ID in the local retry view. Check identity again
in the queued writer and preserve server revision checks.

Join cleanup before the next commit or deletion for that service. A failed
cleanup remains visible in the bridge and the original journal is retained.
A subsequent commit retries only that cleanup before its own prepare.
Preserve the incoming snapshot on a failed wait. On reload the ordinary
durable replay protocol still applies. Uncertain mutations, cancellations,
explicit replay, create, delete and untracked journals keep synchronous
confirmation. Measure time to save and time through cleanup separately.

### Consecutive snapshot saves

When a commit joins same-service cleanup, still wait for the journal
receipt and preserve the incoming draft on failure. Use that wait as a
burst signal for this commit. Retire its confirmed journal with the small
independent CAS write. Keep the frozen history appends on their existing
serialized writer, in order, with unload protection and exact retry.
A queued burst can collect adjacent appends until 300 ms after the latest
mutation settles, bounded by the writer deadlines above and
12-entry batch limit. A running upload is immutable. Never delay latest
snapshot or retry registration to debounce them. A small isolated save
keeps the three-call path. When the current archive and incoming snapshot
together reach 128 Ki UTF-16 code units, use burst scheduling immediately,
even on the first edit. This allocation-free estimate only affects scheduling.
A snapshot preparation taking at least 180 ms also enables this scheduling
for that save only. The threshold is a latency heuristic, independent of
database timeout and retry policy. An isolated large or slow save takes
four calls. A burst may pay one additional history request
per batch in exchange for avoiding large uploads on subsequent joins.

### Single-song selection and template matching

Filter by canonical section (including legacy aliases) before deriving
citation slots or parsing item memos. Within the section, take the first
exact match ahead of any ordinal or unique-section fallback. Keep optional
citations, populated closing hymns and offering roles distinct. Plain Hangul
syllables, lowercase ASCII letters, digits and spaces can bypass Unicode
normalization. All other labels use the existing search rules.

For a grouped song pick, the result list can supply its projection once
to the synchronous click handler when the result node, row index and
editor still match. Reproject after selecting the new song. The title
refresh can supply its
projected rows to the draft capture and the matching element patch only.
Expire the handoff at the next timer turn or consume it during preparation,
whichever comes first. Recheck service, client, active tab, row identity,
catalog, service types, deletion markers and serialized editor values.
Structural edits and mismatches require fresh projection. Keep the validated
item signature check, snapshot capture, canonical commit and retry protocol.
After the RPC, compare the current editor against the consumed stamp.
Read live rows directly only for an exact match. Exclude the committed
source document and document history from the template signature, but
retain other source metadata. Reproject on any mismatch. Always compare
the current target against the submitted signature and preserve sibling
edits. The final clean fingerprint uses the updated canonical rows.
Full saves do not consume a song pick.

## 예배 복구본 열기

예배와 송출의 현재 예배 영역에서 더보기 → 복구본을 직접 선택할 때만 비교창을 연다.
현재 입력과 같은 사본은 비교 목록에서 제외한다. 다른 사본이 없으면 메뉴 안에서 안내한다.
자동 보관과 저장 실패·충돌 안내는 유지한다. 복구 후에도 직접 저장해야 서버 예배에 반영된다.

## 예배 유형별 서버 기본값 · 2027-01-02

운영 기준은 `mindex_worship_service_types.config.worshipPlansV1`이다.
연결 시 유형 목록을 서버에서 읽고 동일한 자료로 홈, 예배 편집, 템플릿 조회,
자동 생성 대상을 계산한다. `mindex_worship_templates`의 과거 초안과 기존
`orderTemplate`은 보존한다. 예배 저장은 기존 atomic RPC를 유지한다.

- 한 유형에 날짜 구간별 설정을 배열로 둔다. `from`과 선택적인 `until`은
  예배일 기준 양 끝을 포함한다. `variant`는 일반 regular, 온세대 all,
  삼삼오오 3355로 구분한다. 같은 구분의 기간이 겹치면 해당 유형의
  자동 생성을 보류한다. 유형 목록 조회 실패 시에도 자동 생성을 보류한다.
  날짜 미지정, 해당 기간의 설정 부재, 과거 예배에는 앱 기본 규칙이 남는다.
- `order`는 해당 예배의 섹션 키 전체를 중복 없이 나열한다. 화면에 필요한
  섹션 집합과 다르면 기존 순서를 사용한다. 개별 예배의 명시 순서, 교회력,
  설교자가 결정하는 축도와 주기도문, 부서 자동 생성 허용 조건을 유지한다.
- `slots`는 section과 label로 대상을 지정한다. person, text, mode,
  앱에 포함된 assets 경로, songs를 설정할 수 있다. 각 곡은 title과 선택적인
  hymnNo, form, strength를 갖는다. 여러 곡은 순서대로 연결하고 예배마다
  별도 그룹 ID를 생성한다. 기존 수동 선곡·버전·송폼과 삭제한 항목을 보존한다.
  찬양 DB의 원문과 곡 자체의 송폼을 변경하지 않는다.
- `hours`는 start와 end, `auto: false`는 자동 생성 중단, `skip`은 제외일
  목록이다. 기존 생성 후보에만 적용한다. `ministers`는 sermon, offeringPrayer,
  benediction, `team`은 찬양팀, `rotation`은 1부 교대 기준일과 순번,
  `creationSermon`은 어린이부 신규 생성 시 설교자를 지정한다.
- 2027년 일반 3부의 입례 연결은 12월 31일까지다. 다음 해 기준을 정할 때
  새 구간을 추가한다. 온세대에는 일반 3부 입례 연결을 넣지 않는다.

### 운영 변경과 원복

1. 대상 유형의 최신 id와 config 전체를 읽는다. 비공개 원본을 보존한다.
   현재 앱의 템플릿 화면은 조회 전용이다. 서버 운영자는 기존 설정 경로를 쓴다.
2. 변경할 구간을 분리하고 다른 구간과 기존 config 키를 보존한다.
   `parseWorshipPlans` 검증, 실제 유형별 생성 결과와 편집 후 재열기 비교를 거친다.
3. 기존 앱 연결에서 config만 PATCH한다. id 일치와 원본 config의 JSON 동등
   조건을 모두 사용한다. 응답 누락이나 충돌은 최신 설정을 먼저 재조회한다.
   확인 전 재전송하거나 다른 사람의 변경을 덮지 않는다.
4. 독립 세션에서 변경값과 비대상 필드가 일치하는지 확인한다. 원복 시에도
   최신 설정을 다시 읽고 대상 구간만 같은 CAS로 복구한다. 이미 작성한 개별
   예배 변경은 별도 요청과 해당 예배의 최신 revision이 필요하다.
5. `python3 tests/smoke_worship_plans.py`로 합성 설정을 검증한다.
   서버 데이터 적용, 클라이언트 CI와 공개 배포, 실제 공개 앱 확인을 따로 기록한다.

## 자동 생성 소유권과 특수 예배 · 2027-01-02

예약 실행은 [게이트웨이 실행 절차](../tools/mindex-edge/README.md#예배-예약-실행)를
따른다. 운영 전환은 별도다. 서버 모드에서는 기기 접속과 무관하게 서울 시각으로
다음 수요·금요·주일 예배를 판정하고 비어 있는 회차만 atomic create로 만든다.
앱은 유형 응답의 최상위 server_schedule 표시를 읽으면 접속 시 자동 생성을
생략한다. 이 값은 저장용 config에 포함하지 않는다. 수동 작성·수정, 송출,
재생·캐시와 렌더링은 앱에 남긴다. 이미 생성한 회차는 다시 작성하지 않는다.

금요 유형의 config.fridayScheduleV1은 from, 선택적 until, 첫째부터 다섯째까지의
weeks 배열과 날짜별 dates를 가진다. 허용값은 regular, monthly, culture, 3355,
district-union, skip이다. 날짜 예외가 우선한다. 해당 기간 밖은 기존 판정을
유지한다. 2027년 1월 1일은 생략하고 8일은 구역연합예배로 지정한다. 예외일은
금요일이어야 한다. 잘못된 설정이면 해당 금요 후보를 보류한다.
교회력의 온세대·부서 야외/문화예배, 어린이부·유치부 허용 설정, 교대 순번,
실제 담당자와 이전 부서 광고는 공통 생성 규칙으로 처리한다. 유치부 순서는
어린이부의 봉헌 항목 그룹화와 독립적이다. 두 부서의 찬양 분류는 CCM을 쓴다.

### 2027 일반 3부와 연결 찬양

일반 3부 연간 계획의 ready 다음에 기존 creed를 한 번만 배치한다. 슬롯의 sectionTitle은 섹션과 도입 제목(예배의 부름)에 적용하고 엘리먼트 label(사도신경)은 유지한다. 온세대 계획은 별도다.
연결 찬양의 orderTitle은 순서명, title은 곡명이다. 생성과 수동 연결에서 둘을 구분하며 과거 데이터에 순서명이 없거나 곡명과 같으면 엘리먼트 이름 또는 찬양 번호 범위를 사용한다.

### 2027년 예배 명칭과 일정

예배일 기준 worshipPlansV1의 displayName은 기본 예배명, firstWeekAlias는 그 달 1~7일 중 해당 요일에 새로 생성하는 예배의 별명이다. 직접 지정한 별명과 회차별 송출 설정이 먼저 적용된다. output은 clean 또는 chromakey다.

- 수요기도회는 첫 수요일에 온세대 월삭예배를 붙인다. 금요오픈예배의 구역연합은 서버에서 날짜로 지정한다.
- 1월 8일의 기존 monthly 행은 구버전 중복 생성 방지를 위해 ID와 저장 유형을 보존한다. friday_variant가 district-union이면 로드와 일정 중복 검사에서 금요일로 취급한다.
- 독립적인 주일예배 [4부]는 auto=false로 지정해 특별한 날에만 만든다. 1월 3일 특별 4부는 13시 30분이다. 1월 10일부터 13시 10분 청년부 한 건이 평소 4부다. 청년부 주보, 광고 복사, 기도자 연결은 같은 유형으로 유지한다.

### 첫 수요일 월삭예배 순서

2027년 2월부터 수요기도회 계획의 firstWeekTemplate이 monthly이면 첫 수요일에 월삭예배의 순서와 해당 날짜의 월삭 설정을 사용한다. 수요일 유형과 시간은 유지한다. 자동 생성 시 source_ref.order_template에도 양식을 기록한다. 첫 수요일 이외에는 일반 순서를 적용하고 별도 부제가 있는 특별예배는 기존 순서를 유지한다. 1월 6일에 입력한 담당자와 헌신기관은 복사하지 않는다.

### 일반 수요기도회와 금요오픈예배

다가오는 예배 목록과 홈 최초 미리보기는 날짜별 계획의 정식 명칭을 위에, 부제를 아래 괄호 안에 표시한다. 2027년 1월 6일은 수요기도회(온세대 월삭예배), 1월 8일은 금요오픈예배(구역장파송예배)다.

2027년 일반 수요기도회에는 orderTemplate=friday로 기존 금요기도회 순서를 적용한다. 일반 금요오픈예배에는 orderTemplate=wednesday로 기존 수요예배 순서를 적용한다. 순서 양식만 한 번 선택하며 시간, 담당자, 송출 방식과 예배 유형은 해당 요일 기준이다. 첫 수요일 월삭 설정, 별도 부제, 구역연합과 특별 금요 유형이 일반 규칙보다 우선한다.
