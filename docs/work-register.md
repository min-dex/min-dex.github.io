# 민덱스 진행 중 작업대장

상태 정리일: 2026-11-11. 이 대장은 찬양 데이터 정비와 저장·접속 현황 UI 후속 작업의 현재 인수인계 기준이다. 민덱스 전체 기능의 완료 선언이나 실시간 DB 집계가 아니다. 다른 담당의 설치본·현장 검증은 해당 담당 문서에서 관리한다.

새 작업을 시작할 때 이 대장의 상태와 근거부터 확인한다. 날짜별 문서의 과거 ‘미완료’ 문구만으로 완료된 작업을 다시 실행하지 않는다. 아래 수치는 마지막 검증 기록 기준이며, DB 변경 전 대상의 현재 존재·내용·참조를 재조회한다.

## 상태와 갱신 규칙

- **자료 대기**: 구현·배포가 아니라 곡 식별 또는 입력할 원자료가 부족하다.
- **선택 정비**: 가능한 개선이지만 결함 수정이나 필수 미완료는 아니다.
- **의도적 보류**: 사용자가 유지하기로 했거나 확정 근거가 부족하다. 새 근거 없이 변경하지 않는다.
- **배포 대기 / 운영 검증 대기**: 로컬 검사, 공개 코드 반영, 실제 운영 검증을 각각 구분한다.
- **완료**: 완료 근거와 보호 대상 확인을 남기고, 새 오류가 확인되기 전에는 다시 미결로 올리지 않는다.

작업을 바꾼 담당이 이 대장의 해당 행을 갱신한다. 상태·대상 수의 기준일·다음 행동·완료 조건·근거 위치를 함께 갱신하고, CURRENT/HANDOFF에 같은 목록을 중복 작성하지 않는다. 작업 승인 범위는 사용자 요청을 따르며, 대장에 적혔다는 이유만으로 DB 변경이나 배포가 승인되는 것은 아니다.

## 진행 중 작업

| ID | 작업과 현재 상태 | 다음 행동 및 완료 조건 | 근거 |
| --- | --- | --- | --- |
| P01 | 기존 빈 19판본 — 자료 대기. 2026-11-07 검증 기준 | 현재 DB에서 여전히 빈 판본인지 재조회 → 정확한 판본·입력 자료 확보 → 확인된 내용만 보완 → 독립 재조회. 기존 예배 연결과 출력에 미치는 영향도 확인 | E01–E03 |
| P02 | 신규 등록 251곡의 가사 — 의도적으로 비워 등록, 자료 대기 | 제목·부제·원제 정리는 일단락. 가사 보완 시 현재 미입력 수부터 재집계. 251곡 전체를 오류나 중복으로 처리하지 않음 | E04 |
| P03 | 원제·작사·작곡·번역자 등 빈 메타데이터 — 선택 정비 | 출처가 확실한 항목만 보완. 원제·번역명·판본 차이를 임의 통일하지 않음. 빈 필드 자체는 오류가 아님 | E02–E04, 기존 판본별 메타데이터 계약 |
| U01 | 저장 충돌창·접속 현황 UI — 공개 반영 완료 | 원본 `15892cae`는 `b3c77048`로 통합됐다. 1.0.8 배포 SHA `03d666e5`의 조상이며 공개 모듈 일치 확인 완료. 운영 TEST 검증은 U02에 기록 | E05, E11, [UI 계약](ui-contracts.md), [접속 현황 계약](monitor-operations.md) |
| U02 | 공개 수정본의 운영 TEST 예배 검증 — 운영 확인 대기 | 두 창을 열고 Cmd/Ctrl+S → 뒤 예배 저장 RPC 0건·revision/내용 불변 확인. 충돌 재조회·명시적 최신본 열기 확인. 본인이 만든 TEST 예배만 삭제하고 부재 재조회 | E05 |

P01·P02·P03은 현재 저장 API와 호환되는 데이터 보완이면 UI 배포 없이 진행할 수 있다. 다만 DB 가사 변경은 다음 송출 준비 때 기존 예배의 출력에도 반영될 수 있다. 실제 예배 행을 저장하지 않았다는 사실만으로 출력까지 불변이라고 판단하지 않는다. 실제 예배·메들리·송폼·음원 타이밍 변경은 이 대장의 기본 범위에 포함하지 않는다.

U01의 공유 배포는 완료됐다. U02는 저장 개선 담당의 운영 TEST 확인으로 남으며, 격리 검사 결과를 운영 확인으로 대체하지 않는다. 콘티 복귀·동명곡 보조 표시는 원본 `90072aba`가 `82c15e16`로 통합되어 같은 1.0.8에 포함됐다.

## 1.0.8 마감 후 남은 경계 · 2026-11-11

- 공개 앱 기능 후보는 이번 배포에 통합됐다. 찬양·콘티 담당도 준비된 미반영 앱 코드가 없다고 확인했다.
- 이전 릴리스 삭제 후 다음 설치 후보는 공개 1.0.8을 기준으로 검증한다. `codex/qa-after-release-retirement`는 그 검사 기준과 단위 검사 11건을 정리한 후속이며, 게시된 1.0.8 변경이나 새 버전 출시를 뜻하지 않는다.
- 운영 TEST 확인 U02와 실제 방송실·사용자 Windows 장비 확인은 완료 증빙이 없어 남긴다.
- 비공개 소스 이관은 별도 담당의 `10b0a98f` 준비본이 있다. 기준이 1.0.5라 최신 1.0.8 통합·전체 검사·공개 배포 경로 전환·공개 이력 정리가 남아 있다. 이 준비본을 READY 배포 후보로 취급하지 않는다.
- 곡 가사 원자료 대기·선택 메타데이터 조사는 앱 결함이나 배포 대기와 구분한다.

## 기존 빈 19판본 상세

아래는 2026-11-07 대조 대상이다. 판본 ID와 최신 레코드를 다시 매칭해야 하며, 이후 변경을 덮어쓰지 않는다.

| 분류 | 판본 | 마지막 확인 상태 |
| --- | --- | --- |
| 예배 연결 3 | 내 삶 드리리 / 내 영혼은 안전합니다 / 아름다운 이야기가 있네 | 앞의 두 곡은 작사·작곡자 보완 완료. 마지막 곡은 사용자가 일반 Peterson 판본으로 확인하고 작곡자 정리 완료. 세 곡 모두 가사 입력은 미완료 |
| 영어 1 | 주님의 선하심 — English | 한국어 판본 가사로 대체하지 않음. 해당 영어 판본 자료 필요 |
| 기타 15 | 그리 아니하실지라도 / 나는 아네 / 나의 평생에 오직 주님만 / 너는 내 아들이라 / 노래할 수 없는 곳이라 해도 / 능력의 이름 예수 / 살아낸 만큼, 사랑한 만큼 / 영광, 영광 / 우릴 사용하소서 / 주 말씀 향하여 / 주 우리 아버지 / 주님을 예배하는 것 / 주를 찬양 / 한 사람 / 행복 | 보관 자료에서 귀속이 확실한 가사 본문을 찾지 못함. 삭제 대상으로 확정한 목록이 아님 |

## 의도적 보류와 재개 조건

| 항목 | 현재 결정 | 재개 조건 |
| --- | --- | --- |
| 보배합 / 참 빛 | 기존 표기 유지. 가사 오교정 검토의 미해결 전체로 확대하지 않음 | 새로운 확정 근거 또는 사용자 재검토 요청 |
| 신규 251곡의 애매한 3곡 | 제목·부제·원제 정리를 일단락하고 현 상태 유지 | 개별 곡의 원자료로 식별이 가능해질 때. 상세는 E04 검토 대장 |
| 그날·십자가·오직 예수·은혜로다 동명곡 묶음 | 사용자 결정에 따라 유지 | 실제 중복을 증명하는 새 근거. 제목이 같다는 이유만으로 병합하지 않음 |

## 완료된 작업과 재실행 금지 경계

- 가사 오교정 이력의 남은 132건: 최신 자료 연결에서 131건 식별, 1건은 추출 흔적. 연결된 항목의 다른 단어 오류 0건으로 일단락. 통550은 성부 배분 차이로 판단하고 아멘 7회 유지. 모든 곡의 무오류를 보증한다는 뜻은 아니다. E06.
- 마라나타 빈 중복, 햇빛보다 더 밝은 곳 빈 중복, 난 예수가 좋다오 빈 기본 판본: 각각 완료 검증 기록이 있다. P01 목록에 다시 포함하지 않는다. E07.
- 숨긴 중복 9개와 예수! 우리의 슈퍼히어로! 숨긴 기본 판본: 연결 이전·삭제·재열기 검증 완료. 마지막 확인 목록의 숨김 0개. 추가 잔재가 생겼는지는 별도 조회 대상이며 추가 삭제 대상을 확정한 것은 아니다. E08.
- 곡 조회 시간 초과 보완: 운영 조회 13회 동일 payload 검증 완료. 과거 timeout을 현재 미해결로 재등록하지 않는다. 재발 시 새 요청·오류·시간 근거로 조사한다. E09.
- 혼자 연속 수정·저장: 테스트 예배에서 연속·교차 저장, 늦은 읽기, 재열기까지 검증하고 TEST 삭제 완료. U01/U02는 그 이후 UI 개선의 별도 배포·운영 검증이다. E10.

## 근거 찾기

`backups/`와 `output/` 경로는 로컬 저장소 루트 기준이다. 공개 저장소에 없는 자료가 포함되므로 파일 부재를 작업 미실행으로 단정하지 않는다. 원본 가사·실제 예배·복구 이력·전체 DB 사본을 이 문서나 공개 Git에 복사하지 않는다. 아래 위치의 증빙은 보존한다.

| 근거 | 로컬 위치 |
| --- | --- |
| E01 빈 판본 정리 | `backups/20261107-empty-existing/review-summary.json`, `backups/20261107-empty20-review/verification.json` |
| E02 예배 연결 3곡 | `backups/20261107-linked-empty3/verification.json`, `source-review.json` |
| E03 일반 판본 확인 | `backups/20261107-beautiful-story-confirmed/verification.json` |
| E04 251곡 등록·제목 검토 | `backups/20261105-master-list-comparison/registration-251/verification.json`, `deep-review/verification.json`, `deep-review/review-ledger-251.json` |
| E05 공유 배포 후 검증 | `output/modal-operational-20261109/pending.json`. 완료 후 `verification.json`과 공개 SHA를 추가할 것. 현재 pending은 통과 증빙이 아님 |
| E06 가사 검토 마감 | `output/lyrics-held-recheck-20261106/live-final-summary.json` |
| E07 빈 중복 삭제 | `backups/20261107-maranatha-empty/verification.json`, E01, `backups/20261106-praise-cleanup/empty-default-removal/verification.json` |
| E08 숨긴 중복 삭제 | `backups/20261107-retired9-migration/`, `backups/20261107-superhero-cleanup/final.json` |
| E09 운영 곡 조회 검증 | `backups/20261108-praise-reader-verification/083610/result.json` |
| E11 1.0.8 공개 마감 | [웹 검사·Pages](https://github.com/min-dex/min-dex.github.io/actions/runs/42940231759), [세 플랫폼 설치·업데이트](https://github.com/min-dex/min-dex.github.io/actions/runs/42940231607), [현재 설치본](https://github.com/min-dex/min-dex.github.io/releases/tag/church-v1.0.8). 공개 모듈·전체 다운로드·이전 링크 폐기 영수증은 배포 담당 worktree의 `output/release-1.0.8/` |
| E10 연속 저장·TEST 삭제 | `output/solo-save-conflicts-20261109/summary.json`와 같은 폴더의 운영 사례별 결과 |

## 문서 역할

- 이 대장: 현재 남은 일·보류·완료 경계. 우선순위와 상태를 갱신하는 한 곳.
- [문서 지도](README.md): 기능 계약과 상세 문서의 입구.
- `CURRENT.md` / `HANDOFF.md`: 시작 안내와 기존 날짜별 인수인계. 긴 과거 기록은 근거 이력이며 자동으로 최신 상태를 뜻하지 않음.
- 기능 계약 문서: 앱이 현재 어떻게 동작해야 하는지. 작업대장이 계약을 대신하지 않음.
- `backups/` / `output/`: 원본·변경 전후·검증 영수증. 단순히 오래됐거나 미완료 문구가 있다는 이유로 삭제하지 않음.

이 대장의 갱신은 기존 배포 증거를 반영하며, 실제 예배나 운영 TEST를 새로 저장한 결과를 뜻하지 않는다.


## B01 주보 서버 공통 양식 · 2026-11-21

상태는 로컬 검증 완료·공개 및 설치 앱 배포 대기다. 별도 branch
`codex/native-bulletin-live-repair`, worktree `/tmp/mindex-bulletin-live-repair`에서
토브 설교 요점 통합, 세 부서의 입력칸 이름/표시 서버 설정, 공통 레이아웃의 안전한
자동 반영을 준비했다. 주간 필드 값·명시적 빈 값·개별 조정 속성을 보존한다.
편집/저장/인쇄/송출 중에는 미루며 기존 content-committed와 15초 조회를 쓴다.
후속 요청으로 일곱 양식의 순서표 열 기준선·여러 줄 중앙 정렬을 수정했다.
Chromium/WebKit의 preview/print에서 실제 줄 좌표와 내용 무변경을 검증했다.
설치 앱 두 개의 격리 프로필에서 후보 renderer를 읽는 로컬 예행도 통과했다.
실제 후보 설치본 exact-SHA 확인은 Desktop Packages의 세 플랫폼 검사에 포함한다.

Chromium/WebKit 각 세 부서에서 공통 양식 저장, 표시/숨김/다시 표시, 늦은 응답,
미저장 입력과 송출 보호, 원문 보존을 확인했다. 기존 서버 지면·정렬 검사와
토브 지면/저장/인쇄, shared RPC revision·응답 유실 재시도, 런타임 해시 및
패키지 파일 검사가 통과했다. 보조 workbench 키보드 좌표 검사는 수정 전 HEAD에서도
같은 7.5/8.5 불일치를 재현했다. 해당 보조 테스트는 cloud 기본 entry point가 아니다.
최종 합친 SHA의 필수 GitHub gate와 최초 설치 업데이트·운영 반영 검증은 별도다.
운영 주보·예배 쓰기 또는 DB/schema 변경은 수행하지 않았다.

Release journal `43939a06cd0b4518b6e3b8f5f8c96ca0`, FIFO `d67584b2ea2845a0a5ad413978f08cac`에서 1.0.12 최종 후보를 검증한다.
서버 설정만으로 바꿀 수 있는 범위와 최초 클라이언트 업데이트 경계는
[주보 계약](young-adult-bulletin.md)의 서버 공통 양식 항목을 따른다.

1.0.12 최초 동결 후보 `1935a72d`의 웹 shard0에서 아이콘 생성 파일 불일치를
발견했다. 기존 후보는 변경하지 않고 별도 수정 후보에서 기존 생성기로 갱신했다.
추가분은 보수적인 토큰 검사가 요구한 Equal 아이콘 하나이며 원본 Lucide는 유지한다.
새 후보는 동일 release journal/FIFO에서 전체 웹·설치 gate를 다시 확인한다.


## K01 설치 앱 Keynote 연결 후보

`codex/native-keynote-connection`, `/tmp/mindex-keynote-connection`, journal
`49356d1fd65340e1be9f51ba0fe470bf`. 현재 설치 앱의 file Origin은 도우미에서
403이고 공개 웹 Origin은 200임을 재현했다. 기본 패키지 index를 연 컨트롤러
프레임만 고정 loopback에 전용 IPC로 요청한다. null Origin 허용이나 승인 우회는 없다.

실제 비공개 복사본을 Keynote15.4로 내보내 13장·21효과·250파일을 검증했다.
NFD 한글 영상명과 265MiB 내장 영상이 기존 준비 경로에서 거부되는 문제도 수정했다.
새 준비의 영상300MiB·기타50MiB와 전체500MiB 제한, 4MiB 범위 전송을 사용한다.
기존 저장된 manifest의 전체500MiB 재생 경계는 유지한다. 실제 영상67청크/전체SHA,
원본SHA, 영상·음성5523프레임/184.2841초 전체 decode PASS. 공개 업로드·예배 저장0.
실제 원문·export·영상은 이 공개 저장소에 넣지 않는다.

Node36개, Chromium/WebKit 실제 승인·준비·재시도·폴더복구·취소·입력 보호,
숨긴 격리 설치 앱의 280MiB 합성 IPC, runtime/icon·패키지 파일·CI scope 검사 PASS.
3OS 실제 packaged IPC/부창/이동한 컨트롤러 거부 검사를 Desktop workflow에 등록했다.
별도 Mac ARM 설치 시험본에서 실제 도우미 health200 및 승인 우회·부창·이동한
컨트롤러 거부 PASS. Playwright main 평가 영역은 require를 제공하지 않아 경로를
앱의 절대 경로에서 구성하도록 시험 코드를 수정했다.
사용자 Mac의 기존 도우미는 코드/manifest만 갱신했고 실행 파일·시작 설정은 유지했다.
전송/자식 변환 없음 확인 뒤 idle restart, 공개 Origin200/null403 유지 PASS.
사용자 실행 Mindex·작성 중인 내용·원본은 재시작/수정하지 않았다.
설치 앱 수정은 1.0.14 동결에 추가하지 않고 다음1.0.15 후보로 보존한다.
컴포넌트 scoped 결과는 최종 combined SHA의 필수 web/native gate·게시를 대신하지 않는다.

K01 후속 저장 제한 보완: 도우미 준비 후 기존 Storage50MiB 상한도 점검했다.
265MiB 영상은 원본·영상 바이트를 유지한 채 16MiB 이하17조각으로 저장 계획을
만들며, opaque 프레임에서 각 조각/전체SHA를 검증한 뒤 재생한다. 실제 비공개
Apple15.4 엔진에서 Chromium/WebKit13장·21단계 준비 및 영상 처음/중간/끝
seek·해독 PASS, 공개 업로드/예배 저장0. 새 전송형식은 기존 v1과 구분한다.
합성 50MiB+ 저장 제한·편집 충돌·불확실한 저장·업로드 실패 보존과 canonical
미디어 복구 검사를 추가했다. Safari 오프라인 검사에서 Blob 요청까지 차단했던
설정을 바로잡았으며 외부 HTTP 연결 차단과 해독/무결성 조건은 유지한다.

K01 첫 1.0.15 combined gate(`dda7b09c`)는 기존 코드 크기 ratchet과 updater VM의
신규 Keynote 모듈 상대 경로 누락으로 실패했다. 공개 main은 1.0.14 그대로다.
기준을 올리지 않고 inline UI helper를 기존 presenter-ui, 미디어 경고를
media-state, 행 제어 스타일을 presenter-media로 옮겼다. VM은 실제 bridge
모듈을 테스트 위치에서 명시적으로 resolve한다. 기존 source-extraction fixture도
UI owner를 읽으며, 기능/저장/승인 경계와 script load 순서는 유지한다.
동일 승인 범위의 새 SHA 전체 web/native gate와 공개 검증이 필요하다.

첫 gate의 봉헌 배치 fixture는 inline control 렌더링으로 기본 순서가 투영된 뒤에도
원래 배열0번을 봉헌으로 가정했다. 안정된 qa-offering ID로 같은 항목을 다시
찾도록 고쳤으며 세 유형 전환·저장 버튼 단일성·30px·넘침·미저장 선택영역
보존 조건은 그대로다. Chromium/WebKit320/700/1100 전부 PASS.
SOLID ratchet, offline desktop preflight, 등록 Node 전수 및 관련 browser8쌍 PASS.

K01 1.0.15 마감 실패/새 1.0.16 묶음: `f4383c43` branch web44932676824와
native44932676796 세 플랫폼 PASS, main Pages44935311208 및 공개14파일/양엔진
카드·영상 검증 PASS. main native44935311096 Windows는 주보 two-app 설정 검증
PASS(18:44:21Z) 뒤 test_bulletin_desktop_live의 종료에서 멈춰 90분 제한으로 취소됐다.
설치본15는 게시되지 않았다. 원본/운영 저장/사용자 앱 변경0.

시험 종료 수리 `475d92ee`는 소유권·격리·PID 확인 후 시험용 창만 destroy한다.
종료 실패/15초 제한은 소유 시험 자식 정리 후 실패로 전파하고, 실제 프로필은
거부한다. 주보/Keynote native fixture의 원래 단언은 유지한다. 실제 취소 unload
회귀는 현재 설치12를 별도 격리 프로필로 실행해 PASS(사용자 실행 인스턴스 미접근),
안전 단위5건·offline desktop preflight·cloud 분배/정책 PASS. 세 OS 최종 검증은 별도.

승인 Swiss `c1685bf6242b54b794a2f03cd7ecd9ff8a62272d`를 병합했다. 해당 담당은
개별 gate/push/운영 저장을 시작하지 않고 자기 waiting ticket을 반환했다.
Swiss journal `a77694b624354eef826caa411467f66e`를 기존 K01 journal/FIFO와 연결한다.
새1.0.16 combined SHA의 전체 필수 gate/공개 readback 전까지 배포 완료가 아니다.

1.0.16 최초 `e1c54307`의 web44944850703 네 shard와 Mac native는 PASS였지만,
Windows 새 unload 회귀가 cleanup PID guard에서 거부됐다. pinned Playwright1.58
`server/electron/electron.js`는 win32에서 shell:true로 cmd를 spawn한다. process()는
launcher PID이고 native main은 직계 자식이므로 Windows에서만 그 관계를 확인한다.
token/marker/profile/network/symlink 보호는 유지한다. ownership 응답을 먼저 받은 뒤
종료를 시작하고, 실제 native 중단과 launcher exit 0으로 완료를 판정한다.
Windows shell 종료만으로 실제 앱 종료를 가정하지 않는다. 실패·비정상 exit·timeout은
계속 실패한다. 실제 앱 종료 보호와 주보/Keynote 본문 단언은 변경하지 않는다.

## CCM 메타데이터 검토 재개 · 2026-11-21

앱·배포와 별개로 P03을 재개했다. 11월 9일 상세 대장은 694판본 중 조사 대기 576, 기존 정보 재검증 대기 45로 기록되어 있다. 현재 전체 DB 집계가 아니므로 그대로 최신 수치로 인용하지 않는다.

첫 5판본 운영 읽기 확인: The Blessing 원곡 아티스트와 공동 저작자 공식 출처 확보(입력 전), 가서 제자 삼으라 3판본의 기존 최용덕 작사·작곡 표기 재확인, Sings My Soul 곡 식별 조사 중. 음반·트랙은 최초 발매 확인 전 보류한다. 가사·송폼·실제 예배 쓰기 없음. 근거: `backups/20261121-praise-metadata-resume/{before.private.json,source-review.json}`. 기존 상세 진행률을 완료로 덮어쓰지 않는다.

### 2026-11-22 메타데이터 2판본 운영 반영

Sings My Soul: R45 / SINGS MY SOUL / 1번 트랙, 작사·작곡 심웅보. The Blessing: Kari Jobe, Cody Carnes, Elevation Worship / The Blessing (Live) 최초 싱글 / 1번 트랙. 공식 유통 자료와 음원 카탈로그 대조 후 빈 필드만 revision 조건부 저장하고 새 세션에서 재조회 PASS. 제목·원제·가사·송폼·음원 자료 등 나머지 레코드 불변, 실제 예배 쓰기 0. 상세 근거: `backups/20261122-metadata-batch04/{source-review.json,verification.json}`. 전체 판본 검토 완료를 뜻하지 않는다.

### 2026-11-22 메타데이터 추가 4판본 운영 반영

감사와 찬양 드리며(Billy Funk), 감사함으로 그 문에 들어가며(Leona Von Brethorst), 거룩하신 하나님 주께 감사드리세(Henry Smith), 거리마다 기쁨으로(Reuben Morgan)의 빈 작사·작곡자 필드만 보완했다. 원제와 가사 식별, 공식 발매·출판 크레딧 교차 확인 후 revision 조건부 저장·독립 재조회 PASS. 최초 음반·아티스트·트랙은 미확정으로 유지했으며, 감사의 기존 손경민 표기도 유지했다. 제목·가사·송폼·음원 등 비대상 필드 불변, 예배 쓰기 0. 근거: `backups/20261122-metadata-batch05/{source-review.json,verification.json}`. 전체 CCM 완료나 네 곡의 모든 메타데이터 확정을 뜻하지 않는다.

### 2026-11-22 메타데이터 batch06 운영 반영

구합니다: 기존 앨범·1번 트랙·조영준 크레딧 재검증, 아티스트 시와 그림만 보완. 그 사랑: 박희정, 그 사랑 얼마나: 설경욱, 기대: 천강수 작사·작곡 필드 보완. 첫 소절과 공식 발매 크레딧·출판 자료로 식별했다. 뒤 세 곡은 최초 녹음 음반·아티스트·트랙을 확정하지 않아 빈 값 유지. 네 레코드 revision 조건부 저장 및 독립 재조회 PASS, 대상 외 전체 필드 불변, 실제 예배 쓰기 0. 근거: `backups/20261122-metadata-batch06/{source-review.json,verification.json}`. 전체 CCM 검토는 계속 미완료.

### 2026-11-22 메타데이터 batch07 운영 반영

그날: Matt Redman / Glory Song / 5번 트랙. 작사·작곡자는 공식 출판·음반 크레딧의 인명 범위 차이로 미입력 유지. 기뻐하며 승리의 노래 부르리·기뻐하며 왕께 노래 부르리: 각각 David Fellingham 작사·작곡 보완; 최초 음반은 보류. 운영 본절·후렴으로 곡 식별 후 revision 조건부 저장 및 독립 재조회 PASS. 제목·가사·송폼·메들리·음원 등 대상 외 필드 불변, 실제 예배 쓰기 0. 근거: `backups/20261122-metadata-batch07/{source-review.json,verification.json}`. 전체 CCM 검토 미완료.

### 2026-11-22 메타데이터 batch08 운영 반영

나: 송명희 작사·최덕신 작곡. 나 주의 믿음 갖고: John W. Peterson 작사·작곡 및 원제 I Just Keep Trusting My Lord. 나는 예배자입니다: 송세라 작사·전종혁 작곡, 파이디온선교회 / Jump Start (학령기) / 4번 트랙. 파이디온 공식 2011 학령기 카탈로그와 후대 디지털 발매 구분, 표기는 공식 기관명 및 기존 DB 표기와 통일. 앞 두 곡의 최초 음반은 보류. 조건부 저장·독립 재조회 PASS, 대상 외 필드 불변·예배 쓰기 0. 근거: `backups/20261122-metadata-batch08/{source-review.json,verification.json}`.

## 한라 변형 후렴 자동 송폼 · 2026-11-26

웹 1.0.20 `b4cda35a` 공개 파일 byte 동일 확인. Chromium/WebKit 운영 곡 읽기 + 쓰기 차단 메모리 TEST 예배에서 자동 `V1-PC-C-V2-PC-C-C@`, 직접 지정 `V2-C@-C-C`, memo 재열기·원본/타이밍 필드 불변 PASS. 실제 예배/곡 DB 쓰기 0. 해당 기본 판본은 DB 음원이 없어 실제 음원 재생 검증을 뜻하지 않는다. 근거: `backups/20261126-halla-form-review/public-verification.private.json`, `public-files.json`. 설치본 게시 마감은 공유 배포 담당 별도 범위.
