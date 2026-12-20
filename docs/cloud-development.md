# Cloud development handoff · 2026-10-16

## Status

Repository preparation is separate from a published Codex Cloud environment.
The local baseline passes seven Node checks and four Python smoke entry points
(including Chromium/WebKit atomic-save, media retry and startup theme cases).
The same baseline passed on Ubuntu 24.04 in GitHub Actions run 38869180649
(7f2289a2). Environment publication and a real phone-initiated Cloud task are
not yet verified; browser account login is pending. The hourly Biblia monitor
was deleted at user request. Finish/reconcile local work before resuming setup.

## Environment

Use GitHub repository `min-dex/min-dex.github.io`, current `main`, private/Only me
environment. Install script: `bash cloud/setup.sh`. Requires Node 22+, Python 3.12,
venv and Linux browser dependencies. Setup downloads pinned Playwright/Pillow
and browsers; allow their package/download hosts. No Supabase credentials needed.
Run `.cache/cloud-venv/bin/python cloud/check.py` from the repository root.
Do not reuse a Mac virtualenv or copy node_modules into Linux.

The baseline deliberately names reviewed offline tests; never glob-run every
script. Some tests import local sources, need PostgreSQL or perform live writes.
Additional change-scoped checks remain mandatory. Physical mixer output,
macOS/Windows signing and original-source full-corpus comparisons are distinct
from this web gate. The desktop-release workflow retains platform build runners.

## Git and deployment

Work on a task branch, fetch latest main and inspect the diff before integration.
Use Cloud web checks in GitHub Actions as Linux verification. Integrate only after
required checks pass. Pages must use the GitHub Actions publishing source. The Cloud web checks
workflow deploys main only after its offline-web job succeeds; verify that run
and production bytes/version after a release.
Do not claim deployment merely from a successful push. Runtime changes must follow
the existing index.html fallback/mindex-release.json version convention.
No publishing credential belongs in setup scripts, public files or test output.
Cloud GitHub access/push permission and an end-to-end Pages release from Cloud
must be verified after account/environment setup, not assumed from local SSH.

## Preserved local work and materials

Before setup, main was 4515fe49; the isolated worktree incorporated remote
b4d09f3f (bulletin) and d4413696 (ASV). Their runtime changes were already on GitHub.
Remaining local app.js differences are whitespace; styles.css contains an extra
edition-info rule block. Other uncommitted records include audit reports,
SQL/official-client work and test expectation updates. They were not blindly
promoted to production or publicly uploaded.

Private local backup: `backups/cloud-migration-20261016/` in the original Mindex
checkout. `uncommitted.tar.gz` holds 84 changed/untracked files, `tracked.patch`
preserves tracked changes, and `manifest.json` records hashes. A separate
`materials-manifest.json` inventories 275 private material files (~557 MB),
including backup/source evidence. Credentials are excluded; Biblia is untouched.
These local snapshots are preservation, NOT remote backup or completed migration.
They must remain available until reviewed private storage/access is verified.

Public source identity/edition/hash receipts remain under docs/bible-*. Never
publish entire corpora, private SQL payloads, user data or credentials in this
public repository. For original-source revalidation, arrange private authorized
source access and validate against the recorded hashes before declaring parity.
Normal offline UI/code work does not need original corpus or production keys.
Do not delete local files or retire the Mac checkout until both code and necessary
private-material access have been independently verified from Cloud.

Official setup reference:
https://learn.chatgpt.com/docs/environments/cloud-environments


## Baseline extension · 2026-10-17

The default gate now includes8 Node checks and6 Python smoke entry points.
Added scripture-catalog overlap/readiness/error tests and actual browser
initial projection/lazy archive/version equivalence coverage. Integrated commit
cd0bd081 passes Ubuntu Cloud run39017082239; local checks pass too. This does not
change the separate Cloud environment publication or hardware verification status.


Baseline update ·2026-10-17: release861e07c8 adds the real-HTTP-cache UI font
regression alongside the concurrent unchanged-save unit guard. The default
gate is now9 Node checks +7 Python smoke entry points and passed Ubuntu run
39022426589. Full glyph/variable-outline verification is additionally available
as tests/test_ui_font_segments.py with fontTools4.60.2 and Brotli1.2.0; it is
separate from the default browser dependencies and passed11700 comparisons.


Startup read-pool update ·2026-10-17: default gate now10 Node +7 browser entry
points, including bounded read scheduling, late drafts, failure settlement and
retry. Local pass is separate from the next Linux Actions/deployment receipt.


Stalled-download recovery adds smoke_stalled_download_recovery.py to the default
Cloud gate:10 Node +8 browser entry points. Both request-winner races, current
release selection and late-response non-execution are covered. Production data
and credentials remain outside these offline checks.


Release0c02f90d passed Linux39025986389 (10+8). Subsequent integrated icon subset
9bb20f43 passed Linux39026352491 (11+8); both corresponding Pages releases were
verified separately. Stalled-download fixtures retain an unversioned vendor case
alongside the new versioned icon module. No production writes were tested.


Static delivery diagnosis is separate from the offline baseline. Run
`python tools/probe_static_delivery.py` explicitly to compare four fresh Chromium
profiles against public static files. It visits only favicon and fetches the
reviewed JS/CSS list as bytes, never evaluates app scripts or contacts Supabase.
The dedicated `Static delivery diagnostic` workflow runs manually or when its
own diagnostic files change on main, with read-only permissions and a seven-day
JSON artifact. It is not a scheduled monitor or a default setup/test dependency.
Network timings across runner/Mac locations are evidence, not identical-path
benchmarks; do not infer a specific ISP/CDN fault from a single fast remote run.

Compact runtime verification adds `test_app_runtime.cjs` (Node built-ins only)
and `smoke_presenter_font_cache.py` (real HTTP cache, both engines). With the
concurrent audio-bundle and startup-overlap checks the gate is now 12 Node + 11
smoke entry points. No minifier, font builder or production credential is needed
for default setup/tests. Optional regeneration and exact fontTools outline checks
are documented in `code-organization.md`.


## Test-gated Pages publication ·2026-10-17

Repository Settings → Pages → Source must be **GitHub Actions**, not Deploy from
a branch. This disables the independent automatic branch deployment path.
`cloud-check.yml` runs the reviewed offline baseline, then `deploy-pages` depends
on `offline-web` success in that same run and checks out the exact tested SHA.
PRs, codex/* branch pushes and non-main manual runs only test. Failed/cancelled tests never invoke Pages,
so the previously deployed site remains available. Setup failures also block
publication; never use continue-on-error or always() to bypass this gate.

Deployment is serialized without interrupting an active publication. A stale
run/re-run whose SHA no longer matches main is rejected before artifact upload.
The artifact comes from git archive HEAD, excluding untracked files, CI caches
and test modifications; no production DB access is involved. CI failures must
be fixed and rerun, not bypassed through branch-source publication.

This gate covers the explicitly listed offline baseline, not every possible
bug, production data integrity, physical output or signed desktop releases.
GitHub source-setting activation and the first gated Linux run must be verified
separately from local configuration tests.


## Bounded local checks and isolated CI shards ·2026-10-20

For bounded UI edits, run relevant local unit/browser checks; the complete GitHub
gate remains mandatory before Pages publication. Do not repeat the full local
baseline merely to duplicate that gate. Broader data/runtime risk still requires
corresponding scoped regression checks. CI-runner changes require local partition
and failure-propagation tests plus successful execution of all CI shards.

The offline-web matrix runs four isolated Ubuntu jobs, using zero-based
--shard-index and --shard-count 4. Unit/manual checks run once on shard 0; every
reviewed smoke appears exactly once across the four jobs. Each job retains its
own checkout, browser profiles and fixture outputs. No same-directory concurrent
smokes are introduced. fail-fast:false retains complete failure evidence; Pages
needs the whole matrix to succeed and retains the stale-commit guard.

The no-argument cloud/check.py command still executes the entire baseline.
Shard PASS is explicitly partial; per-entry timings support future balancing.

### Conservative smoke teardown and Pages payload ·2026-10-24

The smoke HTTP server uses a 50 ms shutdown poll instead of the standard 500 ms;
each process retains its own ephemeral loopback port, browser and fixtures.
No assertion, timeout, engine or test selection is removed. Idle teardown was
measured separately; this is not a claim that full CI becomes 450 ms faster per
test, since shutdown can overlap the final poll interval.
Twelve local shutdown samples had medians of 0.501 s before and 0.049 s after;
all twelve post-change HTTP probes returned successfully.

Pages staging excludes only top-level `.github`, `cloud`, `tests`, `tools`,
`migrations` and `electron` directories from the committed archive. All runtime
files, assets, vendor licenses, data and documentation remain byte-identical.
Original media are retained even when current source references are absent:
stored user records or external links may still use them. No repository file is
deleted. Real upload-time savings require a later deployment measurement.
The inspected committed snapshot contains 1,455,116,239 bytes; these six
directories account for 544 files / 4,391,459 bytes (0.302%). Asset/media
compression or removal is not part of this change.

### Dependency download cache ·2026-10-24

`setup-python` caches pip downloads keyed by `cloud/requirements.txt`. Each job
still creates its virtual environment and installs the pinned requirements and
both browsers with OS dependencies. Cache availability never selects tests or
skips setup. Virtual environments, browser profiles, outputs and test results
are not cached. Exact-commit verification reuse remains a separate mechanism.
Local contract tests verify these guards; cold/warm GitHub timing must be
measured after integration before claiming a deployment-speed improvement.

Sibling push branches cannot restore one another's GitHub cache. Previously,
exact-commit reuse skipped setup-python on main too, so no default-branch cache
was populated. Main shard 0 now runs setup-python even when verification is
reused. On a cache miss only, it downloads pinned binary dependencies into a
temporary directory, warming pip's download cache for setup-python's post-job
save in main scope. An exact cache hit skips this download. The seed is bounded
to two minutes and does not install packages, browsers or repeat tests. Other
shards retain the existing skip behavior. Cache seeding is never a verification
receipt; every new candidate still passes its existing required gate. A cold
main run may take longer once. Verified on 2026-10-24: main run40056676528
saved the default-branch cache, then fresh sibling run40056945873 restored it
in all four jobs and used cached Playwright/Pillow/PyYAML wheels. Its complete
gate passed; Pages was skipped on the proof branch. Evidence:
`output/hq-cache-reuse-20261024/verification.json`. This proves reuse, not a
guaranteed reduction in total CI duration or cached OS/browser installation.

### Measured balancing and superseded checks ·2026-10-23

The four shards now assign longer smokes first to the least-loaded shard using
`cloud/smoke_timings.json`, measured in run39888011911. This file schedules tests;
it never selects coverage. New allowlisted tests receive a10-second estimate and
still run exactly once. Unit/manual checks remain on shard0; no-argument order
and all timeouts/failure propagation remain unchanged. The measured smoke loads
previously ranged from173 to295 seconds including unit work.

Check-job concurrency cancels superseded runs only for the same event/ref/shard.
Pages keeps its separate non-cancelling publication group and complete gate.
Fetch/reconcile main before the branch gate; when main has not advanced, integrate
the verified SHA without a new merge commit so exact-commit reuse avoids running
the same suite twice. If main advances, reconcile and verify the resulting SHA.


## Exact-commit gate reuse ·2026-10-23

A main push can reuse a completed successful codex/** push of the exact same
SHA, same repository and cloud-check.yml workflow. All four offline-web jobs
must be completed/success in the successful run attempt, exactly once each.
Each main matrix job independently verifies that evidence and links the source
run in its summary before skipping repeated setup/tests. No code-diff heuristic
or partial-shard result is accepted. Missing/API/malformed evidence falls back
to full checks; PRs, branch pushes and manual dispatch always execute checks.
Read-only Actions permission is limited to the check job. Pages still depends
on all four successful jobs, checks main freshness, and stages the exact SHA.
The source branch gate remains mandatory before integration; a merge producing
a different SHA must run the full gate. Local partition/failure and evidence
validation tests are distinct from Linux/Pages verification.

## CSS-only affected-screen gate ·2026-10-23

`scope` computes one immutable plan for the four required offline-web jobs.
Modified known stylesheets use the union of their screen smokes, plus release,
icon, remote-theme, bulletin and gate-policy consistency checks. Shared
`styles.css` still selects every UI smoke; dedicated output/bulletin/calendar/
monitor/remote CSS selects the corresponding screens. The allowlist is in
`cloud/check_scope.py`. No-argument local checks still run the complete baseline.

A CSS candidate may include docs/*.md and version-only index.html,
mindex-release.json/app.runtime.json edits. Index markup/scripts, runtime hashes,
JS, SQL, assets, tests, config, unknown/new/deleted/renamed CSS or unavailable
comparison/evidence select the full gate. The comparison base must be a completed
successful main run with all four checks AND successful Pages publication.
Branch plans snapshot current main once; main uses the push's before SHA;
PRs use the base SHA; manual/unknown events use full coverage. Missing API/history
always means full coverage. Shards receive the same validated allowlist; failures
and skipped/cancelled prerequisites continue to block Pages.

Exact-SHA reuse also checks the source run's scope proof. A full successful gate
can satisfy any plan; a CSS gate can satisfy only the identical published base
and selected-screen signature. No partial/wrong-scope success is accepted.
CI policy changes themselves select the full gate. Verify mapping/partitions,
failure propagation and reuse locally, then every GitHub shard. A subsequent
CSS-only source-comment change verifies the real scoped path without changing UI.

## Published upgrade matrix

The two build jobs verify the newest retained installer locally, including the
real delta reconstruction check. After both builds, four Windows and three Mac
runners each download that platform's candidate from the same run. Each checks
its bytes against the build receipt before installing. Run older versions in
numeric order, striding by the runner count. Do not run simultaneous NSIS
installs in one user session. All versions keep seed, restart, upgrade,
restart, marker checks and cleanup. A failed job does not cancel its siblings.

The coverage job requires every per-version proof and the exact partition for
both targets, with matching candidate SHA-256, source commit, version and run.
Its success and all seven jobs are mandatory for same-commit reuse and direct
publication. When changing the partition counts, update both UPGRADE_SHARDS
and the desktop workflow matrix, then run tests/test_pages_gate.py and
tests/test_internal_publication.py. The standalone verifier still checks all
versions when called without a partition.

## Published installer retention

Desktop CI checks that `package.json` and `internal-release.json` agree before
starting a Windows or Mac internal build. A signed draft uses its existing flow.

On a main push, the desktop workflow can reuse the tested installers from a
successful branch push of the same commit and workflow in the same repository.
It verifies the successful attempt's Windows x64 and Mac Apple Silicon
jobs, including the local RTMPS, internal install and published upgrade checks.
The two installer artifacts with their embedded verification receipts must have unique, unexpired
artifact IDs. Missing or ambiguous evidence starts the full desktop gate.

Publication downloads those exact artifact IDs and checks each file against the
receipt written by the platform that tested it, including its source SHA, run
ID, version, byte count and SHA-256. The same-SHA Pages gate, current-main guard
and uploaded release digest checks still apply. A changed or unavailable
artifact during publication fails the job. Re-run all jobs if the selected
artifacts expire after planning so the workflow can plan again.

Desktop CI downloads the retained published Mindex installer for each of Mac
Apple Silicon and Windows x64. Verify its immutable asset ID, size and
SHA-256 using the release receipt. Seed a disposable profile, install the
candidate over it, and check preservation after reopening. The synthetic legacy
upgrade checks remain part of the desktop gate.

Because a published asset is immutable, each runner OS/architecture restores it
from an `actions/cache` entry keyed by that fixture file. The verifier uses a
cached file only after its size and SHA-256 match the receipt. On the same
volume the disposable installer path and cache may hard-link the immutable
file. Check the actual installer path before use and never modify the linked
file. If linking fails, verify both the cache and its independent copy. A
damaged cache entry is replaced atomically after verified download. This
does not change any install, restart, preservation or publication checks.

Starting with 1.3.1, publish only Apple Silicon Mac and Windows x64.
Both platforms run all TEST, internal, RTMPS and upgrade checks. Refuse an
unexpected Intel DMG during publication. Preserve historical Intel release
assets and their historical upgrade receipts. Older Intel clients can report
an incomplete release because no matching new installer exists.

Only the four newest published versions persist in the runner cache. Older
installers use per-version temporary storage with the same integrity checks.
Keep the 26 GiB free-space guard and run every upgrade including on a cache hit.

The retained published baselines are 1.2.10, 1.2.12, 1.2.16, 1.2.17, 1.2.18, 1.3.0, 1.3.1, 1.3.3, 1.3.4, 1.3.5, 1.3.6 and 1.3.7. Update
`tests/fixtures/published-desktop-upgrades.json` and the required baseline in
`tests/verify_published_upgrade.py` before retiring a baseline release. Wait
for the full desktop gate on main and for earlier runs that use the old
assets to finish. Keep release tags and source commits as historical evidence.
A CI-only maintenance commit must leave existing installers unchanged. An
application change still requires a new version and full release checks.

## Local release queue ·2026-10-23

Concurrent final branch gates waste work when another task advances main before
integration. The final release interval is now cooperative FIFO, while editing
and scoped local checks remain parallel. The queue lives under
`git rev-parse --git-common-dir` (not the worktree), so all local worktrees share
it. It has no network access and does not push, run CI, terminate processes, or
grant permission to publish. A claimed ticket is NOT verification evidence.

1. Finish approved edits and scoped checks. Run
   `python3 cloud/release_queue.py join --owner codex/task-name` once and retain
   its returned ticket in the task's handoff. `status` shows owner and wait order.
2. Run `python3 cloud/release_queue.py claim --ticket TICKET`. Exit 2 means wait;
   do not push a final candidate while waiting. Check at sensible intervals or
   continue independent work. Only the oldest waiting ticket can claim a free slot.
3. After claim succeeds, fetch and reconcile latest main; finish candidate checks,
   then push the final branch candidate once. Every required shard must succeed.
4. Fetch again and fast-forward that exact tested SHA to main only if current
   main is still its ancestor. Existing exact-SHA/scope-proof rules remain intact.
5. Retain the slot until main's Pages run and public file readback finish. This
   also avoids another release invalidating the published-base scope proof.
   Then run `python3 cloud/release_queue.py leave --ticket TICKET`.

On a fixable gate failure keep the slot while fixing/rechecking that candidate.
If abandoning/pausing the release, first stop your own release activity, then
leave; any retry must join again and fetch/reconcile. Cancel an unused waiting
ticket with leave. Slots never time out or auto-steal: a crashed owner's ticket
must be explicitly reconciled with its task before release. Unknown tickets and
malformed state fail closed without replacing state. Atomic locked transactions
prevent simultaneous joins/claims from overwriting each other. Requires Python
stdlib and Git on macOS/Linux, with no packages, credentials or operational data.

This coordinates cooperating threads sharing one Git common directory. It does
not retroactively cover existing runs or independent clones/hosts; coordinate
those explicitly. If main changes externally, reconcile/reverify as before.
Do not use workflow-wide concurrency as a replacement: it does not reconcile
queued candidates and can supersede pending runs. Required checks, Pages gate,
freshness guard, exact-SHA evidence and all test coverage are unchanged.

## Ready-change batches ·2026-10-23

Prefer a single batch of ready, user-approved changes to separate chat releases.
The coordinator records each exact component commit and its scoped checks. With
user authorization to coordinate those chats, participating owners stop their
individual final pushes/gates and release their own waiting tickets. One ticket
then covers the combined candidate. Keep an already-running release intact and
reconcile its published main before the combined gate. Unfinished/new requests
remain for a later batch; freeze scope before the gate to avoid endless restarts.

Cherry-pick reviewed changes without replacing whole dirty source files, retain
all components when resolving conflicts, and rebuild generated runtime/version
files once for the combined candidate. Run interaction-relevant local checks,
then every required GitHub shard on that exact combined SHA. Individual component
checks cannot substitute for the combined gate. Fast-forward that verified SHA,
reuse it on main, verify Pages/public files and return the coordinator's ticket.
Record original component commits plus the deployed SHA so each owner can finish
without launching another release. Never steal another ticket or cancel an
unrelated running check. This changes batching, not required test coverage.

## 운영: 최신 코드와 테스트 기준 동시 유지 ·2026-11-03

사용자가 일일이 git pull이나 테스트 기대값 수정을 요청하지 않도록 작업 담당이
최신 main 확인·안전한 통합·테스트 최신화를 책임진다. 작업 시작/재개, 공동 배포
후속 준비, 다른 담당의 배포 완료 시 fetch/reconcile하고 미저장 입력과 dirty
checkout을 보존한다. 무조건적인 pull/reset, 자동 충돌 덮어쓰기나 사용자 작업
중인 앱의 강제 새로고침은 하지 않는다.

승인된 동작·기본값·표시값 수정은 같은 변경에서 계약과 영향받는 fixture/기대값을
함께 갱신하고, 변경 직후 실제 수정 소스와 compiled runtime으로 관련 검사를
실행한다. READY 전에 영향 화면과 테스트 등록 누락도 확인한다. 운영 데이터만
수정한 경우 별도 readback하고, 규칙이 달라진 경우에만 합성 fixture에 반영한다.
실데이터·가사·성경·백업을 공개 테스트 자료로 복사하지 않는다.

뒤늦은 실패를 줄이기 위한 규칙이지 검사를 약화하는 규칙이 아니다. 새 승인 기준과
기대값이 다른지 근거로 판단하고, 설명되지 않은 실패는 버그로 조사한다. 회귀
검사 삭제/skip/완화는 하지 않는다. final gate 시작 후에는 범위를 동결하고 새
수정·기대값 변경은 다음 후보로 분리한다. 배포 완료 SHA와 계약/검사 변경을
참여 채팅에 전달하고 다음 작업이 최신 기준에서 이어지도록 한다. 자세한
운영 책임은 AGENTS.md의 Continuous synchronization and test upkeep를 따른다.


## Complete gate execution window ·2026-11-04

Offline-web jobs allow40minutes after repeated20minute cancellations during otherwise passing full-suite execution (41705937306 shard0, GitHub maximum-execution-time annotation). All four shards, per-test180s timeout, fail propagation, exact-SHA reuse and Pages prerequisites remain unchanged. This extends execution budget without dropping or bypassing checks. The corrected candidate must complete all four jobs before publication.

## Native media HTTP fixture ·2026-11-04

The smoke server serves single media byte ranges with206/Content-Range and exact
bounded bodies, HEAD without a body, and416 for unsatisfiable ranges. Other/static
requests retain their existing behavior. Linux WebKit/GStreamer must consume a
real seekable HTTP stream, matching public hosting rather than a full200 response
to every Range request. `test_smoke_media_http.py` is registered in the complete
gate; original MP3 hash, duration, decoding and muted playback assertions remain.

## 검사·배포 지연 재발 방지 · 2026-11-04

이번 연합예배 묶음의 원인과 개선은 [지연 회고](release-delay-review-20261104.md)에
기록한다. 시작 전에 `python3 cloud/plan_checks.py`로 실제 full gate의 네 shard별
항목 수·과거 smoke 예상 시간·미측정 항목을 확인한다. 실행/다운로드/운영 접근은
하지 않는다. 출력은 검증 영수증이나 완료 예정 시각이 아니다. 큐·설치·unit/manual·
Pages·공개 확인은 별도이며, 시간표가 오래됐으면 완료된 동일 환경 로그의 DONE
기록을 근거로 후속 조정한다. 분배표를 고칠 때는 전 항목 exactly-once/실패 전파
검사와 네 shard의 실제 CI 통과가 필요하다.

- 대기열, runner 배정, setup, 테스트 실패/시간초과, Pages, 공개 확인을 구분해
  알린다. 대기 중에는 focused 검사·fixture 정비를 끝내되 final gate를 중복 시작하지 않는다.
- 후보를 동결한 후 같은 브랜치에 추가 push하면 진행 중 검사가 취소될 수 있다.
  후속 수정은 별도 후보로 보존한다. 필수 수정으로 SHA가 바뀌면 재검사가 필요하다.
- 입력 테스트는 편집 중 raw draft와 저장 후 canonical 값을 구분한다.
  실제 close → focusout → 새 read → reopen 수명주기로 검증하고, 집중 상태의
  입력 보존·저장 원문·추가 쓰기 없음도 함께 검사한다. sleep/기대값 완화로 해결하지 않는다.
- job 시간초과는 개별 assertion 실패와 구분한다. 현행40분 job budget과
  개별180초 제한을 유지한다. 제한 연장 자체를 속도 개선으로 보고하지 않는다.
- 재실행 API403/로그인 불가는 제품 결함이 아니다. 인증 상태/허용 경로를 확인하고
  무의미한 재시도를 멈춘다. 검사 우회·다른 소유자 run 취소는 하지 않는다.
- 공개 확인은 공개 파일의 exact-SHA 대조와 synthetic UI를 기본으로 한다.
  비공개 전체 자료 검증은 로컬에서 수행하고 공개 페이지에 주입하지 않는다.
  승인 검토가 거부한 경로를 다른 도구로 재시도하지 않는다.
- 기존 exact-SHA 검증 재사용은 SHA·scope·필수 성공 조건이 일치할 때만 사용한다.
  코드가 바뀐 후보, 개별 component PASS나 로컬 PASS에는 확대 적용하지 않는다.

## Sparse bootstrap and automatic release timing ·2026-11-04

Follow [배포 다운로드·시간 기록 계약](release-observability.md). Start a persistent
release journal before preparation; run commands through the recorded phase wrapper,
link the same release ID to FIFO joins/rejoins, and finish only after public readback
and owned slot return. Queue/auth/repair/handoff time remains in one timeline.
CI bootstraps only cloud scripts before exact-SHA reuse; non-reusable candidates
hydrate the complete tested tree. CI timing metadata is archived separately after
checks/Pages, with unchanged required gates. Neither timing nor sparse checkout
proves a speed improvement until measured in a subsequent actual run.

## Published fixture retirement · 2026-11-13

The owner approved permanent removal of public church-v1.0.8 and its five
release assets after verified 1.0.9 delivery. Historical source identities and
source tags remain. Future upgrade verification uses published 1.0.9
(d2890379) and its pinned asset IDs, bytes and SHA-256. Do not depend on
retired 1.0.8 download URLs or remove historical acceptance receipts. This
fixture update prepares the next candidate; it does not republish immutable 1.0.9.

## Drifted unregistered tests ·2026-12-06

Tests outside `cloud/check.py` silently rotted after helper extractions and
module splits. 50 offline Node tests (14 repaired, 36 already passing) are now
in `NODE_TESTS`. Repairs only follow moved ownership: real helpers are loaded
with `extractFunction()` from `tests/helpers/runtime-source.cjs`, fixtures gain
fields the current code reads, and no behavior assertion was weakened. One
count grew for a compliant new path (server background uploads, UUID paths).
Still unregistered: browser fixtures needing Node Playwright/Chrome/pdf-lib
(`test_bulletin_{children,workbench,weekly}.cjs`), pglite SQL tests that only
SKIP locally, live/production scripts and ~230 browser smokes. Never glob-run
those; live scripts can mutate production data.
