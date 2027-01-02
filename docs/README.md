# Mindex Documentation Map

Read `HANDOFF.md` first, then open the smallest current document for the task.
When documents disagree, use the current contract or decision log and update the
stale document in the same change.

## 진행 중 작업

- [Mindex 공용 API 초안](../tools/mindex-api/README.md) · 곡과 판본 식별, OpenAPI 3.1, 악보·콘티 앱 로컬 예제. [이전 악보 전용 초안](../tools/score-api/README.md)은 이관 참고용.

- [진행 중 작업대장](work-register.md): 찬양 빈 판본·자료 대기·의도적 보류·저장 UI 배포와 운영 검증의 최신 인수인계. 완료 근거와 로컬 증빙 위치 포함.
- 날짜별 보고서는 당시 상태를 보존한다. 완료한 작업을 다시 시작하기 전에 작업대장의 완료 경계와 최신 증빙을 대조한다.

## Current Contracts

- [설치 앱 유튜브 직접 송출 후보](youtube-desktop-candidate.md)
- `praise-selection-guidance.md`: 출처 기반 추천 키·주제·리듬과 단방향 이어 부르기.

- `live-web-updates.md`: 켜 둔 웹/PWA 앱의 새 버전 감지와 편집·저장·인쇄·송출 보호.

- `presenter-remote-design.md`: 배포된 원격 조작의 현행 연결·명령·복구 계약과 실기기 검증 한계.

- `server-state-current.md`: 서버 저장 통일 구현·격리 검증과 운영 적용 전 경계.

- `citation-live-output.md`: dedicated live scripture input, optional immediate
  output, draft retention, and controller scroll anchoring.
- `worship-presenter-decisions.md`: current Worship/Presenter behavior,
  service-specific rules, visual output decisions, and live-operation
  conventions.
- `worship-data-contract.md`: Supabase-backed Worship schema, persisted data
  contracts, service type IDs, input modes, and default materialization rules.
- `worship-persistence-current.md`: current persistence path, atomic-save
  boundary, and client fallback policy.
- `thread-worship-presenter.md`: implementation workflow for Worship and
  Presenter changes.
- `design-system.md`: app UI design tokens, button grammar, and design
  migration rules.
- `ui-contracts.md`: app shell and UI interaction contracts.
- `code-organization.md`: runtime script order, code ownership boundaries, and
  safe-refactoring rules.
- `friday-prayer-music.md`: Friday prayer music behavior and button-state
  contract.
- `section-editor-labels.md`: section label editing and preservation behavior.
- `version-name-preservation.md`: explicit Praise version names are user data
  and must survive normalization and saves.
- `young-adult-bulletin.md`: current bulletin editor, DB content/layout storage,
  published snapshots and printing.

## Operational Runbooks

- [예배 제작·수정·현장 마감](worship-production-runbook.md): 설정/코드 분리, 단독 저장 담당,
  원본 배경 고정, 앞뒤 장 디자인, 독립 readback·전체 화면 비교와 완료 기준.

- `audio-lyrics-sync-runbook.md`: 실제 음원 박자·가사 진입 기준 싱킹, 예배 저장,
  사진·타이밍 편집 바로가기, 음악 관리·페이드아웃 기본값, 전체 재생 검증과 임시 파일 정리.
- `manuals/operations.md`: 예배 이해·부서별 원문 순서, 현장 준비·진행·마무리, 최신 민덱스 사용법. `mindex.manuals.js`에서 자동 생성.
- `monitor-operations.md`: read-only operations panel and access boundaries.
- `supabase-capacity-maintenance.md`: conservative database capacity checks and
  cleanup procedure.
- `lyrics-validation.md`: lyric audit, repair classification, and production
  read-back verification.

## Planning Or Deferred Work

- `electron-packaging-plan.md`: packaging and auto-update plan.
- `admin-access-security.md`: admin and access-control planning.
- `solid-refactor-notes.md`: refactor notes only. Do not treat as a required
  migration plan unless the user asks to resume it.

## UI Review Evidence

- `ui-audit-20261010.md`: cross-module UI audit, verified fixes and test boundaries.

## Data Review Evidence

- [첫소절·부제 1,659판본 읽기 감사](firstline-subtitle-audit-20261104.md): 전체 분모·의도 보존·
  미확정 범위, Lyrics 첫소절 검색 보완의 로컬 검증과 운영 무변경 근거.

- `handoff-worship-service-list-payload.md`: UX->Data handoff for the light service
  list read and the Data thread response (view, source_ref guard, history size).
- `design-worship-service-history-storage.md`: design only (not applied) for the size of
  `mindexServiceDocumentHistory`: slim entries first, separate table only if needed.
- `ux-audit-2026-09-18.md`: bounded UX/code/documentation audit, regression
  coverage, preserved recovery data, and unverified production boundaries.
- `full-hymn-audit-2026-08-19.md`: full hymn dataset audit evidence.
- `hymn-reference-audit-2026-08-19.md`: read-only hymn audit and verified
  repair record. Use only as data review evidence, not as app behavior.
- `identical-hymn-lyrics-2026-08-19.md`: duplicate lyric comparison evidence.
- `worship-slot-key-audit-2026-08-26.md`: read-only Worship slotKey adapter
  audit and migration-risk review before adding DB slot constraints.
- `young-adult-bulletin-archive-review.md`: historical bulletin source review.
- `young-adult-bulletin-weekly-comparison-20260926.md`: dated bulletin content
  comparison evidence.

## Atomic Save Rollout Evidence

These files document a completed safety-sensitive rollout. Use the current
persistence and data contracts for normal changes; consult this group for
deployment, privilege, dependency, or recovery evidence.

- `worship-atomic-save-design.md`: design and invariants.
- `worship-atomic-client-release.md`: client preparation record.
- `worship-atomic-rollout-20260922.md`: production rollout record.
- `worship-atomic-canonical-check.md`: external dependency revision check.
- `worship-atomic-security-check.md`: privilege-boundary verification.
- `worship-atomic-live-audit-20260919.md`: live read-only audit.
- `worship-atomic-recovery-check.md`: recovery verification.
- `worship-atomic-preflight.sql`: operator-reviewed preflight queries; never run
  automatically.

## Retired Notes

Temporary incident logs and old worship-order drafts are not kept as active
documentation. Use Git history if you need to inspect them. Current behavior
must come from the contract documents above.

## Cleanup Rule

If a user-facing behavior changes, update the current decision log or data
contract with the same commit. Do not restore retired drafts or incident logs
as behavior sources.

Do not delete dated audit, rollout, or recovery evidence merely because no code
links to it. Delete a document only after its unique decisions and recovery
value are either obsolete by user intent or preserved in a newer canonical
record.

Completed one-time hymn repair tools and their dedicated tests were retired on
2026-09-22 after read-only production postcondition checks. See the hymn audit
records above for the retained repair evidence and Git reference.

- `ui-review-20261011.md`: current cross-module UI review, fixes, verification and limits.

- [어린이 찬양 핵심 기능 현황](children-audio-status.md): 통합 완료 범위와 검증 한계. 쪽수·전체 예배 PNG 내보내기는 제외.
- [예배 조작·장비 연동·방송 송출 아이디어](presenter-control-ideas.md): 원격 조작, 보기 전환, 순서별 음향·조명 자동 조작, OBS 없는 영상·자막 합성 및 방송 송출. 미구현 기획.
- [찬양·주보 실시간 연동](content-realtime.md): 저장 알림, 초안·재생·인쇄 보호, 현재 레코드 복구 범위.
- [교회력·주보 정책, 저장 충돌과 서버 집계](../tools/mindex-edge/README.md#공통-운영-기능-통합-배포-후보)
- [운영·교회력 및 예배 목록 실시간 연동](operations-realtime.md): 셀 갱신, 생성·삭제, 열린 문서 보호와 복구.

- [프로젝트 잔재 점검](project-cleanup-20261019.md): 삭제·보존 범위와 문서 보완, 점검 한계.

- [찬송가 마디 검토·표시](hymn-musical-structure.md): 본절 측정25개/전체1203개. 읽기 전용 표시 및 미확인·가사 변경 재검토 규칙. 전곡 심층 완료가 아님.

- [폰 전용 원격 조작](presenter-remote-design.md): 코드 연결·암호화 중계·기존 조작 API, 로컬/relay 검증과 실기기 검증 한계.

- [찬송가 새171–190·연결 통일16판본 검증](hymn-measures-171-190-review-20261022.json): 신규 본절36, 전체 구간34/부분2. 누적 본절283, 후보 표시286. 검증 완료·배포 대기.

- [새191–230·연결 통일31판본 마디 검증](hymn-measures-191-230-review-20261022.json): 71판본, 신규 수치66·기존2·자유박자1·보류2. 후보353, 검증 완료·미배포.

- [새231–250·연결 통일14판본 마디 검토](hymn-measures-231-250-review-20261022.json): 확정18·보류16. 후보371 표시 검증, 미배포.

- [새231–250 보류16 해소](hymn-measures-231-250-deferrals-20261022.json): 직전 보류 판정 대체, 후보387 검증, 미배포.

- [새251–290·연결판 및 이전 보류8 검증](hymn-measures-251-290-review-20261022.json): 이번84판본, 누적463·자유박자4·미확인736, 보류0. 후보467, 검증 완료·미배포. 다음 새291부터.

- [새291–330·연결 통일판 검토](hymn-measures-291-330-review-20261023.json): 73판본 중 확정69·보류4. 누적530·자유박자4·미확인669, 후보534 검증·미배포. 다음 새331부터.

- [새331–350·연결 통일판 검토](hymn-measures-331-350-review-20261023.json): 36판본 중 확정34·보류2. 누적560·자유박자4·미확인639. 후보564 검증·미배포, 다음 새351.

- [새351–370·연결 통일판 검토](hymn-measures-351-370-review-20261023.json): 39판본 중 확정35·보류4. 누적595·자유박자4·미확인604. 후보599 검증·미배포, 다음 새371.

- [남은 찬송가 전체 범위 대조](hymn-measures-remaining-review-20261023.json): 610판본 검토. 누적 수치1150·낭송형6·보류47, 후보1156 검증. 전곡 수치 확정 아님; 미배포.

- [보류47판본 재대조](hymn-measures-deferrals-recheck-20261023.json): 신규27확정·20보류 유지. 누적1177·낭송형6·후보1183. 검증·미배포; 전체 수치 완료 아님.

- [최종20판본 재대조](hymn-measures-final20-review-20261023.json): 추가17, 수치1194·낭송형6·보류3(새620·새638·통550). 후보1200 표시/재열기 검증, 미배포.

- [출력 슬라이드 분량·새/통일 대응 정리](hymn-slide-balance-staged-20261023.json): 293판본·1123단위 후보, 대응524개 일치, 두 브라우저/세 해상도 넘침0. **운영 미적용·미배포.**

- 2026-10-23 [전곡 찬송가 슬라이드 후보 검증](hymn-slide-balance-completion-staged-20261023.json): 전체1203판본, 연결481곡군; 수정 후보440판본·1623단위. 운영 DB 미적용·묶음 배포 대기. 이전293판본 후보를 대체.

- [독립 아멘 유형 통일 후보](independent-amen-types-staged-20261023.json): 통551·553·556만 Lyrics로 통일, 기존 Coda 송폼 호환 검증. 최신 묶음443판본·1626단위, 미적용·미배포.

- [찬송가 악구 줄바꿈 전곡 재검토](hymn-line-consistency-staged-20261023.json): 고요한 밤부터 새·통일/절 사이 대응 줄바꿈 교정. 최신 묶음445판본·1643단위, 미적용·미배포.

- Keynote 원본+HTML 재생의 준비·복구 계약은 `worship-presenter-decisions.md`의 Keynote HTML 항목과 `worship-data-contract.md`를 따른다. Mac 화면 캡처 후보와 별도다.

- `worship-data-contract.md`의 Praise classification owner: 어린이 분류 제거·음원 유무 표시·분류 단일 저장 후보와 운영 적용 순서. 배포/운영 정규화는 별도 검증.

- `praise-id-transition.md`: CHLD→CONT 오프라인 전환 도구와 미완료 운영 적용 경계.

- [2026-11-04 검사·배포 지연 회고](release-delay-review-20261104.md): 확인된 병목,
  이미 적용된 수정, 사전 분배 확인 도구와 재발 방지 절차.

- [배포 다운로드·시간 기록 계약](release-observability.md): 작은 checkout 후 검증
  재사용, FIFO·인증·수정·CI·공개 확인의 지속 시간 기록과 비교 기준.

### 매뉴얼 탐색
운영 설정 → 매뉴얼에서 연도별로 예배 매뉴얼, 민덱스 매뉴얼, 버전 일람을 편집한다. 편집한 문서는 전체 항목을 저장하며 앱 기본본의 이후 변경은 자동 병합되지 않는다. 문서별 기본본 복귀 후 저장할 수 있다. 이력 복원은 해당 연도 운영 설정 전체에 적용된다.
D1 앱은 매뉴얼을 열 때 한국 시간 기준 올해의 `get_manuals_v1` 결과를 확인한다(성공 후 30초간 재사용). 오프라인에서는 같은 연도의 마지막 조회본을 사용하고 없으면 앱 기본본을 표시한다.

예배·민덱스 매뉴얼은 현재 탭의 분류·제목·본문을 검색한다. 일치한 항목은 원래 번호와 순서를 유지하고, 본문의 ↑ 목차는 해당 링크로 돌아간다. 버전 일람은 주요 변경을 최신순으로 보여 주고 바로가기는 접어 둔다. 이름이 붙은 주요 버전(x.y.0)만 핵심 기능 한 줄과 함께 표시한다. 버전명 아래에는 한국 시간 기준 설치본 첫 배포일을 표시한다. Dawn은 설치본 게시 일시가 불확실해 [1.0.0 웹 배포 성공일](https://github.com/min-dex/min-dex.github.io/actions/runs/42187169316)(2026-11-06, c61f6a84)을 사용한다. 일자가 불확실하면 연월만 기록한다. 운영 설정에서 배포일(released)을 YYYY-MM-DD 또는 YYYY-MM으로 편집할 수 있다. 앱 기본 내용 변경 시 `node tools/build_manual_docs.cjs`로 세 문서를 갱신한다.
