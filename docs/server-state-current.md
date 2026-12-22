# 서버 저장 통일 · 2026-10-19

사용자 지시: 초안·복구본을 포함한 모든 앱 저장의 기준을 서버로 통일한다.
아래 경로 전환을 구현하고 운영 DB 적용, 확인 가능한 Safari/Chrome 자료 이관,
Linux 검증과 Pages 배포를 완료했다. 다른 기기의 기존 자료는 해당 기기의 다음
앱 실행 때 같은 이관 경로로 처리한다. 확인하지 않은 기기의 이관 완료를 뜻하지 않는다.

## 저장 분류

- 공용: 등록 배경, 앱 공통 설정. 저장 성공은 서버 응답으로만 확인한다.
- 기기/세션별 서버 저장: UI 선택·스크롤·탭, 출력 모니터와 always-on-top,
  주보 초안/복구본, 예배 복구본/충돌 원문, atomic 저장 요청과 creation ID,
  부서 기도자 재시도, 미반영 일요 편집, 기기 이름.
- 편집 초안: 찬양/폼, 말씀, 예배/원문, 주보, 참고자료의 미저장 값을 서버에
  보존하되 committed record를 자동으로 덮어쓰지 않는다. 복구는 명시적으로 적용한다.
- 송출 상태와 IPC: 현재 출력은 메모리+통신으로 전달하며 저장 복구용 snapshot은
  서버에 기록한다. 서버 장애가 현재 송출을 강제 중단하거나 변경해서는 안 된다.
- 구형 음원 타이밍 IndexedDB/private manifest 실행 경로는 종료했다. 현재
  공용 DB의 audio_set/audioTiming만 사용한다. 삭제·배포 결과는 아래 완료 기록을 따른다.
- 성경/정적 데이터 캐시: 이미 서버에 원본이 있으므로 중복 서버 업로드 금지.
  메모리 캐시만 허용하며 localStorage를 authoritative fallback으로 사용하지 않는다.
- 찬양 committed-read 전송 캐시 예외(2026-11-27): 공개 읽기와 로그인 연결의
  검증 완료 snapshot을 별도 IndexedDB에 폐기 가능한 사본으로 둔다. 로그인 연결은
  프로젝트·연결 키·인증 사용자 ID를 함께 hash한 계정별 key로 완전히 분리한다.
  매 실행의 서버 protocol/phase/idFormat/epoch/manifest/count 확인과 사본 checksum·
  전체 catalog 검증이 모두 성공해야 사용한다. 오프라인·TTL fallback은 없고,
  오류·불일치·손상·저장소 거부 시 기존 서버 조회로 돌아간다. 초안/설정/저장
  journal·토큰·사용자 ID 평문은 이 캐시에 넣지 않으며 저장 기준은 계속 서버다.
  다른 성경/정적 데이터의 메모리 전용 규칙과 인증·접속 bootstrap 정책은 그대로 유지한다.
- 인증·접속 식별자는 데이터가 아니라 서버 접근에 필요한 bootstrap 정보다.
  토큰/키는 로그·문서·공개 저장소로 출력하거나 일반 상태 테이블에 이관하지 않는다.

## 필수 불변식

1. 큐에 넣기/메모리 변경은 서버 저장 완료가 아니다. pending/error를 표시한다.
2. 최신본을 채택하거나 초안을 버리기 전에 서버 복구본 저장을 await한다.
   비동기 보존 후 입력/선택/프로젝트를 다시 검사한다.
3. 원자적 예배 저장은 기존 RPC 경로를 유지한다. 재시도 journal은 서버에 먼저
   확정하고 요청 ID를 유지한다. 실패·응답 유실·충돌 시 최신 요청을 지우지 않는다.
4. 서버 오류는 로컬 저장 성공으로 우회하지 않는다. 입력은 메모리에 유지하고
   저장 실패를 표시하며 미확정 내용이 있으면 종료/문서 교체를 보호한다.
5. 로컬 이관은 허용된 앱 데이터 키만 대상으로 한다. 서버 기존 값 덮어쓰기 금지,
   응답 재검증 전 로컬 원본 삭제 금지. 서버 연결 프로젝트가 모호한 자료는 보류한다.
6. 개인 초안/복구본은 공개 미디어 버킷 또는 공개 읽기 테이블에 저장하지 않는다.
   공용 미디어와 분리된 접근 제어가 필요하다.

같은 프로젝트의 구형 브라우저·설치 앱 저장값은 앱을 열 때 정리한다. 현재 서버
값과 같은 사본, 서버에 이관해 재조회한 값, 별도 서버 보관본을 확인한 값만 지운다.
이관 중 수정된 값, 프로젝트가 불명확한 값, 확인에 실패한 값은 기기에 남긴다.
이 정리는 서버에 있는 예배·주보·복구본을 삭제하거나 기존 연결 정보를 바꾸지 않는다.

## 확인된 기존 경로

- app.js safeStorageGet/Set/Remove, worship recovery history/latest/conflict,
  config/UI persistence, background registry, Sunday edit sync, calendar pending.
- mindex.worship-store.mjs + mindex.worship-atomic-client.mjs journal.
- mindex.bulletin.js draft/profile/recovery storage.
- mindex.presenter.js payload/navigation/signal storage fallback.
- mindex.presenter-ui.js always-on-top preference.
- mindex.monitor.js device name/token/tab coordination.
- mindex.song-timing.js profiles IndexedDB.
- content/worship/department realtime storage event fallback.

## 검증 게이트

서버 격리·권한·revision/동시 쓰기·응답 유실·재시도·이관 재실행을 실제 임시
PostgreSQL에서 검증한다. 브라우저에서는 서버 장애/저장 중 종료, 초안 보존,
송출 유지, 프로젝트 전환과 복구 UI를 검증한다. 기본 Linux gate + 변경별 테스트,
운영 적용·readback·배포 파일 검증은 각각 별도 결과로 기록한다.

## 구현 및 운영 경계 · 2026-10-19

초안/복구본, UI 설정, 배경 registry, 원자적 저장 journal, 구형 음원 타이밍의
새 저장을 서버 확인 경로로 연결했다. 공개 배경/음원은 기존 미디어 버킷,
개인 초안은 capability로 분리한 private schema/RPC를 사용한다. 기기별 초안은
계정 공통 초안함이 아니며, 다른 기기에 자동으로 공개되지 않는다. 브라우저의
접속 식별자를 삭제하면 해당 개인 namespace를 자동 복구할 수 없다.

이관 대상과 목적지를 설명한 뒤 사용자의 진행 지시를 받았다. 소스 코드를
수정한 뒤 사용자가 Safari 사용을 다시 허용했다. 운영 SQL을 적용하고 권한을
재조회했다. 최초 적용 직후 새 저장 테이블은 0행이었다. 이후 Safari의 실제
세션 자료 7건(549 bytes)을 이관하고 독립 서버 readback으로 원문 일치를 확인했다.
원본은 그대로 보존했고, 해당 프로필의 구형 음원은 0건이었다. Chrome은 배포 후
앱 초기화 경로로 이관한다. 서버 기존 값과 다른 원본은 덮어쓰지 않고 device
비공개 archive로 보존하며, 재이관은 중복 레코드를 만들지 않는다.

최신 main 564c5981까지 통합했다. 로컬 전체 gate 36 unit +48 smoke entry points와
후속 legacy/storage/audio/runtime/icon/domain 및 Chromium/WebKit server-state 검증이
통과했다. Linux/Pages 및 실제 Chrome 이관 최종 결과는 별도 배포 기록으로 남긴다.

- UI 쓰기는 300ms로 합쳐 전송한다. 예배 원자적 저장은 서버 journal 확인 후
  기존 RPC를 호출한다. 실패하면 입력/요청 ID를 유지하며 성공으로 표시하지 않는다.
- 개인 journal은 device namespace를 사용하여 탭을 닫아도 서버 요청이 남는다.
  UI 탭/선택 값은 session namespace다. 인증/접속 식별자만 브라우저에 남는다.
- 공통 설정은 서버 broadcast와 60초 복구 조회, 같은 기기의 상태는 값이 없는
  BroadcastChannel 알림 후 서버 조회를 사용한다. 현재 편집값을 강제 교체하지 않는다.
- 서버 revision 충돌은 자동 덮어쓰지 않는다. 일반 네트워크 실패는 동일 요청으로
  재시도한다. 실제 동시 변경 충돌은 원본 확인이 필요하며 무조건 재시도로 덮지 않는다.
- 명시적으로 보관 대기열을 비울 때는 이미 진행 중인 요청 뒤에 대기하던 변경까지
  기다린다. 같은 내용의 실패는 기존 재시도 정책을 따른다.
- 초안 복구는 명시적 선택과 baseline 비교를 거친다. 원본의 별도 변경은 유지하며
  겹친 수정은 확인 후 편집창에 적용한다. 현재 미저장 입력이 있으면 보존하고 중단한다. 찬양 lookup cache와 예배 공통 설정 dirty ID도 복원한다.
- 주보 다시 불러오기는 복구본 확인을 기다리고 그 사이 입력이 바뀌면 중단한다.
- 송출 IPC는 메모리/채널/창 메시지를 사용한다. next/previous 같은 행동 명령은
  한 경로로만 전달하여 중복 진행을 막는다. 저장 장애가 재생을 멈추지 않는다.
- IndexedDB는 구형 자료를 읽는 이관 입력이다. 새 음원/타이밍은 서버에 저장한다.
  이관 확인 전 기존 브라우저 원본은 삭제하지 않는다.

## 격리 검증

- Node: 서버 확인/응답 유실/동일 요청 재시도, read/write 경합, 오래된 응답 차단,
  queue 중 추가 입력, 종료 보호, 프로젝트/이관 allowlist, 기존 값/삭제 표식 보존,
  async atomic journal 확인 전 쓰기 차단과 확정 후 cleanup 실패 보존.
- 임시 PostgreSQL17.6: 실제 SQL 실행, private namespace 격리/테이블 권한,
  요청 재사용 변조 거부, revision 충돌, shared/private 경계와 credential key 거부.
- Chromium/WebKit: 장애/재시도/재접속, 개인/공용 분리, 실제 초안 복구 버튼,
  기기 이름 탭 연동, 페이드아웃 설정 복원, 시스템 테마 첫 화면과 서버 설정,
  채널 유무에 따른 송출 단축키 1회당 한 장 이동. native fullscreen 차단.
- 기본 offline gate 32 unit + 45 smoke가 통과했다. 추가 음원 unit 1개, 주보/송출
  smoke 2개와 후속 변경 범위 재검증도 통과했고 현재 gate는 33 unit + 47 smoke다.
  실제 생성/삭제 atomic lifecycle도 두 브라우저에서 별도 통과했다. 운영 네트워크 지연,
  실제 DB 이관, Linux CI/Pages 배포, 물리 음향/출력은 이 검사로 확인하지 않았다.


## 운영 schema readback

2026-10-19 Safari SQL Editor, Mindex 프로젝트 `tdulobbnppmpiqqxbvqy`에서 적용.
사전 조회에서 테이블/두 RPC는 없었고 실행 결과는 Success. No rows returned였다.
별도 조회: RLS true, anon schema access false, anon/authenticated table SELECT
false, anon read/write RPC execute true, state_rows 0. 실제 사용자 데이터 쓰기나
브라우저 이관은 실행하지 않았다. [구조화된 기록](server-state-verification-20261019.json).


## 실제 이관·배포 완료

- Safari: 세션 자료7건/549bytes, 서버 원문 readback 일치, 원본 보존. 구형 음원0건.
- 기존 Chrome 예배 탭: 자동 이관38건, 기존 서버 값 충돌0건. 구형 음원 프로필1건
  업로드·서버 manifest 저장 완료. 재접속 결과 신규 이관0/기존 서버 값38/음원1로
  복원됐고, 서버 준비 완료·음원 읽기 오류 없음·저장 대기 없음·미저장 수정 없음.
- 음원 업로드 전 원본 지문 검증과 서버 업로드 응답, 재접속 manifest 복원을 확인했다.
  실제 스피커 청음 또는 업로드 파일의 독립 다운로드 대조까지 수행한 것은 아니다.
- 최종 배포0d88bec84b340b51ff87d8f15a5e0990e8728e52,
  release20261019-source-metadata-guard. 다른 스레드의 입력 검증 보완을 함께 포함한다.
- Linux/Pages run39195317576 성공(36 unit+49 smoke). 공개 파일24개 byte-for-byte 일치.
- 이전 run39192743816의 WebKit 빠른 출력창 재시작 timeout은 이후 전체 Linux
  run39193565137,39194478276,39195317576에서 통과했다. run39194478276의 배포는
  최신 main 보호 장치에 의해 중단됐고 최신 run이 실제 배포를 완료했다.
- 사용자가 잠금을 해제한 뒤 Safari도 배포 버전으로 재접속했다. 서버 준비 완료,
  신규 이관0/기존 서버 값7/별도 archive0, 음원0/읽기 오류 없음, 로딩 완료/저장 대기
  없음과 실제 홈 화면을 확인했다. 원본 삭제·기존 예배 내용 변경은 하지 않았다.


## 기기 간 초안 이어쓰기 ·2026-10-19

편집 초안 전용의 별도 private capability를 사용한다. 현재 접속 설정은 로그인
필수가 아니므로 초안을 공용 anonymous namespace에 공개하지 않는다. 각 기기의
‘초안 이어쓰기 → 다른 기기 연결’에서 한 번 연결 코드를 전달한다. 코드를 가진
기기만 같은 초안함을 읽는다. 원래 device 저장소의 복구본/journal은 공유하지 않는다.
연결 코드는 bootstrap 식별자이며 앱 초안 내용은 브라우저에 새로 저장하지 않는다.

예배·찬양/폼·말씀·참고자료 및 주보/공통 양식의 새 편집 초안을 별도로 복사한다.
기존 일반 편집 초안도 private 저장본을 읽어 복사한다. 주보의 이전 복구본은 기존
‘임시 초안’ 복구 후 편집하면 전달된다. 서로 다른 탭/기기는 다른 작성자 키를 써서
동시 초안을 덮어쓰지 않는다. 이전 초안은 새 기기에 복구해도 삭제하지 않는다.
목록 알림은 내용 없는 broadcast이며 값은 서버에서 읽는다. 300ms 합치기,
60초 복구 조회/재연결·창 복귀 재조회, 실패 시 재시도와 종료 보호를 적용한다.

초안 수신은 편집창을 바꾸지 않는다. 사용자가 현재 문서의 ‘이 초안 이어쓰기’를
눌러야 적용하며 dirty/재생/저장 중에는 중단한다. 일반 편집은 baseline 일치,
주보는 revision과 복구본 보관 전후 입력·선택 검사를 통과해야 한다. 적용은 편집기만
변경하며 원본 DB 저장은 기존 경로와 명시적 저장 동작을 유지한다.

구형 음원은 키가 가리키는 원래 곡·버전 또는 예배 항목에 연결한다. 현재 확인된
운영1건은 곡 버전이 아닌 직접 입력 예배 MR/19개 시각이다. 원래 예배 항목에
연결하며 임의의 찬양을 만들지 않는다. 다른 공용 음원은 덮어쓰지 않고, 원문/시각
검증과 다운로드 SHA-256 대조 후 기존 atomic 예배 저장 또는 version CAS를 쓴다.
서버 재조회 후 성공을 표시하고 구형 원본은 남긴다. 버전 저장도 content-live
알림을 보낸다. 운영 연결·최종 배포 확인은 별도 기록한다.

실사용 중 발견한 목록 스크롤 저장 키 누락도 수정했다. 정의되지 않은 키는
네트워크/재시도 큐에 넣기 전에 거부한다. 저장 실패를 로컬 성공으로 우회하지 않는다.

운영 대조 결과: 기존 MR과 공용 예배 음원의 파일 지문·길이는 같지만 주소와
19개 중8개 시각이 다르다. 공용 음원은 독립 다운로드10,569,839bytes의 SHA-256이
저장 지문과 일치했고 활성19개 시각이 존재한다. 사용자는 구형을 재사용할 의도가
없음을 확인했다. 현재 공용 예배 타이밍을 유지하고, 구형은 private 서버의 원본
보관본으로 남긴다. 현재 코드는 공용 예배 audioTiming을 구형 profile보다 우선한다.
이 대조에서 예배 내용·타이밍을 변경하지 않았다.

### 배포 검증 완료 ·2026-10-19

- 배포: d158d0fda0252840e9219c6e7ef4d55b5956eda0 / 20261019-draft-handoff.
- Linux/Pages run39200023720 성공. 로컬38 unit+51 smoke 통과, 공개26파일 byte-for-byte 일치.
- Chrome 기존 프로필1건 복원, 서버 준비 완료/저장 대기 경고 없음/미저장 수정 없음.
- Safari 서버 준비 완료/저장 대기 없음/미저장 수정 없음. 기존 목록 스크롤의
  잘못된 키 요청은 올바른 키의 서버 영수증을 확인한 뒤 재접속했고 오류가 사라졌다.
- 실제 예배의 현재 공용 MR은19페이지/19시각 validation 통과, public worship
  syncTimeline 생성 확인. 송출·청음이나 운영 예배 저장은 실행하지 않았다.
- 서로 독립된 Chromium/WebKit 프로필로 연결·초안 복원/dirty 보호를 검증했다.
  사용자의 실제 Chrome/Safari는 아직 서로 pairing하지 않았다. 최초1회
  ‘초안 이어쓰기 → 다른 기기 연결’ 코드 전달이 필요하다.

## 레거시 음원 실행 경로 종료 ·2026-10-19

사용자 지시에 따라 음원은 공용 DB만 사용한다. 버전은 `audio_set`, 예배 항목은
현재 `audioAsset`/`audioTiming`을 읽고 기존 version CAS/atomic 저장으로 저장한다.
위의 IndexedDB 자동 이관·private manifest 재생·구형 음원 공용 연결 설명은 과거
배포 기록이며 현재 동작이 아니다. 새 실행에서 해당 저장소를 열거나 업로드하지
않는다. memo.childrenAudioSets fallback, 별도 바이너리 공유 저장/불러오기도 종료했다.

기존 IndexedDB/private manifest/업로드 원본은 삭제하지 않고 앱에서 사용하지 않는다.
확인된 공용 MR의 현재19시각과38곡 버전 자료를 레거시 시각으로 덮어쓰지 않는다.
DB 자료가 없거나 가사가 달라지면 기존 검증/안내를 사용하며 옛 자료로 우회하지 않는다.
초안 이어쓰기, P/R, 박자 편집, 사진 전환, 페이드아웃 및 현재 저장 경로는 유지한다.

### 레거시 종료 배포 확인

- 배포 커밋: ce177e8e6e2d6c6094f7a194fe070b74988b904f, release20261019-audio-db-only.
- Linux/Pages run39204041389 성공:37 unit+52 smoke. 공개26파일 byte-for-byte 일치.
- 로컬37 unit+51 smoke 통과 후 추가된 폐회찬송/편집 필드 검사를 각각 통과했다.
  현재 DB 음원과 예배 MR의 저장 실패/재시도/독립 프로필 재접속·재생도 두 엔진에서 통과.
- 첫 Linux run39202100444는 기존 찬송가 smoke가 앱 helper 로드 전에 실행돼 실패.
  사용하는 helper 전체의 준비를 기다리도록 테스트만 보완했고 후속 Linux 전체 통과.
- Chrome 실제 홈 정상 로딩, 새 release 스크립트와 초안 이어쓰기 화면 확인.
  구형 음원 공용 연결 메뉴 없음. 운영 음원/시각 수정·삭제나 실제 음향 출력은 하지 않았다.
- 최신 원격의 편집창/포커스 표시와 폐회찬송 보존 수정도 통합했다.

## 레거시 보존 필드 제거 및 원본 폐기 요청 ·2026-10-19

사용자가 옛 원본·백업 영구 삭제를 요청했다. parseSongMemo/serializeSongMemo의
childrenAudioSets 보존 분기를 제거한다. 현재 audio_set과 audioTiming, 곡 버전/가사/
metadata/성경 연결 및 atomic 저장 경로는 유지한다.

운영 사전 대조: private manifest1건, 해당 옛 URL의 현재 예배/버전 참조0건.
현재 공용 MR은 별도 URL, 같은 SHA-256,19시각. 현재 버전 음원38건.
실제 삭제는 별도 결과 확인 전까지 완료로 간주하지 않는다.

상단의 `초안 이어쓰기` 버튼은 사용자 요청으로 제거했다. 기기 연결 UI를
상시 노출하지 않으며 기존 초안 보관·자동 복구와 명시적 복구 경로는 유지한다.

### Permanent deletion receipt

After explicit action-time confirmation, deleted the private legacy manifest and
its unreferenced old audio copy. Readback: manifest0, old URL NoSuchKey.
Chrome and Safari mindex-song-timing-v1 IndexedDB deletion was confirmed.
Current version audio_set38 and worship MR19 cues remain unchanged. Independent
MR download:10,569,839bytes; SHA-256
123046c4372aad18996808b724875576886916ec096a67a4f91404b6405182af matches.
Current song memo childrenAudioSets count0. Physical audio output not tested.

One0byte song-timing/.emptyFolderPlaceholder remains in Storage. The user
reserved Safari, so this empty marker cleanup is deferred. It is not audio
or a backup; do not claim zero remaining Storage objects.
Local37 unit+52 smoke and Linux branch gate passed before latest-main merge.
Latest toolbar removal is preserved. Final deployment verification is separate.

### Purge release verified

Main1fed27b5d43597280421d6e8a57e1b51ee9026c6 /20261019-audio-legacy-purge:
GitHub run39235719155 offline-web and deploy-pages both completed successfully.
Post-deploy21 changed root JS/JSON/HTML/CSS assets match local source exactly.
Merged draft handoff smoke passed Chromium/WebKit and runtime hash gate passed.
Safari was not accessed after the user's restriction. The0byte folder marker
remains deferred; no fresh live-browser or physical audio check is claimed.

### Empty marker cleanup completed

The user authorized Safari for this deletion only. Deleted the empty song-timing
folder through Supabase Storage on2026-10-19. After deletion and explicit Reload,
the bucket root lists legacy-import-20261016, services, shared and song-audio;
song-timing is absent. This completes the previously deferred0byte marker cleanup.
No other folders or current operational audio were changed. No redeploy required.

복구 버튼의 표시 이름은 `임시 저장본 복구`이며 확인·완료·오류 안내도 같은
용어를 사용한다. 저장 키, 복구 조건, 확인 절차와 명시적 저장 동작은 그대로다.

### 저장 재시도·편집 초안 복구 ·2026-10-20

서버가 revision 충돌을 명시적으로 반환했을 때만 최신 값을 다시 읽는다.
동일한 최종 값은 확인 처리하고, 원래 값과 동일한 최신 값에 한해서 새 revision으로
한 번 CAS 재시도한다. 다른 내용·불확실한 네트워크 응답은 요청을 유지하며 덮어쓰지 않는다.
이는 비어 있는 journal의 revision만 바뀐 경우 재시도가 영구 차단되던 경로를 해결한다.

편집 초안은 기준/초안/현재의 3-way 비교로 복구한다. 다른 필드의 원본 변경은 유지하고,
같은 필드·순서 충돌은 사용자 확인 후 초안 값을 편집창에 적용한다. 복구 전 양쪽 내용을
private 서버 복구 기록으로 확정하며 실패하면 편집창을 바꾸지 않는다. 비동기 보관 중
선택·입력·프로젝트·재생/송출 상태가 바뀌어도 적용을 중단한다. 원본 DB 저장은 별도다.
검색 포커스는 안쪽 입력칸의 잘린 outline 대신 검색창 전체의 둥근 outline으로 표시한다.

## 저장 중 입력·충돌 복구 보완 ·2026-10-20

- 말씀·참고자료 저장은 전송 당시 내용과 응답 시 입력을 비교한다. 추가 입력은
  유지하고 dirty를 해제하지 않는다. 찬양/버전은 고정 snapshot을 저장하고, 응답은
  전송 이후 입력을 보존하며 반영한다. memo CAS 기준만 확인된 서버 값으로 갱신한다.
- 원문 이력/복구 버튼은 현재·복구 원문을 별도 private key에 함께 보관한 뒤 적용한다.
  앞뒤 개행도 보존하며 보관 실패·입력/화면/프로젝트 변경은 편집창 교체를 중단한다.
- 명시적으로 거절된 revision 충돌만 비교 화면에서 해소한다. 양쪽 값과 큐의 새 값을
  private archive로 확인한 뒤 선택한다. 검토 중 요청/서버/입력이 바뀌면 중단한다.
  네트워크 응답 유실은 계속 동일 요청으로 재시도한다. atomic journal은 서버 요청을
  확인하는 선택만 제공하며, 예배 저장의 기존 receipt/충돌 검토 경로로 이어진다.
- 주보 이어쓰기의 revision 차이는 명시적 확인 후 양쪽 snapshot을 보관하고 편집창에만
  적용한다. 현재 revision을 유지해 다음 저장의 CAS를 보존한다. 인쇄 경로 변경 없음.
- 운영 데이터·schema 변경 없음. 격리 검증 및 배포 결과는 HANDOFF에 별도 기록한다.

## 서버 journal 이름 오인 차단 수정 ·2026-10-21

운영 `mindex_state_write_v1`의 secret-key 검사가 키 전체의 `supabase`를
거절하여, 실제 클라이언트의 project URL을 포함한 atomic pending/creation
키까지 `INVALID_STATE_VALUE`로 차단했다. 예배 RPC 전 journal 확인에서
`JOURNAL_NOT_CONFIRMED`가 발생한다. 기존 mock RPC/단순 draft 키 검사는
이 실제 namespace 조합을 검증하지 못했다.

`2026-10-21-state-journal-project-key.sql`은 알려진 atomic 키 시작 부분의
HTTPS Supabase project hostname만 검사 대상에서 제외한다. 나머지 키의
secret guard, quota, revision, request identity, scope와 grants는 유지한다.
설치된 함수의 알려진 조건만 교체하며 예상하지 못한 정의에서는 중단한다.
기존 요청/초안 삭제나 키 변경, 앱 새로고침 없이 같은 요청을 재시도할 수 있다.

PostgreSQL18.4 격리 검증: 실제 server-state→worship-store 연결로 수정 전
JOURNAL_NOT_CONFIRMED/cause INVALID_STATE_VALUE 재현, 수정 후 동일 요청
재시도·cleanup, creation 키와 비밀키 차단/권한/충돌 회귀 통과.
운영 적용은 사용자의 명시적 서버 수정 승인 후 Safari SQL Editor로 실행했다.
사전 broad_guard=true, 최대 owner 저장량2,098,302bytes로 quota 초과 아님.
운영에서는 anon 역할로 synthetic private namespace의 journal 쓰기·동일 요청
재시도·cleanup·creation·secret 거절을 transaction 안에서 실행 후 rollback했다.
독립 readback: journal_guard_fixed/rpc_access_preserved/private_table_protected 모두 true.
실제 예배 저장·초안 삭제·재생·송출·주보 인쇄는 실행하지 않았다.
앱 정적 파일 변경은 없으므로 이 서버 수정에 Pages 교체는 필요하지 않다.

### 교회력 담당자·주보 초안 동일 원인 보완 ·2026-10-21

추가 승인에 따라 department.pending.v1의 JSON project URL과 bulletin.v1/
bulletin.template의 project URL도 정상 식별자로 인식한다. 나머지 suffix는
동일한 secret guard로 검사한다. 임의 namespace나 위장 도메인은 허용하지 않는다.
`2026-10-21-state-department-bulletin-keys.sql`은 직전 migration의 알려진 조건만
교체한다. 기존 rows/requests/grants, 용량·revision·scope 검사는 변경하지 않는다.

격리 PostgreSQL18.4에서 담당자 journal, 주보 초안/복구/이어쓰기 보관본/양식 초안
5개 실패 요청의 동일 요청 재시도와 기존 저장 rows 완전 일치, 반복 적용, private
격리·shared 거부·suffix 비밀키 차단을 검증했다. 주보 인쇄/렌더링 코드는 변경하지 않았다.
운영 적용과 별도 anon synthetic write/replay/cleanup/secret 거부 검증을 수행하며
검증 요청은 transaction rollback한다. 운영 원본 및 임시본은 수정·삭제하지 않는다.

### 편집 초안 선택·보존 ·2026-10-22

새 편집 세션은 draft.v2의 별도 키를 사용한다. 이전 세션과 legacy v1은
덮어쓰거나 자동 삭제하지 않으며, 정상 저장 뒤에는 현재 세션의 활성 초안만 정리한다.
현재 입력과 내용이 다른 초안만 복구 목록에 노출하고, 중복 내용은 하나로 표시한다.
보관 시각과 현재/선택 내용 미리보기를 제공한다. 시각 없는 기존 초안은 그 사실을 표시한다.
복구 전에 선택 초안과 현재 입력(미반영 입력 포함)을 다시 선택 가능한 별도 초안으로
서버 보관한다. 보관 실패 또는 화면/입력/프로젝트/재생 상태 변경이면 적용하지 않는다.
기존 충돌 병합과 별도 최종 저장 경계는 유지한다. 이어쓰기는 v1/v2의 최신 보관본을
읽되 연결 준비 중 새 입력으로 발행된 초안을 덮어쓰지 않는다.
확인되지 않은 오프라인 입력의 창 종료 복구를 보장하지 않으며 저장 오류 안내는 유지한다.
운영 데이터 migration이나 기존 임시본 일괄 정리는 수행하지 않는다.

### 주보·원문·이어쓰기 복구 일치성 ·2026-10-22

주보 새 편집은 별도 session draft 키에 보관하여 legacy/이전 세션 초안을 유지한다.
복구 슬롯 교체 전 기존 슬롯도 고유 키로 보존한다. 임시 초안 선택 화면은 현재와
다른 내용을 중복 없이 제공하며 시각·본문을 비교한다. 선택 초안과 현재 입력을
서버 확인한 후 편집창에만 적용한다. 보관 실패/중간 입력 변경은 적용을 중단한다.
예배 원문 복구와 연결 기기 초안도 현재 내용과 같으면 복구 동작을 표시하지 않는다.
기존 저장 요청·충돌 처리와 주보 지면/인쇄 로직은 변경하지 않는다.

### 복구 창 닫기 ·2026-10-22

공통 초안 복구는 호출한 확인 창이 열려 있고 연결된 동안만 적용한다.
비동기 병합 후 확인 전, 각 보관 단계 전, 편집창 적용 직전에 취소 여부를 재검사한다.
닫기/Escape 후 이미 요청한 보관은 취소하거나 삭제하지 않고 완료를 허용한다.
현재 입력은 바꾸지 않으며 새 복구 창에서 다시 시도할 수 있다.

## Read RPC disk spill · 2026-10-25

`mindex_state_read_v1` only validates its capability and selects rows, but its
original implicit `VOLATILE` marking forces PostgREST's `pgrst_source` CTE to
materialize the entire scalar JSON response. Large private namespaces can spill
to temporary disk on every read. The production query statistics recorded
336,406 temporary blocks over 2,164 calls while the dashboard warned about its
Disk IO budget. This establishes avoidable I/O; it does not attribute every
historical timeout exclusively to that I/O.

`2026-10-25-state-read-stable.sql` changes only this function's volatility to
`STABLE`, with an exact body-hash guard. It retains the body, signature, owner,
ACL, namespace isolation and timeouts. No stored records are rewritten. The
function has one data SELECT and an immutable capability calculation, so a
single statement snapshot is appropriate. PostgREST is notified to refresh its
schema cache. Original `VOLATILE` metadata is recoverable with `ALTER FUNCTION
public.mindex_state_read_v1(text,text) VOLATILE` followed by the same notification;
no data restore is needed. Operational application is a separate recorded step.

`test_server_state_read_plan.mjs` uses real PostgreSQL 17.6 and the scalar RPC
wrapper: synthetic large state spills 1,345 blocks before the change and zero
afterward. Ordered output, null tombstones, private isolation, ACL/body/row
preservation, write CAS/replay and rollback/reapplication are verified. Original
server-state DB tests also pass. Runtime/client code is unchanged.

## 기기 상태 증분 갱신 후보 · 2026-12-12

같은 기기의 탭 간 알림으로 이미 로드한 device 상태를 갱신할 때 메모리에 있는 키와
확정 revision만 `mindex_state_read_delta_v1`에 보낸다. RPC는 같은 capability의
device 범위에서 추가되거나 revision이 달라진 행을 반환한다. 삭제도 새 revision을
가진 `null` 값으로 전달한다. 새 연결, 이관 readback과 충돌 검토에는 기존 전체
조회를 사용한다. 공용·세션 상태와 쓰기 계약은 기존 경로를 따른다.

알려진 키가 서버에서 사라졌거나 응답 revision이 뒤로 갔으면 갱신을 거부하고
확정 상태를 보존한다. 구버전 서버에서 PostgREST가 새 RPC를 찾지 못하면 기존 전체
조회로 이어간다. 배포 시 새 SQL RPC를 먼저 적용한다. 롤백은 해당 RPC를 제거하고
PostgREST 스키마 캐시를 재로드한다. 테이블과 저장 데이터에는 migration이 필요 없다.

전송량 비교는 합성 상태의 압축 전 JSON 기준이다. 첫 연결에는 적용되지 않으며,
운영 절감량과 Free 한도 충족 여부는 적용 후 결제 주기에서 확인한다.


## 일시 보관 실패 회복 · 2026-11-02

시간 초과·일시 연결 실패는 기존 요청 ID와 미확정 journal을 그대로 유지하여
1초·4초·12초 간격으로 최대 세 번 자동 재시도한다. 같은 retry pass에서
미확정 요청을 두 번 재전송하지 않는다. 응답이 유실돼도 새 요청 ID를 만들지
않으며, 서버의 기존 idempotent receipt를 재확인한다. 권한·형식 오류와 확인된
내용 충돌은 자동 재시도 대상이 아니다. 입력·초안·양쪽 충돌본은 삭제하지 않는다.

실패 안내는 편집 초안·주보 복구본·예배 저장 복구 정보·화면 설정을 구분한다.
동일 오류의 상태 갱신이 재시도/충돌 확인 버튼의 DOM과 키보드 포커스를
반복 교체하지 않는다. 보관 성공 또는 충돌 해소 후에만 실패 안내를 없앤다.
이 회복은 보관 요청 확인이며 예배 저장 RPC나 편집 내용의 자동 적용을 뜻하지 않는다.

## Controller view scale isolation ·2026-11-04

`mindex.ui.presenterThumbScale` uses the device namespace, scoped by the browser
profile identity. It is not a shared worship/project setting. Existing shared
scale values are ignored, not copied to other devices; without a device value
the controller starts at the default size. The legacy 100% value maps to default,
while 130/150/160/200% map to large. The new small setting stores 0.75.
Legacy browser-local scale migrates to device.
The output window and Remote do not receive this controller view setting.

## Native Praise discard · 2026-11-06

- Native 판본의 ‘저장 안 함’은 legacy snapshot RPC 대신 현재 repository에서
  해당 ID만 다시 읽고 검증한다. 성공 시 같은 catalog 항목과 편집 화면만 교체한다.
- 조회 실패, 연결·repository·선택·입력 변경, 저장 시작, 더 최신 catalog revision은
  폐기를 취소한다. 다른 판본의 관계·초안·예배 데이터는 변경하지 않는다.
- 응답 유실 등 미확정 native 저장은 조회만으로 해결됐다고 판단하지 않는다.
  기존 요청으로 다시 저장해 결과를 확인하기 전까지 폐기·이동을 막는다.
- 곡 저장 중 이동하면 진행 중인 저장의 처리가 끝난 뒤 미저장 여부를 다시
  확인한다. 저장 중 입력했거나 실패해 남은 초안은 기존 확인창으로 보호한다.
- Offline Chromium/WebKit 실제 가사 입력·저장 안 함 대화상자 및 경합 검증 통과.
  운영 쓰기 없음. 공유 release의 exact-SHA gate·배포 검증은 별도다.

## 창별 임시 테마 · 2026-11-21

테마는 서버·localStorage·sessionStorage에 저장하지 않는다. 접속/새로고침 시
시스템 설정을 따르고, 버튼으로 바꾸면 현재 창의 메모리에서만 유지한다.
직접 선택하기 전에는 실행 중 OS 테마 변경도 따른다. 직접 선택한 뒤에는
OS 변경이나 서버 갱신으로 선택을 덮지 않는다. 다른 창·기기에 전파하지 않는다.
옛 공용/기기별/브라우저 테마 값은 읽거나 이관하지 않으며 자동 삭제도 하지 않는다.
테마 외 초안·설정의 기존 서버 저장 규칙은 유지한다.
검증: smoke_theme_switch.py의 시스템 기본값/창 격리/재접속/무저장 검사,
smoke_theme_bootstrap.py와 서버 저장·legacy 회귀 검사. 배포 상태는 별도 기록한다.

## 2026-12-05 복구본 키의 동시 보관

예배 최신 복구본·복구 이력 및 Presenter 복구 상태는 정본 편집 문서가 아닌 자동 복구 기록이다. 명시적 STATE_REVISION_CONFLICT에 한해 양쪽 값을 각각 private recovery key에 서버 확인 후 보관하고 최신 포인터를 갱신한다. 이력은 중복 없는 합집합의 최신 12건이며 원본 양쪽 이력은 별도 보관된다. 보관 실패·그 사이 변경은 덮어쓰지 않고 명시적 다시 보관에서 동일 미확정 요청을 재시도한다. 편집 초안·atomic journal·주보 정본·일반 설정 충돌에는 이 자동 절차를 적용하지 않는다.

자동 보존은 `mindex.state.recovery.v1:auto:<원래 키>:<SHA-256>`에 원문 바이트를 그대로 저장해 JSON 이중 인코딩으로 4MiB 제한을 넘지 않는다. 같은 내용은 재사용하고, history는 겹치는 전체 배열 대신 개별 snapshot을 보관한다. 현재 history는 기존 12건·4MiB 범위로 합치며 잘린 항목도 위 개별 보관본에 남는다. 기존 복구본 삭제나 namespace quota 확장은 하지 않는다.

### 2026-12-14 · 예배 복구 이력
일반 저장과 충돌 병합 모두 최근 12건 중 JSON 배열이 UTF-8 기준 4MiB에 들어가는 연속된 최신 구간을 유지한다. 괄호와 쉼표도 포함한다. 작은 배열은 UTF-16 길이의 안전한 상한으로 판정하고, 경계에서는 버퍼 하나로 실제 바이트를 센다. 최신 단일 건도 초과하면 빈 이력으로 덮지 않고 기존 저장 오류 경로를 유지한다. 충돌 시 원본별 보관과 재시도 순서, 예배 본문 atomic save는 유지한다.

### Background dispatch · 2026-12-15

Only queued background writes wait 900 ms during presenter output (normally
300 ms). Pending output snapshot or navigation recovery shortens the batch to
150 ms without restarting its deadline on repeated moves. Explicit flushes and journal writes remain immediate. An unsent key
uses its latest value when its turn arrives. Connection recovery schedules fresh
keys and retries only transient failures. Visibility restoration resumes bounded
recovery. Confirmed conflicts and permission errors require explicit handling.
Recovery history reuses offsets only for the exact same serialized input and
retains the existing 12-entry, 4 MiB UTF-8 suffix rules.

### Paired drafts and save notifications

The optional 2026-12-15 handoff RPC filters device rows by owner and document SHA-256 suffix. Startup requests only identities needed to compare existing editor drafts. With no seed it receives no bodies. Opening the recovery dialog or pairing requests the current identity across authors. Subscription, foreground and timer refreshes read changed known rows (including tombstones) and new matching rows. A missing RPC (PGRST202) uses the previous full-read and device delta path. Access failures never switch owners or overwrite a draft. Startup only seeds missing snapshots, matching project, module, ID and complete draft JSON. Keep matching drafts available for explicit re-pairing. Never remove independent author copies. A revert before flush supersedes the queued edit even when it matches the last confirmed value. A confirmed no-op emits no peer invalidation. Recovery replay still notifies peers.

For automatic pre-save history compare the most recent snapshot for the same service within the bounded 12-entry history, even across alternating services. Preserve distinct reasons, A → B → A edits, the 4 MiB limit and conflict archives. No historical data migration or deletion is required.

## 예배 복구본 직접 선택

예배 좌측 복구본에서 같은 회차의 편집 초안과 보관된 순서를 비교한다. 편집창에 덮어쓰기를 확인하면 현재 입력과 선택본을 각각 보존한 뒤 해당 회차만 미저장 상태로 바꾼다. 예배의 최신 리비전과 공통 양식은 유지하고, 사용자가 직접 저장할 때 기존 atomic save를 사용한다. 저장·재생·송출 중이거나 보관 실패, 화면 전환, 입력 변경, 취소 시 적용하지 않는다. 일반 초안 복원은 기존 병합 방식을 유지한다.

### 첫 예배 목록과 실시간 갱신

같은 연결의 초기 예배 목록을 받아 찬양 ID 활성화를 기다리는 동안에는 실시간 목록 비교를 보류한다. 화면의 빈 목록을 기준으로 모든 예배를 신규 등록으로 오인해 다시 받지 않는다. 실제 변경 알림은 대기열에 남겨 초기 로드 뒤에 확인한다. 다른 로드에 합류하거나 화면을 떠나거나 활성화가 실패하면 해당 요청의 대기 상태만 해제한다. 초기 로드 이후의 전체 목록 대조와 삭제 보호는 유지한다.

### 홈 예배·주보 요약

초기 예배 유형과 목록을 모두 읽은 뒤 현재 연결의 빈 홈에서만 예배·주보 요약을 먼저 계산한다. 초기 조회의 임시 자료를 사용하며 편집 상태, 저장 기준, 실제 예배 목록은 찬양 활성화 전까지 변경하지 않는다. 다른 화면, 읽기 실패, 연결 교체, 취소, 이미 채워진 목록에는 적용하지 않는다. 요약은 실제 화면과 동일한 부서명·별칭, 중복·집회 없음 필터를 사용한다. 다른 통계가 도착해도 준비된 요약을 유지한다.

### 첫 연결의 비어 있는 범위 · 2026-12-22

이 초기화에서 기기 토큰을 새로 발급했으면 해당 기기와 세션 저장소는 빈 상태에서 시작한다. 기존 기기에서 세션 UUID만 새로 만든 경우에는 세션만 비어 있다. 공유 설정은 항상 서버에서 확인하고 기존 토큰·세션의 읽기, 이관, 재시도 및 충돌 검사는 그대로 수행한다. 새 범위도 첫 실제 쓰기에는 revision 0과 기존 요청 ID 검사를 사용한다.

세션의 화면 기본값 11개는 서버 값이 비었고 해당 키의 대기·실패·진행 중인 변경이 없을 때만 기록을 생략한다. 선택 해제나 기본값으로 돌아갈 때 기존 변경이 있으면 그대로 보낸다. 탭 상태와 초안·복구 기록은 제외한다.

### 홈 초기 렌더링과 대용량 캐시 기록

홈에서 추가로 읽을 예배 상세가 없을 때는 초기 목록 반영 직후의 중간 렌더링을 생략하고 컨트롤러 복원과 상태 정리가 끝난 뒤 한 번 갱신한다. 상세 조회가 남으면 중간 화면을 유지한다.

찬양의 읽기 전용 캐시는 첫 화면 표시 후 128행씩 직렬화하며, 누적 작업이 약 3ms에 도달하면 다음 묶음 전에 브라우저로 제어를 돌려준다. 각 양보 지점 이후와 최종 쓰기 전에 세대를 재검사한다. 이전 기록을 부분 저장하지 않고 기존 형식의 완성된 스냅샷 한 건만 쓴다. 초안과 운영 저장 경로는 변경하지 않는다.

### 홈에서 찬양 활성화 중 예배 선택과 검색

- 같은 연결의 임시 예배 목록을 홈 요약과 왼쪽 다가오는 예배에서 함께 사용한다. 7일 범위와 부서명·별칭·집회 없음·대체 규칙을 유지한다. 임시 행은 편집 상태나 저장 기준에 넣지 않는다.
- 준비 중 선택한 예배는 활성 표시와 aria-busy로 표시한다. 처음 읽은 목록이 정상 반영된 뒤 현재 홈에서 마지막 선택을 한 번만 연다. 이동·입력·연결 교체·실패 시 예전 선택을 실행하지 않는다. 편집 및 송출은 기존 ID, manifest, 저장 기준 검증을 거친다.
- 시작 시 진행 중인 native 가사 검색 목록 조회에 합류한 검색은 완료 직후 같은 manifest를 다시 확인하지 않는다. 일반 목록 갱신은 기존 검사를 유지한다. 홈 검색 중에는 결과가 준비되기 전 빈 결과로 확정하지 않고 왼쪽 목록과 중앙 결과가 모두 최신 입력을 반영한다.
- 1,905곡과 예배 225건을 같은 로컬 응답으로 재생했다. 새 Chromium 컨텍스트 각 40회, 15Mbps 공유 대역폭과 요청당 35ms 대기 모델, 페이지 탐색 시작 기준. 시작 화면이 사라지고 홈 요약이 보이는 시간 중앙값 777.3→237.7ms, 다가오는 예배 버튼 표시 830.2→237.7ms. 전체 준비는 중앙값 830.2→829.5ms, P95 1123.7→1186.7ms, 1초 초과 8→9회다. 버튼 표시 시각은 예배 편집이나 송출 준비 완료 시각과 구분한다.

## 송출 중 예배 저장 연결 복구

예배 전체·항목 저장이 네트워크 오류로 실패하면 열린 편집창에서 마지막 저장 시도만 한 번 자동 재시도한다.
오프라인이면 online 이벤트를 기다리고, 온라인 상태에서 응답만 유실되면 잠시 후 재시도한다.
서버 복구 기록 재전송이 끝난 뒤 같은 프로젝트·예배·입력인지 재확인한다. 이후 입력이나 변경된
회차에는 자동 적용하지 않는다. 편집창을 종료한 뒤에도 오프라인 초안이 보존된다고 가정하지 않는다.
권한·충돌·검증 오류와 주보에서 별도 실행하는 광고 저장은 이 경로에서 자동 재시도하지 않는다.

이미 준비한 요청은 원래 requestId와 본문 그대로 재전송한다. 생성된 문서 updatedAt만 제외한
전체 요청과 기준 revision이 동일하고 반환된 예배 revision이 실제 커밋과 일치할 때만 완료로 처리한다.
새 입력과 다른 이전 요청은 자동 전송하지 않고 기존 수동 확인 절차를 유지한다.
로컬 검사는 smoke_atomic_save_runtime.py의 실제 송출 팝업과 격리된 RPC로 수행한다.
