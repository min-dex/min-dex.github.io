## Praise catalog display and search

Repeated list reads reuse one display index and the last filter's sort order per
catalog array. Check record identity, order, ID, native status, eligibility,
same-song links, title and hymn number before reuse. Reproject current fields
from the original records, never persist display groups. Filter membership is
checked on every read. Global search keeps the best eight distinct groups,
preserving score, title order, stable ties and the actual matching variant.
Explicit hymnal editions remain separate. Covered by `smoke_praise_groups.py`.

## Search projection ·2026-12-21

Indexed catalogs above 400 records use get_praise_catalog_search_v1 in batches of at most 200. Only cold lightweight reads without a previous snapshot may use five workers. Full and delta reads keep the three-worker limit. Search uses the same title, edition, incipit, full lyric text, media and group fields. The projection excludes provenance, hymn analysis and redundant form identifiers/import fields. It retains stable form IDs. Search snapshots have a separate cache namespace and never authorize writes. A missing RPC falls back to exact full reads. The editor coalesces a targeted original read before editing, rejects stale responses and retains complete records at the same revision during list refresh. Existing linked worship reads continue to fetch full selected songs. No changes to the old reader or worship write RPCs.

A single-record update copies incoming rows only, reuses private unchanged rows and rebuilds the ID and alias indexes. Detached reads protect earlier catalogs and editor drafts. Same-revision hydration can transfer a verified receipt when all canonical IDs still match. A partial record cannot replace a full record at the same revision. Stale revisions cannot replace newer rows.

## Indexed catalog transport candidate ·2026-11-06

A server that advertises `catalogIndex: 1` may supply a manifest-bound, ordered
list of active record IDs and revisions from one SQL statement snapshot. The client
validates the exact count, identity and revision domain. It requests only IDs
missing from a checksum-verified same-project, same-epoch snapshot or with a
changed revision. Removed IDs disappear by rebuilding in index order. The batch RPC uses exact active IDs so historical aliases and tombstones cannot
enter the catalog. Cold profiles use the same index to request disjoint batches of at most 200 IDs,
with at most three full reads or five cold search reads in flight. On cancellation or missing search RPC the extra workers retire. Failed batches from those workers drain under the three-worker limit after in-flight work settles. SQLSTATE 57014 reduces the shared size for
queued batches and subdivisions to 50, then 25. Workers already in flight
finish without restarting successful work. The client
requires the expected ID and revision for every fetched row, validates the
complete catalog and checks fresh final status before installation. It drains
failed workers before falling back to the existing range transport.

A separately reviewed additive server migration installs the index and batch RPC. The existing clients
continue to accept status responses with the new optional capability, and the
new client retains the old path on servers without it. Apply only after the
live function definitions, read roles and revision invariants have been
reviewed. All writes that change a published payload must advance its revision
or change epoch. The explicit rollback removes the capability and index only.
The isolated PostgreSQL and browser fixtures verify payload parity, access,
maintenance, read errors, cache corruption and migration rollback. Synthetic
transfer reductions require public measurement before making latency claims.
The optional public probe counts by-ID requests without retaining IDs, and can
seed a disposable local snapshot with one stale revision.

## Private activation snapshot ownership ·2026-11-06

`loadActivation` keeps validated prepared records inside its private pending/
snapshot maps without cloning the same whole catalog between those two internal
containers. A memory hit likewise reuses the private prepared input. Every
external caller still receives a detached records/status copy and a separate
repository. Concurrent consumers, later editable returns and failed activations
cannot mutate another consumer or a retained snapshot. The persistent cache
writer only serializes these internal server records; it never mutates them.
Catalog validation, public `createCatalog` defensive copies, checksum, fresh
status/manifest/count checks, dirty/client checks and all save paths are unchanged.

Same-source Chromium/WebKit comparisons retain identical full catalog hashes.
Cold/restarted initialization removes one whole-array copy; repeat in-session
activation removes two internal whole-array copies while retaining one required
consumer copy. Measured clone CPU was reduced by about22–45ms in these samples,
not seconds of network latency. Do not attribute cold wall-time variation to this
small CPU change. Regression: `test_catalog_cache_activation.cjs` and real IDB
`smoke_catalog_read_cache.py`. Optional `measure_home_entry.py --profile-phases`
records static resources, response-header wait, parse/clone CPU and long tasks;
measurement hooks affect timing and are absent from production.
`--include-invalidated` changes only its disposable local cache signature to
exercise the full-read fallback; it never changes a production manifest.

## Verified reload read-cache ·2026-11-05

Anonymous/public clients may explicitly opt into a disposable committed catalog
snapshot in `mindex.catalog-cache.js`. A SHA-256 connection key scopes it to the
project URL and public connection key without storing the key in plaintext.
Authentication-required connections retain memory-only activation. Every startup
still requires a fresh successful native protocol/ID-format/epoch/manifest/count
response. There is no offline or TTL trust. Matching disk snapshots also require
schema/size/checksum/count/strict-ID-order and full catalog validation before any
adoption. Selected readers, presenter preflight, dirty/client guards and the
atomic save path remain authoritative. Only validated server reads are cached;
forms, editor drafts and recovery journals are never written to this cache.

Cache failure is a miss, not an app failure. Reads are bounded to250ms; writes
are background work with a64MiB cap. Clear/failure generations prevent pending
writes from resurrecting a removed cache. Source changes require a new schema
if their representation/validation cannot safely read old snapshots. The existing
parallel full read and final manifest check remain the uncached fallback.
`test_catalog_cache_activation.cjs` and real Chromium/WebKit
`smoke_catalog_read_cache.py` cover these boundaries. Measure a truly empty
profile separately from a restarted profile with HTTP cache and a matching
snapshot; do not call a warm connection measurement a first-visit improvement.

## Bounded cold catalog reads ·2026-11-05

Catalogs above400 records use three lexical keyset ranges through the existing
read-only RPC: (start, SONG-HYMN-N), (SONG-HYMN-N, SONG-HYMN-T), and
(SONG-HYMN-T, end). The boundary strings cannot be valid IDs. This covers all
supported ID forms, including sparse ranges and legacy IDs; it does not infer
an ID list from counts. Each range has at most one request in flight. Full pages
are validated before boundary overlap is dropped, then ranges concatenate in
order. Exact total count, strict global ID order, catalog validation and fresh
final epoch/manifest checks precede installation. Every worker settles before
failure is exposed, so retries cannot overlap abandoned workers. Small catalogs
retain serial reads. Each range retains same-cursor timeout fallback200→100→25.
The range reader introduces no new API, schema or permission change. The optional
reload read-cache above is a separate transport path. Selected-record reads,
presenter preflight and the existing draft/client guards remain authoritative.
Regression: `test_parallel_catalog.cjs`, existing activation browser suite.

## Home startup read overlap ·2026-11-05

Native catalog reads use the existing server-supported maximum of200 records per
page. SQL timeout57014 reduces the page at the same cursor to100, then25; a
further failure stops. Every record/order/count and final epoch/manifest check
remains mandatory. No new RPC, DB/schema/permission or operational-data change.

At home startup, service-type/list reads may start detached while the full native
catalog is loading. `mindex.service-entry.js` owns a one-use, client-bound receipt;
`app.js` still waits for ID activation before adopting services or projecting any
worship items. Early errors settle immediately, and activation failure/navigation
away discards the receipt. Client changes cannot install a previous response.
Other module startup and explicit presenter freshness reads retain their paths.

The home overview reads service metadata only. Unopened upcoming service bodies
are deferred until the weekly dashboard or a service is entered. Weekly reads
reuse the per-service coalescing loader with at most three workers; loading and
retry states must precede real saved-row rendering. Protected local surfaces,
service collections, forms and presenter transport remain intact.

The home summary starts the lightweight Bible edition query alongside catalog
activation. Its 15-second budget belongs to that request. Praise counts still
wait for activation and use the verified logical catalog, or a separate
15-second budget for the legacy HEAD count. Either result can succeed when the
other fails. Adoption remains bound to the active connection.
Logical group counts, selected readers, drafts, forms, transport and save paths
are preserved. Regression coverage: `test_initial_worship_reads.cjs`,
`smoke_single_song_activation.py`, `smoke_home_startup_budget.py`.

## Verified in-session catalog reuse ·2026-11-05

The native bootstrap still completes and validates the entire catalog before home
or service projection. Within the same client session, a fresh successful
`get_praise_storage_status_v1` response with matching protocol, epoch, manifest and
recordCount can reuse that validated snapshot. This is not an offline/TTL cache.
Concurrent activation reads coalesce; every consumer gets independent records and
a repository. Changed status refetches all pages with the existing bounded timeout
retry and final manifest check. Failure/maintenance clears trust and fails closed.

The initial Praise list can use its installed full catalog after the same fresh
status check instead of rereading every record. Replacement catalog/repository,
client changes, saves or dirty input disqualify this shortcut. Check those guards
again after the status response. Explicit record reads and presenter preflight
remain authoritative; no changes to saves, lyric/form normalization or media state.
Synthetic regression coverage is registered in `smoke_single_song_activation.py`.

## Production checkpoint ·2026-10-25

Native activation completed:1662 records, epoch2, 4-4-4-4. Compatible client
b3b1e61e passed branch40115705179 and main40116326866 attempt2, all four
checks and Pages;12 public files matched. Complete1662-record/11-table readback
matched expected rows, including exact Unicode after a scoped four-document
repair.6751 lyric units and38 audio sets are unchanged.846 element references
and86 source documents migrated;132 affected service revisions advanced once.
Historical payloads and legacy tables remain. The nullable-reference history
comparison repair preserves all other fields and array order strictly.
Transactional native create/save/read/delete passed without retained test data.

Follow-up pending: native catalog initialization must precede home/service
projection. The correction restores today's seven services' linked titles in
local read-only verification. Browser legacy-state migration diagnostics are
still being checked; do not claim complete public UI validation yet.
Private evidence: backups/20261025-id4444/. Another authorized task has saved
since activation: no blind rollback; preserve subsequent changes.

The following is the historical preparation checkpoint, not current phase.

# Single-ID release - 2026-10-25

Status: production preparation and 1662-record staging verified in legacy phase; native cutover has NOT occurred.

The deployed older client is not yet compatible with SONG-HYMN-N001-0001 IDs.
The operator's failed 01 committed the scoped backup, store and worship column;
lifecycle ownership transfer failed because postgres is not a superuser.
Initial operator readback confirmed no writer role, issued_ids or rollout table.
The corrected resume SQL now passed in production, followed by all19 editor-sized
imports and an exact catalog hash check (1662 records, legacy phase, epoch0).
Do not rerun old 01 or use old 02–04. The new resume migration requires this
exact empty partial state and performs lifecycle/rollout in one transaction.
Temporary SET/INHERIT membership and schema CREATE are revoked before commit.
Administrator EXECUTE grant options remain for controlled activation/rollback.

Current mapping: SONG-HYMN-Nnnn-0001 / SONG-HYMN-Tnnn-0001,
SONG-CONT-nnnn-vvvv / SONG-CHLD-nnnn-vvvv. Existing canonical groups
share the CONT/CHLD sequence with distinct final version numbers; no parent
record is introduced. Hymn limits are N001–645 and T001–558. Zero numbers
and overflow are rejected; reserved old candidate numbers are not recycled.
Worship service IDs remain UUIDs: this package only migrates Praise references.

Private package and non-superuser full rehearsal:
`backups/20261025-id4444/`. Latest readback matches the frozen source content.
1662 records, 6751 lyric units, 38 audio sets; reference-only changes affect
86 service rows and 846 elements. Exact full-row rollback, source/catalog drift,
old-client write fencing, private backup denial, ID allocation/variant/delete,
and rollback refusal after native client writes pass in local PostgreSQL18.4.
The full cutover/rollback evidence remains a local rehearsal, separate from
production preparation and staging confirmation.
Final activation requires verified compatible client publication first.


User approved scoped backup and rollback verification before actual migration.
Storage blobs are unchanged. Private evidence is outside version control under
`backups/20261024-single-id-production/`. Never publish snapshots or import SQL.

The rehearsal contains 1,662 records and 6,751 lyric units. Reference changes
affect 86 service rows and 846 element rows; all other captured content compares
exactly. Eleven public tables are captured. Original functions, triggers and
permissions are backed up privately before installation. Final row backups
are captured under locks and drift guards in the cutover transaction.

Exact prepared SQL passed cutover, full row rollback and re-cutover against
isolated PostgreSQL 18.4 with supplied production schema and permissions
(production is 17.6). Separate tests cover native writes and old-client fencing.
Private recovery rows are inaccessible to anonymous clients.

Rollback before native user writes restores original references and legacy
phase; additive schema remains inactive. Native user writes prohibit blind
rollback and require forward recovery. Existing private recovery history is
not rewritten or deleted. Its contents are not copied into local rehearsal.

All required GitHub checks must pass for the combined exact SHA. Publish the
dual-compatible client in legacy phase, then atomically activate the verified
catalog and references. Read back content and exercise only disposable test
records. Keep the release queue ticket through readback.

Native worship requests now freeze the single-song protocol before durable journaling,
including creation/save/deletion of services without praise rows. Existing uncertain
requests remain byte-identical on retry; no transport-time payload mutation occurs.

## Imported empty-record deletion compatibility ·2026-10-25

The lifecycle deletion guard formerly treated imported technical defaults as user
content. The scoped migration ignores only exact default version labels, order 1,
empty lyric signature and the audio-support flag. Imported creation time must
match source provenance and legacy source ID; source count must be 1 and match
provenance; normalized title must equal the current title without spaces and the
source title must be unchanged. Unknown or meaningful fields remain protected.
No fields are stripped or saved before deletion. Existing reference/history,
related-record, CAS, transaction and receipt checks remain byte-identical.
Private source backups and pre/post operational evidence stay outside Git.
The lifecycle PostgreSQL test covers the imported empty shape, meaningful-value
counterexamples, incoming references, CAS, permission attributes and rollback.
Production application and actual cleanup require their separate verification;
a successful local test does not establish either.

Home renders completed song and edition totals independently. Slow catalog
activation does not hide an already available edition total. Results from a
replaced connection are ignored.

### 첫 실행 찬양 목록

초기 화면은 `catalogOnly`로 검증된 검색 목록의 내부 행을 직접 색인한다. 원본 배열은 노출하지 않는다. 편집용 곡과 개별 조회 결과, 상태, 저장소 인스턴스는 호출자별로 분리한다. 기존 배열을 요청하는 호출자는 계속 독립 복사본을 받는다. 목록 검증, 캐시 범위, 저장 전 상세 조회 조건은 그대로 유지한다.

### 검색 목록의 지연·일시 오류 처리

경량 검색 한 묶음에 250ms 이상 걸리면 이번 조회 동안 추가 두 작업자는 현재 응답을 마친 후 새 묶음을 가져가지 않는다. 이후 동시 요청 수는 최대 3개다. SQLSTATE 57014는 기존 50곡·25곡 분할을 먼저 적용한다. 25곡 이하에서도 취소되면 전체 조회로 전환하지 않는다.

HTTP 500·502·503·504로 실패한 묶음이 한두 개이고 사용 가능한 행이 있으면 기존 작업이 끝나고 200ms 후 해당 ID만 순서대로 한 번 재시도한다. 세 번째 오류, 재시도 실패, 네트워크 단절, 요청 취소, HTTP 401·403·429는 처리 중인 작업을 마친 후 중단한다. 이 경우 더 큰 범위 조회로 대체하거나 불완전한 목록을 설치하지 않는다. 조회 함수 미설치 시 기존 호환 경로와 최종 상태 검증은 유지한다.

### 초기 검색의 요청 간격과 읽기 캐시

이전 스냅샷이 없는 경량 검색에서 4묶음 이상이면 첫 요청을 먼저 보내 CORS 사전 요청을 재사용할 시간을 준다. 25ms 뒤에 작업자 둘을 추가하고, 다시 35ms 뒤에도 대기 중인 묶음이 있고 오류·지연 제한이 없을 때만 나머지 두 작업자가 합류한다. 검색 목록의 ID, 리비전, 최종 manifest 검사는 이전과 동일하다. 전체 행과 변경분은 세 요청 상한을 유지한다.

화면용 검색 색인을 처음 구성할 때는 캐시 쓰기 순서를 먼저 예약하고 두 번째 animation frame에서 JSON 변환과 체크섬 계산을 시작한다. 프레임이 멈추면 500ms 타이머로 대체한다. 대기 중 삭제·새 쓰기가 들어오면 이전 작업은 변환 전과 실제 기록 전에 중단한다. 이 캐시는 저장 초안·복구 이력과 독립적이다.

### 2026-12-22 운영 검색 목록 계산

`2026-12-22-praise-search-projection.sql`은 기존 `get_praise_catalog_search_v1(text[],text)`의 JSONB 키 제거를 배열 연산으로 묶고 forms를 jsonb_set으로 교체한다. 작업 전 함수 본문이 예상한 버전인지 확인하며 원복은 같은 이름의 -rollback.sql을 사용한다. 권한, 소유자, 검색 경로, 200곡 상한, native·epoch 검사와 정렬은 유지한다. 실제 운영 10묶음의 1,905개 결과가 기존 계산과 동일하고 201곡 요청은 거절됨을 확인했다.

캐시 없는 Chromium 6회씩의 검색 RPC 60건에서 pg_stat_statements 누적 실행 시간 차이는 5,376.15ms에서 4,089.92ms로 감소했다. 병렬 요청의 실행 시간 합은 벽시계 소요 시간이 아니다. 브라우저 요청 전송 완료부터 응답 헤더 도착까지의 시간에서 같은 호출 집합의 DB 실행 시간을 빼면 DB 계획·연결 대기·API 처리·네트워크가 모두 남는다. 이를 순수 네트워크 시간으로 해석하지 않는다.

### 공개 목록의 첫 실행 · 2026-12-22

로그인이 필요 없는 연결은 저장소 초기화와 공개 찬양 검색 목록 준비를 함께 시작한다. 같은 클라이언트의 첫 public 검색 전용 catalogOnly 요청만 진행 중이거나 완료 후 1초 이내인 결과를 한 번 인수한다. 화면 상태 반영은 기존 초기화 및 클라이언트 확인 뒤에만 허용한다. 계정별 캐시, 전체 레코드 요청과 공유하지 않으며 다음 조회는 서버 상태를 다시 확인한다. 묶음당 200곡 제한, 순서·리비전 검증 및 최종 manifest 확인을 유지한다.

### 2026-12-22 경량 검색 400곡 실험 및 원복

신규 Chromium 프로필로 1,905곡과 예배 225건을 확인하며 200곡·400곡을 각 8회 교차 측정했다. 검색은 10건→5건, 검색 묶음의 첫 요청부터 최종 수신까지 중앙값은 398ms→380ms였다. 클라이언트 연결 직후부터 화면 준비까지 중앙값은 973ms→1,148ms, 1초 초과는 4회→5회였다. 검색 전 대기 편차도 커 전체 지연 원인을 묶음 크기로 단정할 수 없다. 운영 함수와 앱 코드는 기존 200곡으로 원복했다. 캐시 없이 1,905곡을 받을 때 200곡 상한 및 마지막 상태 검사를 지키고 같은 manifest 재조회에서는 상태만 한 번 확인한다.

### 찬양 검색 경량 목록 실험 (로컬 전용)

- 테스트 DB의 `tests/helpers/praise-catalog-brief.sql`만 사용한다. 운영 함수·권한·데이터는 유지한다.
- 검색 전용 활성화에서 인덱스의 `brief === 1`일 때만 `get_praise_catalog_brief_v1`을 최대 200곡씩 요청한다. 표시가 없으면 기존 검색을 바로 사용하고 PGRST202이면 기존 검색으로 복귀한다. ID·revision·epoch·manifest 검사는 유지한다.
- 가사 중간 문장 검색과 첫 소절 구분을 위해 가사와 파트 ID·유형·번호·변형·라벨·검토 상태를 유지한다. 제목·판본·연관곡과 음원 URL·지문·길이는 목록에서 사용한다.
- 편집 진입 시 해당 곡의 원본을 읽고, 예배에 음원이 있는 경량 곡을 연결하면 타이밍을 포함한 상세 자료를 요청한다. 검색 전용 레코드의 직접 저장은 차단한다.
- 새 목록을 검증할 때 만든 색인은 해당 활성화의 초기 화면에서 재사용한다. 최종 epoch·manifest·건수 확인을 통과한 뒤에만 노출한다. 편집용 곡은 원본과 분리된 복사본에서 연관곡 목록을 재사용하며, 곡과 판본의 분류 배열은 따로 둔다.

### 최초 찬양 조회 통합 실험 (로컬 전용)

- 로컬 호스트에서 `MINDEX_LOCAL_CATALOG_BOOT === true`를 명시한 공개 검색 초기화에만 적용한다. 메모리 스냅샷이 없고 IndexedDB의 캐시 DB가 존재하지 않는다고 확인된 경우 테스트 함수 `get_praise_catalog_boot_v1`으로 상태와 색인을 함께 읽는다. 캐시 DB가 이미 있거나 확인 불가·시간 초과이면 기존 경로를 사용한다.
- 로컬 PostgreSQL 테스트 함수는 삭제되지 않은 행의 건수·리비전 목록·manifest를 한 번의 집계로 생성한다. 기존 상태 응답과 같은 필드 및 정렬을 유지하고, native 상태에서 400곡을 초과할 때만 색인을 반환한다. 운영 등록과 실행 권한 부여는 없다. PGRST202이면 기존 상태 조회로 복귀한다. 기존 epoch·manifest·행 수·ID·revision 검증과 조회 후 최종 상태 확인을 유지한다.
- 캐시 없는 1,905곡 합성 데이터 기준 상태·색인 1회 + 검색 10회 + 최종 확인 1회다. 기존 경로 13회와 캐시 일치 시 상태 확인 1회도 따로 검증한다. 첫 검색은 작업자 1개로 시작해 25ms 뒤 3개, 다시 35ms 뒤 최대 5개까지 허용한다.
- 로컬 성능 측정은 가로채기 없는 Chromium의 요청 번호로 Resource Timing과 루프백 서버 기록을 연결한다. 전송 전 대기는 requestStart − startTime, 전송 후 첫 응답은 responseStart − requestStart다. 서버 처리 시간은 서버가 요청을 받아 응답 헤더를 준비할 때까지로, 첫 응답 시간에 포함된다. 로컬 HTTP 서버의 gzip 동기·비동기 비교는 운영 서버의 압축 방식이나 성능을 입증하지 않는다.

### 로컬 검색 응답과 초기 목록 생성

- 테스트 전용 `get_praise_catalog_brief_v1`은 각 행을 ID, revision, 곡 메타데이터, legacy, 연관곡, 이전 ID, 판본, 음원 요약, 파트 순으로 전달한다. 곡·판본은 각각 8개 필드, 파트는 7개 필드다. 필드 순서는 `tests/helpers/praise-catalog-brief.sql`과 `expandBriefRow`에서 함께 관리한다.
- 위치 기반 배열은 응답을 받은 직후 기존 검색 전용 객체로 변환한다. 화면과 캐시에는 이전과 동일한 필드명을 사용하며 편집·저장 전에 상세 원본을 읽는다. 기존 검색 RPC와 배열 RPC에서 새로 받은 검색 전용 행만 JSON 트리로 복사하고, 일반 원본·기존 캐시는 기존 복사 경로를 유지한다.
- SQL과 실제 JS 디코더 간 필드 일치·중첩 편집 분리는 격리 PostgreSQL 검사 `tests/test_catalog_index_postgres.mjs`에서 확인한다. `tests/smoke_catalog_read_cache.py`는 첫 실행, 캐시 적중, 가사 검색, 음원 상세 전환을 검사한다.

- 검색 응답 지연으로 동시 조회를 3개로 제한한 뒤 남은 600곡 이하는 기존 요청 수 안에서 균등 분할한다. 취소로 50·25곡으로 감축한 경우에는 적용하지 않는다. 운영 측정의 전송 후 첫 응답 대기는 네트워크와 게이트웨이 시간을 포함하며 DB 실행 시간으로 해석하지 않는다.

### 격리 PostgreSQL 검색 행 사전 계산 실험

- 운영 마이그레이션과 분리한다. tests/helpers/praise-catalog-brief.sql의 brief_source 뷰로 직접 조회와 사전 계산이 동일한 필드 순서를 사용한다. tests/helpers/praise-catalog-precompute.sql은 이 뷰를 설치한 테스트 DB에서만 사용한다. 앱 RPC 선택과 운영 권한은 바꾸지 않는다.
- 초기 적재와 트리거 설치는 같은 트랜잭션에서 원본 쓰기를 잠시 잠근다. 이후 원본과 함께 변경된 행만 갱신하며 삭제·복원·롤백도 같은 트랜잭션을 따른다. 쓰기 실패 시 해당 트랜잭션 전체가 취소된다. 검색 결과는 원본 편집에 사용할 수 없다.
- 기존 격리 검사 tests/test_catalog_index_postgres.mjs에서 결과 동일성, 200곡 제한, epoch·점검 모드, 역할 접근 거부, 갱신된 행의 xmin, 다른 연결의 커밋 전 조회, 삭제·복원·롤백을 검증한다. 일반 브라우저 검사와 별도로 WORSHIP_TEST_ENGINE=postgres, WORSHIP_TEST_PG_VERSION=17.6 및 격리 의존성 PGLITE_ROOT를 지정해 실행한다.
- 성능 비교는 브라우저 저장소가 빈 상태에서 로컬 boot 1회, 검색 10회, 최종 확인 1회를 양쪽에 동일하게 사용한다. 검색 DB 호출 누적 시간은 병렬 작업의 합계다. PostgreSQL 버퍼가 비어 있는 첫 실행이나 외부망의 응답 지연을 재현하지 않는다.

### 운영 검색 데이터 사전 계산 · 2026-12-22

- 2026-12-22-praise-search-precompute.sql 적용. 기존 get_praise_catalog_search_v1의 JSONB 형식, 200곡 상한, epoch·native 확인과 실행 권한을 유지한다. private search61은 source61의 계산 결과를 저장한다. 원본 변경·삭제·복원과 함께 같은 트랜잭션에서 갱신한다. 원본 테이블 초기화에도 대응한다. anon·authenticated의 새 객체 직접 접근은 허용하지 않는다.
- 적용 전 함수 본문과 모든 묶음 결과를 검사한다. 적용 후 1,905행 불일치 0건, 트리거 2개 활성, 직접 접근 없음. 2026-12-22-praise-search-precompute-rollback.sql은 적용 버전의 본문을 확인한 뒤 이전 함수를 복원하고 파생 객체만 정리한다. 격리 PostgreSQL에서 변경 및 원복을 검증했다.
- 같은 로컬 앱에서 운영 조회만 허용한 Chromium 신규 컨텍스트 각 40회. 연결 클라이언트 생성 직후부터 화면 준비까지 중앙값 817.3→627.6ms, P95 1574.5→799.9ms, 1초 초과 7→1회. 찬양 13요청 중 검색 10요청의 구간 중앙값 391.3→274.7ms. 순차 측정이므로 네트워크 편차도 포함한다. 앱 배포 없음.

### 첫 요청 전 대기와 상태 모듈

- 컨트롤러의 기존 modulepreload 목록에 mindex.server-state.mjs를 추가한다. 서버 저장소가 동적으로 가져오는 릴리스 버전 URL을 사용한다. 출력 창에는 추가하지 않는다. 선택한 버전의 모듈을 가져올 때 같은 URL을 한 번만 받는지 tests/smoke_boot_content_hash.py로 확인한다. 별도 handoff 모듈의 버전 없는 참조는 기존대로 유지한다.
- 실서버 첫 실행 시간 측정은 로컬 응답 서버에서 고정 앱을 제공하고, CSP와 요청 메서드·경로 허용 목록으로 읽기만 허용한다. 브라우저 네트워크 가로채기와 직접 연결의 수치를 섞지 않는다. POST 전송 전 구간에는 브라우저의 OPTIONS와 그 안의 연결 수립이 겹친다. 사전 요청을 제외한 잔여 시간은 순수 브라우저 CPU 시간으로 단정하지 않는다.
- 1,905곡·225예배, 신규 Chromium 컨텍스트 각 80회 직접 연결 교차 비교. 첫 상태 저장소 조회 시작 간격의 P95는 40.2→24.9ms. 전체 준비 중앙값 659.8→662.3ms, P95 1057.6→1027.5ms, 1초 초과 6→5회. 전체 준비 속도의 유의미한 개선은 확인하지 못했다.

### 첫 검색 사전 요청 재사용

- 이전 실험은 실행 내내 캐시를 끈 상태로 검색 POST 10회마다 OPTIONS가 반복됐다. 이번에는 매회 빈 Chromium 컨텍스트를 만들고 실행 중에는 기본 CORS 캐시를 허용했다. 이전 5건과 이번 대조군은 별개다.
- 실서버 읽기 전용으로 1,905곡·225예배 각 80회 교차 측정했다. 첫 연결 중앙값은 양쪽 19.1ms, 검색 OPTIONS 총 254→86회, 검색 POST는 실행당 10회로 동일했다. 검색 구간 중앙값 251.4→257.1ms, P95 419.9→356.5ms. 연결 호출 직후부터 데이터 준비 후 두 프레임까지 중앙값 531.4→525.4ms, P95 661.1→640.0ms, 1초 초과 4→0회. 일부 지연은 검색 시작 전부터 발생해 최장 시간 차이를 전부 검색 변경에 귀속할 수 없다.

### 초기 검색 마지막 세 묶음

- 캐시 없는 경량 검색은 느린 연결에서 쓰던 균등 분할을 정상 연결의 남은 600곡 이하에도 적용한다. 200곡 상한과 요청 수를 유지한다. 1,905곡일 때 마지막 505곡을 169·168·168곡으로 나눈다. 변경분·전체 본문과 50·25곡 제한은 기존 경로를 유지한다.
- 새 Chromium 컨텍스트로 실서버 읽기 전용 각 120회 교차 측정. 검색 10회와 1,905곡 결과가 동일했다. 마지막 검색 한 건을 기다리는 시간의 P95는 103.8→53.2ms, 검색 전체 P95는 621.5→605.2ms. 전체 준비 중앙값 556.8→544.4ms, P95 1084.5→1028.6ms, 1초 초과 8→7회. 검색 이전부터 연결 지연이 큰 표본도 있어 최장 시간 차이는 이 변경의 효과로 단정하지 않는다.

### 검색 후반 5묶음 분할 비교 · 미채택

- 직전 1초 초과 7건 모두 검색 구간이 가장 길었다(445~1,936ms). 검색 10회의 압축 응답은 총 약 1.04MB였다. 전송 후 응답 헤더까지와 본문 수신 추정치는 병렬 요청 간에 겹친다. 운영 DB 내부 실행 시간으로 해석하지 않는다.
- 1,905곡·225예배, 새 Chromium 컨텍스트로 운영 읽기만 각 120회 교차 비교. 기존 3묶음 분할과 정상 연결에서 후반 5묶음을 균등 분할하는 실험을 비교했다. 250ms 지연 제한은 그대로 유지했다. 전체 준비 중앙값 560.9→565.9ms, P95 803.4→736.0ms, 1초 초과 2→3회. 후반 5묶음 구간 P95가 260.6→282.6ms로 늘어 기존 분할 유지. 첫 실행의 전후 비교에는 동일 실험의 대조군을 사용한다.

### 검색용 전송 형식 v1 · 로컬 검증, 운영 미적용

- 2026-12-22-praise-search-precompute.sql 이후에만 사용하는 후보가 2026-12-22-praise-search-columns.sql이다. 기존 색인 함수 원문을 검증하고 searchColumns 값 1로 지원 여부를 표시한다. 이전 클라이언트는 표시를 무시한다. 이전 서버 또는 스키마 갱신 중 PGRST202 응답에는 기존 검색 경로를 사용한다. 전체 조회와 편집용 원본 경로는 유지한다.
- search61의 저장 생성 열 packed는 행 갱신 시 JSON 조각을 다시 만든다. 추가 디스크와 쓰기 비용이 생기며 최초 적용 시 테이블 재작성 및 잠금이 필요하다. 실제 적용 전 DB 여유 공간, 소유권, 기존 검색 권한, 잠금 시간을 확인한다. 같은 이름의 -rollback.sql로 색인을 복구하고 새 RPC와 생성 열, 내부 함수만 제거한다.
- get_praise_catalog_columns_v1은 기존 검색 실행 권한을 확인한 anon·authenticated에만 클라이언트 실행 권한을 부여한다. 직접 테이블 권한은 추가하지 않는다. native 단계와 epoch 검사, 200개 상한을 유지한다. 순서대로 곡 기본 필드, metadata, forms를 제외한 content, 파트 일반 필드, 파트 ID, 가사 열을 전송한다. 파트는 곡별 배열로 묶고 원래 순서를 보존한다. 누락 필드가 있는 구형 행은 묶음 전체를 rows로 반환한다. 클라이언트는 배열 길이와 자료형을 검사해 기존 검색 행으로 복원하고 ID·revision·최종 manifest 검사를 거친다.
- tests/test_catalog_index_postgres.mjs의 격리 PostgreSQL 17.6 검사는 원본 검색 행과 전 필드 대조, 누락 가사, 빈 폼, 역할별 권한, maintenance, 원복을 확인한다. tests/smoke_catalog_read_cache.py는 두 브라우저에서 제목·작곡가·가사·미일치 검색 및 서버 호환을 검사한다.
- 운영에서 한 번 읽은 1,905곡과 225예배를 메모리에서 로컬 재생했다. 새 Chromium 컨텍스트 각 120회, 15Mbps 공유 대역폭과 요청당 35ms 대기 모델에서 10회 gzip 검색 본문 1,038,474→889,193B, 연결 호출 직후부터 준비 후 두 프레임까지 중앙값 894.6→818.3ms, P95 1069.7→944.0ms, 1초 초과 14→5회. 매회 곡 목록을 객체 키 정렬 후 해시로 대조했다. 재생은 압축 본문을 재사용하며 운영 API·DB 시간은 포함하지 않는다. 별도 합성 1,905곡 PostgreSQL 17.6에서 10묶음 누적 실행 시간 중앙값은 12회씩 64.6→50.2ms였다.

### 첫 실행의 저장소 확인

- 공개 검색 목록을 메모리 사본 없이 열 때 IndexedDB 존재 여부 확인과 서버 상태 요청을 함께 시작한다. 상태 응답 시점에 DB 부재가 확인됐을 때만 검색용·전체 목록용 디스크 읽기를 건너뛴다. DB 목록 조회가 미지원이거나 실패·미완료인 경우 기존 읽기를 그대로 진행한다. 로그인 범위에는 이 단축 경로를 적용하지 않는다.
- 서버 상태와 최종 manifest 검증, 결과 캐시 쓰기, 재시도와 초안 보존 경로는 유지한다. 로컬 실험용 boot RPC는 기존처럼 명시적 옵션과 빈 DB 확인을 요구한다. tests/test_catalog_index_activation.cjs에서 부재·존재·오류·미완료·계정 범위를 검사한다.
- 홈 단축 유지 후 새 Chromium 컨텍스트로 조건별 84회씩 교차 측정했다. 1,905곡·225예배의 로컬 응답 재생(15Mbps 공유, 요청당 35ms)에서 탐색 시작부터 예배와 찬양 준비까지 중앙값/P95는 기존 823.8/853.7ms, 빈 DB 읽기 생략 817.8/843.0ms, 여기에 실험용 columns를 더하면 738.5/763.9ms였다. 홈 표시 중앙값은 각각 233.2/231.9/233.5ms였다. 모든 조건에서 1초 초과 0회로 지난 지연의 해소 여부는 확정할 수 없다. 운영 서버 실행 시간은 측정에 포함하지 않았다.
