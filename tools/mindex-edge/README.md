# Mindex Cloudflare staging

2026-12-23. 운영 앱의 연결과 저장 원본은 Supabase에 유지한다. 이 디렉터리는 별도 Cloudflare 계정의 비공개 Worker와 초기 D1 스키마만 관리한다.

## 계정과 호출

이 디렉터리에서 ./cf-mindex로 실행한다. Wrangler 4.173.1과 Node 24에서 검증했다. PATH에 wrangler가 없으면 WRANGLER_JS를 해당 패키지의 bin/wrangler.js 절대경로로 설정한다. macOS의 XDG_CONFIG_HOME을 Mindex-cloudflare로 분리하고 대상 계정은 wrangler.jsonc와 스크립트 양쪽에서 지정한다. OAuth의 권한 범위와 도구에서 선택한 대상은 별개다. 인증 자료는 저장소에 두지 않는다.

- ./cf-mindex d1 list --json 에서 세 DB의 이름과 UUID를 확인한다.
- ./cf-mindex deployments status 와 ./cf-mindex versions view <version> --json 으로 서버 바인딩을 대조한다.
- 초기 스키마는 이미 적용했다. app.sql, bible.sql, history.sql은 새 DB 초기화용이며 기존 테이블의 변경을 자동으로 처리하지 않는다.
- 배포 버전 50adf2e0-b1c6-4bd1-8b53-5a2d7ade6ec6. 공개 route, workers.dev, preview URL 없음. fetch는 항상 404를 반환한다.

신뢰하는 같은 계정의 Worker에서 mindex-api-stage를 서비스 바인딩으로 연결할 때만 RPC를 사용한다. 앱 사용자 인증, 기기 소유권 검사, 입력 권한은 호출자 책임이다. 외부 요청을 그대로 전달하지 않는다. 현재 앱과의 Supabase RPC 호환 계층은 배포하지 않았다.

## RPC

- list(kind, after, limit) 는 본문 없이 최대 200건을 반환한다. 다음 커서는 직전 행의 sort_key와 id다.
- read(kind, id, revision) 은 최신 또는 지정 버전을 반환한다. 지정한 이력이 APP에 없으면 HISTORY를 조회한다.
- save({kind,id,device,requestId,expected,label,sortKey,body}) 는 신규 expected 0부터 시작한다. body는 완성된 회차 또는 문서 객체다. 압축 전 최대 4 MiB, gzip 후 최대 950,000바이트다. 초과하면 TOO_LARGE로 거절한다.
- 요청마다 고유 ID를 쓴다. 응답이 끊기면 정확히 같은 요청을 재전송한다. 같은 버전·내용의 재전송은 replayed를 반환하고 다른 내용의 동일 키는 REQUEST_ID_REUSED가 된다. 충돌 시 REVISION_CONFLICT를 받고 drafts(device,kind,id)와 recover(device,kind,id,requestId)로 원본을 복원한다. 사용자가 합친 뒤 현재 revision과 새 요청 ID로 저장한다. 이전 충돌 초안은 자동 삭제하지 않는다.
- scripture(translation,book,chapter,from,to) 는 같은 장의 절 범위를 반환한다. 장별 압축 데이터가 있으면 활성 절을 범위로 읽고 기존 절 단위 자료도 읽을 수 있다.
- APP의 heads, revisions, recovery는 예배·찬양·주보·기본값·일정·교회력·미디어 메타데이터·설정의 공용 문서 저장 구조다. 기존 PostgreSQL 테이블을 그대로 복제하지 않는다. 이력 이관·정리 작업, 대형 파일 분할, 실제 미디어, 검색 인덱스와 운영 전환은 포함하지 않았다.

## 검증

node test.mjs 는 Miniflare 5.20261208.1을 사용해 메모리 내에서 Worker 간 RPC, 동시 저장, 재시도, 충돌 초안, 강제 실패 롤백, 한글, 성경과 보관 이력을 검사한다.

node check-d1.mjs 는 명시적 원격 검사다. 로컬 api.mjs에서 Wrangler CLI로 동일 SQL을 Mindex D1에 보낸다. 임시 UUID 하나를 만들고 그 ID의 행만 삭제 후 확인한다. CLI 다중 문장은 D1 batch의 트랜잭션 검증을 대체하지 않는다.

## 원격 Worker 확인 · 2026-12-23

Mindex 대시보드에서 계정 하위 도메인 mindex-b69.workers.dev가 초기화됐다. mindex-api-stage의 공개 경로는 없다. Wrangler 원격 서비스 프록시는 초기 TLS 오류 이후 HTTP 200을 반환했다. 앱 목록과 가상 역본 조회는 빈 배열, 없는 아카이브는 null이었다.

probe.mjs는 임시 검사 전용이다. 본 Worker 배포에 포함하지 않는다. 내부 예약 실행과 로컬 Wrangler 원격 서비스 바인딩 호출이 같은 시험 ID를 공유하고 settings 리비전 1을 먼저 획득한 쪽만 진행한다. 원격 API 버전 50adf2e0-b1c6-4bd1-8b53-5a2d7ade6ec6에서 300장 생성, 동시 수정 1건 성공과 1건 충돌, 기기별 초안과 내용 대조, 중복 재시도, 검토 후 저장, 과거 판본과 최종본 대조가 PASS였다. D1 별도 조회로 예배 이력 3건과 남은 충돌 초안 1건을 확인했다. 합성 데이터 한 회 검증이며 성능 측정은 아니다.

임시 Worker 삭제 후 부가 KV 목록 조회는 권한 오류가 발생했다. KV 바인딩이나 네임스페이스를 만들지 않았다. Worker 부재(10007) 및 기존 API 버전 유지, 시험 ID에 해당하는 행 8개 삭제와 잔여 0건을 독립 확인했다. GitHub Pages, 기존 앱, 운영 Supabase와 합심은 변경하지 않았다.

## 앱 연결 비교 (로컬 전용)

Node 24에서 miniflare 5.20261208.1과 @electric-sql/pglite 0.3.14를 설치한 모듈 경로를 NODE_PATH로 지정한다. browser.py는 Python Playwright와 Chromium, WebKit이 필요하다. 이 디렉터리에서 실행한다.

- `node preview.mjs`가 출력한 127.0.0.1 주소로 접속한다. 이 서버가 제공하는 HTML에만 로컬 표시를 넣고 기존 접속 설정을 제거한다. GitHub Pages 및 일반 앱은 Supabase를 유지한다. 종료 시 테스트 데이터는 사라진다. 실제 자료를 입력하지 않는다.
- `node test.mjs`로 Worker의 CAS, 복구본, 이력, 재시도 동작을 검증한다.
- `node compare.mjs`로 저장소의 PostgreSQL 마이그레이션을 PGlite에서 실행한다. 예배 생성·수정·재전송의 주요 필드와 충돌, 찬양 단건 저장·조회, 주보·부서 양식·월 일정의 삽입·갱신·오래된 리비전 처리를 대조한다. 별도로 D1에 동시에 두 요청을 보내 하나만 반영되는지 확인한다.
- `python3 browser.py`는 기존 앱과 Supabase JS 클라이언트를 통해 300장 예배, 주보와 공통 양식, 월 일정, 찬양 수정, 연결 찬양 변경분, 프레젠터 변경 조회, 기기별 초안과 테스트 성경 구절을 점검한다. 브라우저의 외부 요청은 차단한다.

### 검증 범위

이 연결은 로컬 전용이다. 공개 인증, RLS와 동등한 권한, 모든 SQL 제약, 대규모 조회 비용, 실시간 채널, 기기 모니터, 파일 저장과 외부 송출은 검증하지 않았다. 지원하지 않는 RPC와 관계는 오류를 반환한다. 로컬 예배 유형과 성경 두 절은 테스트용이다. 주보의 구형 곡 ID와 별도 scripture_id 연결은 명시적으로 거절한다. 기존 Worker 배포에는 이번에 추가한 revision과 translations 메서드가 없다. 원격 서비스에 이 브리지를 공개하지 않는다.

## 원격 앱 실험 · 2026-12-23

전용 계정의 mindex-contract-lab-141 D1만 사용했다. lab.jsonc는 운영 설정과 분리되어 있다. Wrangler 원격 미리보기에서 lab.mjs가 bridge와 api를 호출한다. 테스트 D1 한 곳에 app.sql, history.sql, bible.sql, lab.sql의 빈 테이블을 준비한다. 실자료를 넣거나 공개하지 않는다.

1. 이 폴더에서 `sh start-lab.sh`를 실행한다. 출력된 세션 폴더 안에 일회용 키, 개발용 인증서와 Worker 스냅샷이 생성된다.
2. `node lab-server.mjs <세션 폴더>`가 출력한 HTTPS 루프백 주소를 `python3 lab-browser.py <주소>`에 전달한다. 인증서 예외는 임시 Playwright 컨텍스트에만 적용된다.
3. `node lab-policy.mjs`는 별도 PGlite에서 2026-08-01 Supabase Storage 정책 SQL을 수행한다. 기본 테이블 권한을 부여한 테스트 스키마에서 anon과 authenticated의 해당 버킷 CRUD 및 다른 버킷 차단을 확인한다.
4. 종료 후 테스트 프로세스를 중지하고 세션 키 및 합성 데이터를 정리한다.

최종 실행에서 Chromium과 WebKit 사이 주보 저장 시작부터 상대 알림 수신 후 재조회까지 826, 822, 668, 886ms였다. 열린 주보 설교 요점이 별도 조작 없이 갱신되기까지 1457ms가 걸렸다(1회). 연결 복귀, 오래된 저장 거절, 로컬 편집 보존, 기기 토큰 격리, PNG 원본·디코딩, WAV·WebM 바이트 일치, 중복 거절과 덮어쓰기 및 삭제를 확인했다. 키 누락은 401, 다른 버킷은 403, 삭제한 파일은 404였다. 테스트 후 데이터 0건.

제약은 아래와 같다.

- 같은 Mac의 독립 브라우저 두 개에서 합성 데이터를 사용했다. 실시간 알림은 주보·앱 설정·초안용 시험 채널에서 350ms마다 변경을 조회한다. Supabase Realtime WebSocket, 물리 기기 두 대, 장시간 부하 및 연결 비용은 비교하지 않았다.
- R2 버킷 목록 조회가 10000 인증 오류로 실패했다. 시험용 D1 BLOB은 512 KiB 이하 PNG, WAV, WebM 경로만 허용한다. 운영용 R2, 50 MiB 파일, Range 재생은 검증하지 않았다.
- Worker의 임시 키와 앱용 테스트 키는 세션 격리에만 사용한다. 로그인 토큰 검증이나 전체 운영 권한 정책을 구현하지 않는다. 공개 파일 경로도 테스트 프록시 안에서만 유효하다. 운영 Supabase의 현재 정책 및 로그인 여부에 따른 권한 일치는 별도 대조가 필요하다.

## WebSocket과 대용량 동영상 실험

테스트 계정 전용 relay.jsonc를 사용한다. 비공개 Worker mindex-ws-contract-141 안의 Room Durable Object가 토픽별 알림을 전달한다. lab.jsonc에서만 RELAY를 연결한다. 저장은 HTTP를 사용하며 수신은 WebSocket이 기본이다. 연결이 끊기면 마지막 이벤트 번호 이후의 알림을 다시 받는다. 100건을 초과하면 전체 재동기화를 요청한다. 운영용 인증이나 기기 연결 권한을 대신하지 않는다.

- Node의 기존 의존성 외에 ws 8.23.1이 필요하다. 테스트 프록시의 WebSocket 업그레이드는 동일 출처만 허용한다.
- bench.py에 HTTPS 프록시 주소를 전달한다. 같은 Mac에서 Chromium과 WebKit을 별도로 실행한다. WebSocket, 폴링, 폴링, WebSocket 순서로 6회씩 양방향 교대 저장한다. 연결 전 초기화 시간은 제외한다. lab-browser.py가 실제 열린 편집기 및 충돌 보존을 별도로 검사한다.
- start-lab.sh --r2는 테스트용 mindex-contract-lab-141 버킷이 있을 때만 사용한다. 미리보기 설정에만 VIDEO 바인딩을 추가한다. lab-server.mjs의 --local-r2 옵션은 미디어만 Miniflare로 보내므로 원격 R2 검증과 구분한다.
- video.py에 HTTPS 프록시 주소와 lab.mp4 경로를 전달한다. 합성 H.264 테스트 패턴은 1920×1080, 24fps, 34초, keyframe 48, 10Mbps, faststart를 사용했다. 50MiB 이하의 해당 테스트 파일만 허용한다. 프록시가 multipart를 풀어 Worker에 전송하므로 전체 업로드 시 프록시 메모리를 사용한다. 별도의 운영 업로드 구현이 필요하다.

2026-12-23 원격 D1 및 Durable Object 측정값. 단위 ms, 각 12회. 저장 시작에서 상대 수신까지의 중앙값은 폴링 894.5, WebSocket 657.5였다. 저장 시작에서 수신 측 본문 재조회까지의 중앙값은 1048, 804.5였고 최댓값은 1238, 984였다. 재조회까지 1초 초과는 9회, 0회였다. 열린 주보 편집기에서 별도로 관찰한 자동 갱신 3308ms는 이 수치에 포함하지 않는다.

로컬 R2에서 42,901,277 bytes 원본과 내려받은 내용의 SHA-256이 일치했다. Chromium과 WebKit에서 재생 및 28초 이동 후 연속 프레임 표시를 확인했다. 구간과 끝부분 요청은 206, 범위 밖은 416. 원격 R2 목록 및 생성은 10000, 바인딩은 10085로 실패했다.

### 열린 주보 편집창 자동 갱신

테스트 프록시에 `python3 editor-bench.py https://127.0.0.1:PORT --race`를 실행한다. 합성 예배 한 개와 주보를 생성한다. Chromium에서 저장하고 별도 WebKit 편집창의 개요 입력값이 바뀐 다음 프레임까지 24회 측정한다. 최초 로드는 제외한다. 마지막에는 조회 응답을 보류한 사이에 입력하고 포커스를 해제한 후, 응답과 다음 저장 알림 모두 초안을 보존하는지 검사한다.

원격 실험 D1에서 변경 전 24회와 변경 후 48회의 저장 시작 기준 중앙값은 2413 → 875ms, P95는 2579 → 1104ms, 최장은 4334 → 1166ms였다. 1초 초과는 24/24 → 9/48이었다. 알림 수신 기준 중앙값은 1845 → 299ms, P95는 1978 → 365ms였다. 같은 Mac에서 실행했고 각 실행마다 합성 예배가 추가됐다. 운영 규모의 성능은 별도 검증이 필요하다.

연결 자료의 리비전 목록을 대조할 때 현재 주보만 제외한다. 다른 예배·주보·일정·교회력·찬양의 변경은 보수적으로 무효화한다. 같은 일정 월과 위원표 월의 캐시가 있을 때만 원본 조회를 생략한다. 현재 비교 비용은 관련 테이블의 전체 행 수에 비례한다.

### 저장 단계와 주기 조회 비교

`editor-bench.py`의 표준 출력을 파일에 담고 `python3 editor-stats.py 로그파일`로 집계한다. 실험용 Worker에서 PATCH에만 Server-Timing을 제공한다. Worker 시간은 D1 대기를 포함한 경과 시간이다. batchSql은 준비와 커밋 두 묶음에서 D1이 보고한 SQL 시간의 합이다. transportAndProxy에는 브라우저와 로컬 프록시의 대기도 포함된다. broadcast는 저장 응답 헤더 수신부터 상대 브라우저의 알림 수신까지다. 실제 모니터 표시는 직접 측정하지 않으며 WebKit의 보이는 입력값이 바뀐 다음 애니메이션 프레임을 기준으로 한다.

주보 content와 layout을 모두 교체하는 PATCH에 한해 부모 예배 존재와 현재 리비전을 복구본 준비 SQL에서 확인한다. 커밋은 별도 트랜잭션에서 리비전을 다시 검사한다. 일부 필드 변경은 기존 병합 경로를 유지한다. 15초마다 수행하는 연동 조회도 서비스와 두 달 설정이 같은 캐시의 의존 리비전이 일치하면 원문을 재계산하지 않는다.

교차 측정은 원격 미리보기용 임시 사본에서만 수행한다. 새 합성 주보를 리비전 1로 만들고 96회 순서대로 수정한다. 홀수 회는 기존 병합 경로를 사용하고 조회 요청에서 known_dependencies를 생략한다. 짝수 회는 최적화된 경로를 사용한다. 별도 시험 분기는 배포 코드에 포함하지 않는다.

동일 세션 각 48회 결과는 저장 시작부터 상대 화면까지 중앙값 918.5 → 805ms, P95 1497 → 982ms, 최장 3831 → 1041ms, 1초 초과 15 → 2회였다. PATCH 중앙값은 391.5 → 270.5ms, Worker 경과 시간은 322 → 198ms, 응답 이후 알림까지는 240 → 240ms였다. 개선 후 1020ms 사례에서는 저장 요청 중 Worker 외 구간이 202ms였고 1041ms 사례에서는 다른 동기화와 겹쳐 수신 후 조회 시작까지 289ms가 걸렸다.

### 운영 이관 전 확인 순서

1. Mindex 전용 계정에서 R2 목록 조회와 Worker 바인딩을 확인한다. 전용 계정의 권한 갱신 후 비공개 복제 버킷에서 목록 조회와 원본 검증을 확인했다. 합심의 인증 설정은 변경하지 않는다.
2. 운영과 분리한 R2에서 영상 원본 일치, 구간 재생, 권한별 접근을 확인한다. 임시 키 기반 프록시는 운영 권한 검증에 사용할 수 없다.
3. Supabase 원본을 유지하고 별도 복제본에서 예배와 주보 리비전, 이력·복구본, 미디어 참조와 파일 해시를 대조한다. 운영 규모로 의존 리비전 조회 비용도 측정한다.
4. 쓰기 전환 전에 마지막 변경분 반영과 복원 리허설을 진행한다. 전환 이후 생성된 쓰기를 보존하고 기존 경로로 되돌릴 수 있는지 확인한 뒤 운영 전환을 결정한다.

### 복제 사전 점검

1. 민덱스 Supabase SQL Editor에서 replica-counts.sql과 replica-media.sql을 각각 실행하고 결과를 로컬 비공개 폴더에 JSON 배열로 내보낸다. 행 수는 실제 count이며 relation_bytes는 인덱스를 포함한 PostgreSQL 용량이다. D1 예상 크기와 구분한다.
2. 이 디렉터리에서 `node replica-check.mjs counts.json media.json`을 실행한다. replica-plan.json에 중복·미등록·누락된 테이블이 있거나 미디어 크기·ETag가 없으면 중단된다. 이 도구에는 원본 데이터 읽기 권한이나 대상 쓰기 기능이 없다.
3. bible은 성경 전용 변환 후보이고 app은 현재 본문과 연결 키 후보다. history는 이력 및 재시도 영수증의 의미를 보존하며 D1 자료 구조에 맞게 분리한다. rebuild는 검색 캐시 및 집계 재생성 대상이다. preserveForReview는 구버전 데이터와 백업 등을 보존하고 참조 관계부터 확인한다. reviewPrivate은 소유자·장치 범위를 검증하기 전까지 이관하지 않는다. exclude는 일회성 인증, 세션 및 비밀정보로 원본에서 삭제하지 않고 대상에 복제하지 않는다. 분류는 검토용이며 일괄 쓰기 허용 목록이 아니다.
4. 파일 복제 시 services, shared, song-audio 외 other도 포함한다. 동일 시점의 원본 스냅샷은 별도로 확보한다. 복제 후 같은 SQL을 다시 실행하고 `node replica-check.mjs counts.json media.json later-media.json`으로 원본 변화 여부를 확인한다. 그룹 지문은 경로·크기·ETag·변경 시각만 비교한다. 전송 검증에는 각 원본과 R2에서 다시 읽은 바이트의 SHA-256 비교가 별도로 필요하다. 원본이 바뀌면 해당 그룹 차이를 재확인한다.
5. `node test-replica.mjs`로 PGlite 합성 자료에서 분류와 변경 감지를 테스트한다. 집계 파일을 Git에 올리지 않는다. 운영 전환 전에 R2 권한 및 공개 범위, 백업의 복원 가능성, D1 변환 후 참조 무결성과 실제 앱 동작을 별도로 확인한다.


### 비공개 복제본 변환 · 2026-12-24

`python3 convert-replica.py /private/path/input /private/path/new-output`은 네트워크 없이 실행한다.
입력은 동일 시점의 검증을 마친 `스키마.테이블.jsonl`과 경로, 바이트 수, SHA-256, MIME 순서의 배열을 한 줄씩 담은 `media.jsonl`이다.
입력과 출력은 모두 체크아웃 밖에서 관리한다. 출력 경로는 새로 만든다. 이 명령은 원격 DB를 갱신하지 않는다.
결과는 app.sqlite, bible.sqlite, history.sqlite 세 파일이다. 기존 원본 백업은 별도로 보존한다.

- 예배 원본의 save_revision 0은 service에 남기고 편집용 최초 revision은 1로 둔다. archive_zero에서 과거 revision 0을 조회한다.
- 삭제 표시가 있는 찬양은 활성 목록에서 제외한다. 발급 ID와 검색 자료, 참고 링크와 저장 성구는 import_catalog에 보관한다. 검색 자료는 복제 시점 기준이며 쓰기 후 재색인은 별도 전환 작업이다.
- imported_state의 원소는 소유자 SHA-256과 scope, key로 분리한다. 공유 값은 shared 전용이다. 첫 편집에서만 기존 revision을 초기화하며 이후 저장과 충돌 처리는 기존 CAS 경로를 따른다. import_journal은 과거 요청의 조회 및 대조용이다. 기존 영수증이 신규 저장의 중복 방지에 자동 참여하지 않는다.
- 성경 75권 코드 순서를 유지하고 장 단위로 메타데이터와 비활성 절까지 저장한다. 원본 역본 UUID와 translation_key를 구분한다. 오래된 절 단위 테스트 자료의 조회도 유지한다.
- 공개 전환 전에는 재대조, 미디어 URL 전환, 쓰기 후 색인 갱신, 인증 및 원본 영수증 호환을 검증한다. 인증·세션 제외 목록은 replica-plan.json을 따른다. 로컬 어댑터 변경이 기존 비공개 Worker에 자동 반영되지는 않는다.

### 실제 앱과 복제본 비교 (수동 검증 전용)

- 저장 시험은 빈 합성 DB만 사용한다. `python3 browser.py`는 로컬 Miniflare를 시작한다. HTTPS 루프백 주소를 인자로 주면 해당 실험 서버에 300장 예배와 찬양, 부서 양식, 월 일정, 기기별 초안을 저장하므로 복제본과 분리한다. `lab-browser.py`는 실제 주보 탭으로 이동해 앱과 입력란이 보이는지 확인한 다음 재연결과 미저장 입력 보존을 검사한다.
- 복제본 시험은 별도 세션에서 `replica-preview.mjs`를 임시 진입점으로 사용한다. APP/BIBLE/HISTORY는 Mindex 복제 DB 세 개, MEDIA는 비공개 복제 버킷, SANDBOX는 별도 합성 기기 설정 DB에 바인딩한다. 시작 전에 네 DB의 ID가 서로 다른지 확인한다. 운영 호스트에 경로를 등록하지 않는다. start-lab.sh와 같은 일회용 인증 및 루프백 TLS로 Wrangler 원격 미리보기를 18701 포트에서 시작한다. `node lab-server.mjs 세션경로 --replica`가 출력한 주소로 `python3 replica-browser.py 주소 비공개경로/app.sqlite`를 실행한다. 종료 후 세션 키를 폐기한다.
- 복제본에는 SELECT만 허용한다. 기기 상태는 합성 DB에서만 읽고 쓴다. 미디어는 등록된 50 MiB 이하 파일의 내용 대조용이다. 이 모드에서는 WebSocket을 연결하지 않는다. 실제 원본의 인증·공유 설정, R2 스트리밍과 운영 URL 전환은 검증하지 않는다.
- 주보 목록은 service_id 순서와 범위를 지킨다. 기기 변경분 조회에서 기존 키가 없으면 STALE_STATE_RESPONSE가 발생한다. 찬양 목록은 ID와 리비전만으로 manifest를 만들고 앱이 읽을 수 없는 ID는 저장 전에 거부한다. 성경 권 순서는 숫자로 비교한다. 담당자 조회와 영상 검색은 복제본에서 실행할 수 있다. 영상 검색은 예배 전체 압축을 풀어 검사하므로 운영 전 색인이 필요하다.
- `node compare.mjs`는 로컬 Postgres 호환 엔진에서 마이그레이션을 실행해 주요 저장과 영상 검색 결과를 비교한다. 운영 Supabase와 전체 기능이 같다는 의미는 아니다. 실제 인증과 파일 권한, 대량 검색 비용과 운영 부하 검증이 남아 있다.

### 2026-12-24 격리된 앱 호환성 검사

- `node compare.mjs`, `node test.mjs`, `node lab-policy.mjs`, `python3 browser.py`로 로컬 검사한다. 담당자 변경의 대상 예배 집합과 각 revision, 재시도 영수증을 대조한다. 삭제는 새 revision에 남긴다. 이전 저장 재전송으로 목록이 복원되거나 부모를 삭제한 뒤 주보만 생성되면 실패다.
- 새 복제본 변환은 성경 검색용 장별 행, 과거 콘티와 후보, 기존 연결 곡의 제목·찬송가 번호, 변경 영수증을 포함한다. 변환 결과를 기존 원격 복제본에 자동으로 덮어쓰지 않는다. 이미 발급된 원본 곡은 과거 참조 전수 검사 전까지 삭제를 차단한다.
- `python3 browser.py <주소>`는 별도 합성 DB 전용이다. app.sql과 bible.sql, lab.sql 및 시험용 성경·교회력·콘티 행이 필요하다. 실데이터 복제본에서는 쓰기 검사를 금지한다.
- `python3 -u editor-bench.py <주소> --race`로 다른 브라우저의 열린 주보에 변경이 실제 표시되는 프레임을 측정한다. `python3 editor-stats.py <로그>`로 구간별 집계를 확인한다. 성공한 PATCH의 Worker 알림에는 본문을 담지 않는다. 전송 확인이 없으면 앱에서 다시 알린다. 수신은 저장 응답보다 빠를 수도 있다. 목록과 열린 편집기 조회는 병렬로 시작하며 로컬 초안 보호는 유지한다.
- `python3 -u video.py <주소> <lab.mp4 경로> 5`는 최초 성공 시 전체 해시, Range와 두 엔진 재생·탐색을 검사한다. 테스트 프록시에서 10 MiB 초과 MP4를 5 MiB씩 최대 네 조각 동시 전송한다. 실패한 조각만 한 번 재시도하고 조립 후 조건부 키 생성으로 공개한다. 브라우저부터 프록시까지는 전체 파일을 전송한다. 운영 인증, 직접 전송, 장기 보관 및 중단된 업로드 정리는 별도 검증 대상이다.

#### 원격 미리보기 측정 결과

Chromium에서 저장을 시작해 WebKit의 열린 주보 입력란에 값이 표시된 다음 프레임까지 측정했다. 단계는 겹칠 수 있다. 각 24회, 단위 ms, P95는 오름차순 23번째다.

| 구간 | 이전 중앙값 | 이전 P95 | 변경 중앙값 | 변경 P95 |
| --- | ---: | ---: | ---: | ---: |
| 저장 시작부터 반영 | 1910 | 2606 | 1293.5 | 2342 |
| 저장 요청 응답 | 581.5 | 1095 | 797 | 1126 |
| 수신 후 편집기 조회 시작까지 | 432 | 702 | 82 | 330 |
| 수신 후 화면 표시까지 | 827.5 | 1265 | 472 | 799 |

단순 병렬 조회만 적용한 중간 측정은 중앙값 1770.5, P95 3266이었다. 최종 방식은 저장 요청이 알림 수락까지 기다리므로 발신 측의 응답 시간은 늘었다. 전체 시간은 전후 각 24회 모두 1초를 넘었다. 최장 시간은 2797에서 2849로 증가했다. 변경 후 최장 표본은 저장 요청에서 Worker와 릴레이를 제외한 구간에 1618ms가 걸렸다. 이 구간에는 원격 미리보기 프록시와 네트워크가 모두 포함된다. 과거 6840ms 한 건의 원인은 소급해서 확인할 수 없다.

동일한 38,618,184바이트 합성 MP4의 기존 단일 전송은 5회 중 2회 프록시 내부 오류, 3회 제한 시간 초과로 성공 분포를 산출하지 못했다. 과거 98.17초는 별도 1회다. 변경 후 성공 시간은 54.72, 84.06, 140.56, 125.50, 88.17초로 중앙값 88.17초, P95 140.56초였다. 40조각 중 3조각을 한 번씩 재전송했다. 최초 성공 파일만 전체 해시·구간·탐색을 검증했다. 이 결과는 직접 R2 업로드 성능을 대표하지 않는다.

### 2026-12-24 직접 전송 및 Remote 검증

- `python3 direct-video.py /비공개경로/lab.mp4`는 합성 파일 해시를 고정하고 로컬 Chromium 앱의 파일 선택과 자료 경로 생성 후 테스트용 Python 바인딩으로 같은 파일을 Mac의 Wrangler R2 Object API에 전달한다. 본문은 Worker와 로컬 HTTP 게이트웨이를 지나지 않는다. 설치 앱에 Wrangler 인증을 내장하지 않는다. PUT 시간에는 CLI 시작도 포함하고, GET 해시 대조와 이번 실행 파일 삭제는 별도다. 한 건이라도 실패하면 검사를 실패로 남긴다.
- 같은 38,618,184바이트 파일의 직전 프록시 분할 전송 5/5 중앙 88.17초, P95 140.56초. 직접 전송은 71.40초 후 fetch 오류 1건, 이후 109.81, 64.07, 72.26, 104.59초에 성공했다. 성공 4건의 중앙 88.425초, P95 109.81초. 소표본의 nearest-rank P95는 최댓값이다. 실패한 키도 원격에서 미존재를 확인했다. 연결 오류를 해결하거나 직접 전송의 우위를 입증하지 못했다.
- 웹 준비 파일은 `r2-ticket.mjs`와 `r2-upload.mjs`다. 테스트 버킷과 합성 파일만 허용한다. 별도 비공개 프로젝트에 aws4fetch 1.0.20과 세 모듈(서명, 업로드, test-r2-ticket.mjs)을 두고 `node test-r2-ticket.mjs`를 실행한다. `python3 test-r2-browser.py /비공개경로/lab.mp4`는 두 브라우저의 요청을 모두 가로챈다. 실제 R2 서명 검증과 구분한다.
- 웹에서 사용하려면 전용 테스트 버킷 범위의 S3 자격을 Worker secret TEST_R2_ID, TEST_R2_SECRET으로 설정한다. SIGN_ORIGIN은 승인된 HTTPS 앱 origin 하나다. 같은 출처 POST /lab/r2-ticket에서 issueUpload에 실제 세션과 예배·요소 쓰기 권한을 확인하는 authorize 콜백을 주입해야 한다. 버킷 CORS는 해당 origin의 PUT과 Content-Type, If-None-Match만 허용하고 앱 CSP에 테스트 R2 호스트를 지정한다. 서명 URL은 300초 유효하며 길이·타입·덮어쓰기 방지 조건을 서명한다. 로그나 영구 자료 경로로 저장하지 않는다. 실제 CORS, 서명 수락, 업로드 결과 검증 및 재생 경로 연결 전까지 운영에서 사용하지 않는다.
- `python3 lab-remote-check.py /비공개경로/clean.jsonc`는 민덱스 합성 D1에만 연결한다. 격리된 15분 미리보기에서 매번 생성한 합성 PIN과 기기만 사용한다. 운영 계정 인증 기능으로 사용하지 않는다. 관리자와 게스트 권한은 Worker에서 D1 revision 조건으로 갱신하며 실제 앱 RPC로 공개 목록 필드, PIN 실패 잠금, 동시 관리자 두 명, 게스트 한 명, 다른 기기의 연결 해제 거부, 준비 확인, 로그아웃을 검사한다. 각 엔진 종료 후 해당 실행 행만 제거한다. 운영용 PIN 저장소와 암호화 송출 제어의 전체 클라우드 통합은 이 검사 범위 밖이다. 기존 로컬 PostgreSQL 권한 검사와 두 엔진의 암호화 송출 제어 회귀 검사를 병행한다.

### Mac direct upload with optional video preparation

Run `python3 direct-video.py /path/to/lab.mp4 --compress` only in the isolated
Mindex lab with the pinned synthetic fixture. Omit the flag for the original.
The Chromium controller supplies the storage path. A test binding calls the
desktop converter and Wrangler. This does not exercise packaged Electron IPC
or browser S3 credentials. Timing includes local conversion, staging and PUT.
Full SHA-256 readback and per-object cleanup follow outside the timer.

Same 34 s, 720p30 silent file, sequential cohorts of five attempts. Original
38,618,184 bytes, four successes (one failure at 71.40 s), median 88.425 s,
nearest-rank P95 109.81 s. Prepared 9,823,153 bytes, five successes,
median 18.47 s, P95 96.34 s. Preparation median 3.016 s, maximum 4.676 s.
These P95s are success-only maxima. Transfer variance remains high.
Full-reference VMAF for CRF 21/24/27 was 96.80/95.17/92.70. CRF 24 SSIM
was 0.992315. A separate AAC fixture retained identical audio stream bytes.

### D1 batch read budget · 2026-12-24

For revision and chapter batches, drive primary-key lookups from the requested
JSON array with CROSS JOIN. Sort at most 64 returned records by the input
position in the adapter, keeping duplicates and removing the internal position.
A missing requested revision rejects the batch. The scripture bridge selects
verses in search-result order. Catalog reads with IDs use a separate indexed
query. An empty filter returns no records and a missing filter lists the source.

Run `node test.mjs` against local Miniflare. On synthetic data the 44-item
revision lookup fell from 85,815 to 88 rows read, three chapter references
from 596 to 6 and the filtered catalog from 1,908 to 6. The test checks
D1 meta.rows_read and keeps the query budget independent of production access.
A separate read-only SQLite comparison over 1,906 local replica songs matched
50 alternating batches of 44 including revision, digest and compressed bytes.
Median / nearest-rank P95 changed from 18.01 / 18.61 ms to 0.31 / 0.39 ms.
These are local query and ordering times only. Remote usage remains unverified.

### Private D1 read stage · 2026-12-24 KST

`read-stage.jsonc` isolates the three read methods from the existing write-capable
stage. No routes, workers.dev or preview URLs. Version
`ac6223cf-7d7f-4223-ac90-ca73020ee3b5` on mindex-read-stage was verified at 100%
with APP and BIBLE only. No application traffic has been switched.

A temporary Wrangler remote preview recorded D1 meta.rows_read, rows_written,
timings.sql_duration_ms and elapsed Worker time around each adapter call.
It compared d6c6a731 and 1d5beda70 with identical inputs, alternating order.
Each response also matched a separate service-binding call to the deployed
read stage. Timings exclude input selection, that extra verification call and
client rendering. P95 uses nearest rank. No remote benchmark runs in CI.

| 20 pairs of 8 songs | Before | After |
|---|---:|---:|
| Rows per query | 17,163 | 16 |
| SQL median / P95 ms | 11.310 / 16.336 | 0.297 / 1.237 |
| Worker elapsed median / P95 ms | 175 / 185 | 161 / 171 |

Single pairs (no percentile): 44 songs 85,815 → 88 reads, 36.139 → 0.656 ms SQL,
357 → 622 ms elapsed. Three chapters 5,365 → 6 reads. Two reference IDs 10 → 6.
The 23 paired calls measured 434,450 → 420 rows and zero writes. Selection added
1,889 rows. Including the estimated 420 rows for service verification gives
437,179 total reads. Avoid routine repetition of the old scans.

### 44-song latency · 2026-12-24 KST

Private read-stage version e9bae29f-cd83-44fe-93a0-68f6aa4138a5. A praise
read of 44–64 explicit immutable revisions now uses two concurrent point-lookup
batches. The call validates all keys first, preserves order and duplicates, and
fails if either half is incomplete. Smaller reads and other kinds stay single.

A remote preview in SEA read D1 in ICN. A pilot reproduced 701 ms waiting on
D1 with 0.581 ms of SQL. The earlier 622 ms sample lacked a detailed trace.
The final paired run alternated order against the already indexed 35c6eb9c
baseline. Times cover Worker adapter I/O, excluding input selection, the
browser and UI. P95 is nearest rank. Worker clock resolution across CPU-only
work does not isolate decompression. Local Node excluding SQL took ~1 ms.

| 44 songs | Median ms | P95 ms | Max ms |
|---|---:|---:|---:|
| Same set, 40 pairs | 223 → 185.5 | 331 → 200 | 333 → 284 |
| Varying sets, 20 pairs | 236 → 188 | 323 → 205 | 324 → 302 |
| All 60 | 224.5 → 186.5 | 327 → 205 | 333 → 302 |

All results matched. 56/60 improved, each side read 88 rows and wrote zero.
Summed median SQL time rose from 0.754 to 0.912 ms. Post-deploy service checks
matched all six cases including duplicate and boundary inputs. The first
43-song unsplit check took 591 ms including service binding. No client cutover.

### Praise read threshold · 2026-12-24 KST

The private mindex-read-stage version ca62477e-3a67-4102-9324-ff915c6a46da
supersedes the 44-song split. Read 1–23 items in one query, 24–64 in two
concurrent queries (larger half first). Other record kinds retain one query.
Each explicit revision still costs two D1 row reads including the JSON index.
The controller continues to make one RPC. There is no extra size or count probe.

Threshold selection used 12 remote pairs per size, alternating execution
order and varying the payload. At 8, 16, 24, 32, 40 and 43 songs the median
time saved was 1, 7, 31, 39, 39.5 and 53 ms respectively. 24 was the first
tested size to save over 20 ms and improved all 12 pairs. This is a workload
heuristic, not an exact crossover for every song or network.

Service binding latency before and after deployment (40 each, same 24 fixed
and 16 varying 43-song inputs) was 256 → 237.5 ms median, 420 → 275 ms P95,
694 → 365 ms max, 1 → 0 over 500 ms. The 694 ms event was call four. The
historical 591 ms event lacked an individual trace. The remote preview in
SEA separately ran 80 interleaved single vs split pairs with ICN D1. Median
elapsed was 247.5 → 204 ms, nearest-rank P95 357 → 226 ms. Median summed SQL
time increased 0.657 → 1.261 ms. D1 response waits dominated elapsed time.
Every pair matched and metered 86 reads per side, zero writes. Estimated whole
test budget including fixture selection and service calls: 92,732 reads.
No production route or other account changed.

### Placement experiment · 2026-12-24 KST · reverted

Cloudflare [placement](https://developers.cloudflare.com/workers/configuration/placement/)
uses the default fetch handler. We compared the same private HTTP service
binding with gzip level 1 from SEA, first without a hint (cf783721) then
with aws:ap-northeast-2 (e363cb04). Each phase alternated 40 HTTP calls
with 40 existing RPC calls for the same 43 explicit revisions. All results
matched. Placement was remote-ICN on 38/40 responses, absent on two.
D1 reported ICN throughout. Nearest-rank P95, milliseconds:

| Measurement | Default median / P95 | Seoul hint median / P95 |
|---|---:|---:|
| D1 adapter wait | 190.5 / 200 | 9 / 13 |
| HTTP service response headers | 205 / 214 | 301 / 328 |
| HTTP complete response | 205 / 214 | 463 / 490 |
| RPC control | 203 / 285 | 201.5 / 293 |

The remote service hop outweighed the shorter database wait. This measures
the preview caller, not a Korean device. Estimated 30,000 reads including
fixture selection and RPC (86 rows per lookup), no writes. Restored
ca62477e-3a67-4102-9324-ff915c6a46da at 100%, with no HTTP test endpoint.

### Korean client test · 2026-12-24 KST

The local Mindex web app used state.client and MindexSingleSong.createRpcRepository
in isolated Chromium and WebKit. Only the get_single_praise_records_v1 POST was
routed to a transient, authenticated, KR-only HTTPS Worker pinned to one set
of 43 IDs. Temporary Workers were removed and absence verified. No production
cutover or installed app modification. The final test entered SEA from KR
and queried ICN. A separate Cloudflare trace entered ICN.

Unlike explicit revision reads, latest-ID reads used 43 individual D1 calls.
One batch regressed Chromium median to 514 ms from 422 ms. Use at most four
concurrent batches of 12 indexed latest-revision statements per wave, preserving
sorted distinct IDs and skipping absent records. Browser requests stay at one.
Measured 43 reads, zero writes each. All recorded successful samples including
pilots totalled 5,762 row reads. Failed requests are not included in that count.

Final run: alternate order, 20 pairs per engine after one warm-up pair each.
Elapsed time includes RPC through validation and copying, excluding rendering.
Nearest-rank P95. Chromium median/P95 423.1/636.1 → 349.1/385.6 ms, WebKit
439.5/532 → 363.5/444 ms. Combined 427.4/636.1 → 359.6/433 ms. All 80 timed
responses matched within each browser. Chromium warm-up returned HTTP 404
and 500, WebKit warm-up took 1245 and 452 ms. Earlier pilot requests also
failed intermittently. These data do not establish cold-start reliability.

### First lookup after a staging deployment · 2026-12-24 KST

Only for new authenticated Mindex test routes. Call
`stage_ready.wait_ready(url, origin)` once after deployment, outside application
startup, before starting browser sessions. The dedicated KR test handler
must return HTTP 204, the exact loopback Access-Control-Allow-Origin and
`X-Test-Path: ready` on OPTIONS to the lookup path without a D1 call.
Keep real reads separately authenticated, country and fixture scoped, with
short expiry. Do not connect a public endpoint to the general bridge.

Cloudflare returned 404/1042 and 500/1104 during OPTIONS probes before
the handler marker appeared. The early run with three successes at 6.27 s
still lost two of 80 initial reads. Allow the documented propagation window
of two minutes once per new test address, then require three successive
marked responses. Stop on unexpected origin, status or timeout. Never mask
an ordinary missing resource as a successful read.
See [Worker errors](https://developers.cloudflare.com/workers/observability/errors/).

`praise-transport.mjs` is an opt-in test adapter. Use connectPraise only
with the selected HTTPS origin and readPraise only for the buffered latest-ID
lookup with redirect rejection. A network TypeError or HTTP 500/502/503/504
permits one retry after 180 ms. Explicit 404s, authentication failures, rate
limits, Retry-After, aborted requests and writes are not retried. Browsers
can hide HTTP status on CORS failures. No installed or public app uses this
adapter automatically. Run `python3 -B test_stage_ready.py` and `node test.mjs`
for offline coverage.

KR trace checks over IPv4 gave ICN for www.cloudflare.com and
workers.dev but SEA for the actual temporary subdomains, with WARP off.
The IPv6 attempt used an IPv4-mapped address. Native IPv6 was unavailable.
Do not infer the route for an app from the parent domain. See
[Cloudflare geographic routing](https://developers.cloudflare.com/support/troubleshooting/general-troubleshooting/geographic-traffic-routing/).
An experimental cold local HTTPS relay increased P95 from 1206 to 1416 ms
and was discarded. An HTML Link variation also failed to improve P95.

After the staging readiness check passed at 122 s, fresh Mindex web
contexts alternated baseline and DOM preconnect, 20 per arm per engine.
For the same 43 songs, first repository read median / nearest-rank P95
in ms went from 668.7 / 791.9 to 693.7 / 809.6 in Chromium and from
834.5 / 898.0 to 565.0 / 637.0 in WebKit. Only the Chromium baseline
had a read over one second (1/20). All 80 reads matched on the first
attempt via SEA. Readiness precedes both arms and is excluded from
latency. Worker median stayed within 176–186 ms. Keep preconnect opt-in
for WebKit trials. There is no consistent Chromium gain. The temporary
routes were removed. Installed app behavior remains unverified.

### Disposable KR Pages check

The previous 43-song comparison alternated 20 fresh contexts per engine
and address, without retries or preconnect. All 40 workers.dev reads
entered SEA and all 40 pages.dev reads entered ICN. D1 served both in ICN.
Median / P95 was 787 / 920 ms versus 151.8 / 244 ms. This is one network
sample. Check each network again before considering a cutover.

From tools/mindex-edge run python3 -B test_stage_ready.py, node test.mjs
and node test-pages-stage.mjs. The browser smoke uses synthetic records
and a loopback transport. It does not verify external CORS or latency.

For a separately authorized temporary trial, use a dedicated Mindex
Pages profile in the cf-mindex configuration and the existing replica
read login. Run python3 -B pages_bench.py --live --profile mindex-kr-pages
with Playwright, NODE_PATH for Miniflare and WRANGLER_JS configured.
This creates an isolated pages.dev project and removes it in finally.
Wrangler 4.173.1 requires --force for original Pages rather than Workers
delegation. Only the new random project is targeted. If interrupted,
verify its removal by the printed name. The lookup expires in ten minutes.
Only the ordered 43-ID request from the local preview, with its one-run
bearer and KR ingress, can use the route. The offset is reproducible on
an unchanged replica. No payloads or raw credentials are persisted.
By default 40 browser reads are scheduled (1,720 expected D1 rows plus
fixture selection). The endpoint does not enforce a global request quota.

Use --compare-preconnect --count 50 only for a budgeted test.
This alternates ABBA in isolated browser contexts, 50 per arm per engine,
200 total (8,600 expected rows plus fixture selection). Preconnect is
HTTPS-only. No app default changes. Compare navigation-to-result as well
as first read. Timing-Allow-Origin is restricted to the loopback preview.
Connection duration is part of the pre-request interval, and may be zero
for reuse or hidden preflight work. Handler time overlaps first-byte wait.
When Resource Timing omits responseStart, only report the broader intervals.
Headers-to-result includes parsing. Never infer historical phases from totals.

For temporary Pages authentication use the Mindex wrapper with a separate
named profile and the default localhost callback on port 8976. Check that
port is available first. In Wrangler 4.173.1 changing the listening port
alone leaves the registered redirect unchanged. Confirm CLI login and the
named profile before deploying. After verifying project cleanup, log out
only the temporary profile. Preserve the default Mindex login.

2026-12-24 ICN test, same ordered 43 IDs, 50 cold contexts per arm
per engine in ABBA order. All 200 result digests matched. ICN handled
every request and D1 read. Each used four batches and 43 rows.
First read median / nearest-rank P95 in ms, baseline to preconnect

- Chromium 125.4 / 469 to 113.3 / 417.7
- WebKit 123 / 236 to 104.5 / 195
- Pooled 124 / 408 to 105 / 252.1, maxima 857 and 675, no reads over 1 s.
- Navigation through result P95 514.7 to 401. Request preparation
  including preflight P95 283.4 to 186. Response body transfer P95
  40.9 to 61.3. Handler P95 17 in both arms.

The 857 ms sample spent about 785 ms connecting including TLS, 49 ms
waiting for first byte and 15 ms receiving data. WebKit did not expose
a separate connection duration. Do not treat zeros as measured setup
or attribute earlier uninstrumented outliers to a specific phase.
Use preconnect only on the opt-in staging path. No production change.

### ICN response transfer experiment

Use --compare-body --count 50 for an explicitly approved 200-read trial
with preconnect enabled on both HTTPS arms. The staging handler only
precompresses when the client requests the packed JSON profile and
advertises gzip. Verify the variant marker and byte-equivalent decoded
records. Keep the ordinary response as default.

In the earlier 200 samples, reads above 50 ms of body time went from
4 to 6 per 100. The sixth slowest determined P95. There was no increase in
decoded size. On this follow-up, ICN handled all 200 identical reads,
8,600 D1 rows plus ID selection, no writes. Each arm had 50 reads per engine.
Chromium median encoded bytes fell from 26,682 to 25,998. WebKit did not
expose wire bytes. Body transfer is responseEnd minus responseStart, not
a measurement of packet loss or physical link speed.

| Metric in ms | Edge compression | Buffered gzip |
| --- | ---: | ---: |
| Body P95 | 87.1 | 27.0 |
| First read median | 124.1 | 115.9 |
| First read P95 | 287 | 303 |
| Chromium first read P95 | 423.3 | 280.1 |
| WebKit first read P95 | 287 | 327 |
| Reads over one second (count) | 1 | 2 |

The two slow packed reads were both WebKit. Mixed network paths and a
small tail sample limit attribution. Retain buffered gzip as an opt-in
experiment only. No production endpoints, credentials or client defaults changed.

### WebKit-only request trial

Use --compare-webkit --count 50 with explicit staging authorization.
Keep preconnect enabled for both arms. Chromium is a 100-read compressed
control. WebKit alternates 50 packed JSON reads and 50 edge-compressed
reads using a CORS simple POST. This evaluates the combined change, not
the individual effects. The direct request is test-only. A random short-lived
nonce and the exact ordered fixture form a single capability whose digest
is checked before any D1 query. Reject cookies and keep the existing origin,
country, expiry and fixture checks. Never use real account credentials
in a request body. No production authentication or write paths participate.

Previous packed WebKit slow samples had 668/247/280 and 41/95/897 ms
before request / first byte / body transfer. The 327 ms P95 sample had
137/180/1 ms. Browser timing cannot identify packet loss. The local
loopback test covers both arms but does not measure real network latency.

Live trial on AS3559, ICN ingress and D1 for all 200 fresh contexts.
The 43-song queries read 8,600 rows and wrote zero. Fixture selection
read another 203 rows. Times in ms, nearest-rank P95.

| First read | n | Median | P95 | Max | Over 1 s |
| --- | ---: | ---: | ---: | ---: | ---: |
| WebKit packed | 50 | 163.5 | 489 | 596 | 0 |
| WebKit simple POST | 50 | 105.5 | 290 | 349 | 0 |
| Chromium packed control | 100 | 211.4 | 492.7 | 784.1 | 0 |

WebKit pre-send P95 fell from 277 to 5 ms. First-byte wait P95 rose
from 229 to 269 ms and body transfer from 11 to 13 ms. Handler P95
was 19 ms in both arms. Neither arm reproduced the earlier long transfers.
The network differed from prior runs. Compare only within this trial.
The temporary project and named login profile were removed.

### Authenticated first-read comparison

Use pages_bench.py --live --profile mindex-kr-pages --compare-auth --count 50
only on the temporary Mindex project. Test stock SDK anonymous headers
(apikey plus matching Bearer), using a fresh random test value with only
its digest on the server. Do not supply live keys. Both arms keep gzip,
preconnect and the exact same 43-ID request. The browser loads the local
preview with loopback origin for the control and a Playwright-served shell
at the temporary Pages origin for the candidate. Only the measured RPC
travels to Pages. The timing starts at repository.read and ends with parsed
rows. Browser startup and loading app assets are outside this metric.

This models same-origin web hosting. GitHub Pages and a separate API,
as well as an installed local shell, cannot assume this origin alignment.
This is not session validation for signed-in users. Before cutover verify
session expiry, refresh, permissions and revocation, R2 uploads and playback,
post-write indexing, incremental reconciliation and rollback retaining new
writes. Run node test-pages-stage.mjs for synthetic rejection and browser
coverage. Run python3 -B -m unittest test_stage_ready for propagation checks.

2026-12-24 test, ICN ingress and D1 for all 200 samples, 50 per cell,
ABBA order, equal result fingerprints, 8,600 rows read plus selection,
zero writes. Times in ms. Temporary Pages project and named login removed.

| SDK read | Median | P95 | Max | Over 1 s | Navigation to result P95 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Chromium cross-origin | 198.9 | 250.8 | 512.6 | 0 | 370.3 |
| Chromium same-origin | 203.7 | 241.7 | 318.8 | 0 | 409.2 |
| WebKit cross-origin | 157.5 | 190 | 404 | 0 | 390 |
| WebKit same-origin | 109 | 131 | 253 | 0 | 447 |

WebKit pre-send P95 was 87 vs 20 ms. Chromium was 118.8 vs 119.3.
Navigation includes extra Playwright forwarding of local resources on
the same-origin arm. Do not infer faster app startup from RPC timing.

### Isolated identity and media preview

Use only with the Mindex lab account. Explicit remote test, outside setup
and CI. From this directory run lab-remote-check.py with the private clean
preview config, then python3 -Bu lab-identity-check.py <clean-config>
<external-api-edge-directory> <synthetic-lab.mp4>. The second command
accepts the external API checkout at df977447c and a silent 32-second
H.264 fixture under 10 MiB. Use the dedicated cf-mindex wrapper. The
preview binds mindex-parity-clean-141, mindex-contract-lab-141 for
ACCESS and the mindex-contract-lab-141 R2 test bucket. No replica binding.
Use the default loopback ports 18691 and 18692 only when free.

The browser calls the app sign-in action and SDK verifyOtp. A test runner
supplies one-use values for two .invalid mailboxes. This does not send
email, follow a real magic link, import accounts or verify a live OAuth
provider. The issuer and user directory here are synthetic. Never promote
this Worker or its grant route to production. The account role and service
and element IDs are server-side fixtures. Anonymous playback by known URL
matches the current public-media read model inside the private gateway.
Only the fixture admin can write or delete in the assigned path.
The viewer access lifetime is five seconds for expiry testing. Admin access
lifetime is five minutes. Refresh validity is separate. Logout invalidates
the session and external grants together. The external entry point, grants,
allowlist and catalog read methods run in the same preview with namespaced
D1 tables and synthetic fixtures. Public DNS, independent service bindings,
real tenant membership, consent and email delivery remain separate checks.

2026-12-25 KST remote preview passed Remote PIN, lockout, two admins,
guest exclusion and disconnect ownership in Chromium and WebKit. WebKit
viewer login, denied grant and deletion, and expiry passed. Chromium
admin OTP replay rejection, session refresh, old token rejection, logout
and external grant revocation passed. Six external paths and per-version
policy passed. A 946,274-byte silent test MP4 matched SHA-256, served
206/416 ranges, played and advanced after seeking to 28 s in both engines.
Removal returned 404 on readback. Both lab databases reported zero
run-scoped schema objects after cleanup. Local external OpenAPI checks
passed for 16 operations and 66 responses.

### Offline cutover and reverse replay drill

Run node test-cutover.mjs from tools/mindex-edge with the same disposable
PostgreSQL 17.6 harness as tests/test_worship_atomic_restore.mjs
(PGLITE_ROOT, WORSHIP_TEST_ENGINE=postgres, WORSHIP_TEST_PG_VERSION=17.6)
and Miniflare on NODE_PATH. Require a PASS line. A skipped PostgreSQL
test is not evidence. No remote connection string or live data is used.

The synthetic service starts in the PostgreSQL test schema at revision 1.
Seed the D1 emulator and save two edits with the Worker adapter. The isolated test installs
worship-replay.sql and enables worshipReplay on the local API only. The
original worship RPC request is compressed and inserted in the same D1
batch as the committed revision. Missing journal storage aborts the batch
while retaining the prepared draft. Retry with the same request ID and
verify that stale or duplicate edits cannot create extra replay records.
Missing requests and corrupt payloads stop reverse replay.
Recover only committed requests in order and submit through the PostgreSQL
fixture's save_worship_service_v1 with the same UUID and expected revision.
Check content before commit, duplicate delivery, rejected stale writes,
draft retention on D1, and media, song and slide references.

This is a limited rehearsal. Production has no automatic reverse journal
from this test. Keep writes on the source until all domains and uploads
have durable replay coverage, source and target deltas are reconciled,
and conflicting writes have a resolution plan. Preserve the source revision
separately for imports where zero becomes D1 revision one.

### Isolated domain replay and source access checks

Use the same PostgreSQL 17.6 environment as test-cutover.mjs and run
node test-domain-replay.mjs /private/path/to/lab.mp4 with the 946274-byte
silent lab fixture. The test uses local Miniflare and a temporary directory.
It exercises two updates of an existing praise record and bulletin via the
REST bridge. It reconstructs single-song requests from immutable revisions,
uses the checked-in candidate song SQL and the bulletin trigger, and tests
duplicate replay, a conflicting source edit and interrupted transactions.
It compares bulletin content, layout and revision, excluding generated timestamps.
The media target is a local file and a PostgreSQL storage policy fixture.
This is not a live Supabase Storage upload. It covers a newly added object,
not remote deletions, multipart recovery, song creation or identity merges.

replica-private-audit.sql is a SELECT-only inventory for an authorized
source SQL session. Compare its scope aggregates with imported_state in D1.
Table grants and RLS flags do not establish effective user permissions.
The immutable history archive can predate imported_state. Neither equal
counts nor matching revision sums prove payload equality. Do not cut over
until a fresh authorized source comparison and the applicable access checks pass.
The default app uses no email session. Verify cold startup without Auth requests,
device-bound draft isolation and the separate Remote PIN and guest permissions.
The external API still requires its own scoped bearer credentials. Optional
email sign-in testing must not create an account as part of default startup.

### State access parity

The private REST bridge limits shared writes to the four shared UI preferences
and the youth bulletin template key accepted by the source RPC. For journal
keys only, validate the project URL prefix using the same narrow exception
as 2026-10-21-state-department-bulletin-keys.sql. Keep the exact stored key.
Reads still require the device capability and the matching device or session
scope for private records. Run node test.mjs for scope isolation, rejected
private keys and accepted project keys. These checks do not authorize
publishing the private binding or importing existing Remote sessions.

### 공용 찬양 배경 복제본 검사

로컬 D1 모드에서만 등록된 공용 배경 3개의 재생 경로를 같은 origin의 R2 복제본 경로로 해석한다. 편집 선택지와 저장한 원본 URL은 유지한다. 운영 설정이나 임의의 외부 영상 주소는 바꾸지 않는다. replica-preview는 D1 목록에서 크기를 확인한 공용 MP4에 단일 바이트 범위 요청을 지원한다. replica-browser.py는 Chromium과 WebKit에서 세 파일의 MP4 헤더와 범위 오류(206·416)를 검사한다. 이 검사는 전체 영상 디코딩이나 실제 운영 전환을 대신하지 않는다.

When worshipReplay is enabled, a commit requires protocolVersion 1, a JSON
object document and, for an update, the exact decimal string revision.
Reject malformed intents after durable draft preparation and before moving
the head. test-cutover.mjs covers missing, null and array documents and a
numeric revision. The recovery draft remains available for correction.

### 전환 이후 변경분 자동 원복 리허설

격리된 복제본에서만 사용한다. 운영 연결 변경, 자동 장애 감지, DNS 변경은 포함하지 않는다.
원복 시작은 운영자가 결정한다. 이후 변경분 탐색, 요청 순서 재생, 결과 대조는 자동이다.
도구는 계정이나 접속 정보를 찾지 않는다. 아래 인자는 호출 환경에서 이미 승인된 연결이다.

1. 원본과 일치하는 별도 D1과 R2에서 쓰기를 멈춘 상태로 rollback.mjs의
   `await beginRollbackWindow(APP)`을 한 번 호출한다. 이때 heads가 시작점이다.
   기존 파일은 media_objects에 등록되어 있어야 한다. 한 복제본에 여러 시작점을 만들 수 없다.
2. 테스트 Worker에만 ROLLBACK_CAPTURE 문자열 1과 VIDEO 버킷을 연결한다.
   예배 요청 원문과 변경 순서는 D1 저장 트랜잭션에 묶인다. 예배 의도 누락,
   삭제, 마감 후 쓰기는 거부한다. 유효한 미저장 초안은 복원 대상에서 제외한다.
   기록 기간에는 해당 리비전을 아카이브로 옮기지 않는다.
3. 업로드 권한, 크기, 형식 검증 후 비공개 서비스 바인딩의
   `uploadForRollback(path, bytes, mime)`으로 새 키를 저장한다. 같은 내용 재시도는
   허용한다. 기존 파일 교체는 새 경로를 사용한다. 직접 업로드, 멀티파트,
   물리 삭제는 이 경로에 연결되지 않았다. 다른 업로드 경로는 열지 않는다.
4. 원복 시 양쪽 쓰기를 중단하고 진행 중인 업로드를 마친 뒤 전용 PostgreSQL
   연결 한 개와 승인된 원본 Storage 버킷으로 다음 호출을 수행한다.

```js
import {rollback, storageTarget} from './rollback.mjs';
const result = await rollback({APP, VIDEO, pg, target: storageTarget(bucket)});
```

D1 변경 목록을 닫고 모든 리비전과 예배 요청 지문, 순서, 최신 리비전,
미디어 경로·크기를 확인한다. 새 파일은 SHA-256 확인 후 덮어쓰기 없이 복사하고
다시 읽는다. 파일이 이미 존재하면 내용과 MIME이 같은 경우에만 재사용한다.
DB는 예배·찬양·주보·부서 양식·월 일정을 한 트랜잭션에서 처리한다.
생성 시각과 갱신 시각은 비교에서 제외한다. 원본 예배 리비전 0을 D1의 1로
옮긴 경우 최초 저장된 save_revision을 사용해 번호 차이를 보정한다.
공용 양식 이외의 다른 종류의 문서는 대상에 포함하지 않는다.

실패 시 서비스 연결을 바꾸지 않는다. 누락·충돌을 해결한 뒤 같은 인자로 재실행한다.
DB 중단 시 먼저 복사된 파일은 남으며 재실행 시 재사용된다. 성공 응답의 events와 files는
대상 수, applied와 copied는 이번 호출에서 새로 반영한 수다.
완료 후 재실행에서 applied와 copied가 모두 0이어야 한다.

검사는 test-cutover.mjs와 같은 로컬 PostgreSQL 17.6 환경에서 이 디렉터리의
`node test-rollback.mjs`와 `node test-rollback.mjs --legacy`로 실행한다.
원본 Storage는 SDK 인터페이스를 모사한 별도 Miniflare 버킷이다.
운영 Storage 및 운영 RPC의 실제 쓰기 권한, 대형 멀티파트, 삭제·병합,
새 예배 생성과 기존 예배의 구조 변경은 이 검사만으로 보장하지 않는다.

### Optional bulletin dependency clock

For isolated D1 after import, pause writers and run
`await installBulletinClock(APP)` from `bulletin-clock.mjs` once. Enable
`BULLETIN_CLOCK=1` on the private binding only after verifying the three
triggers and singleton. Leave unset to use the existing ordered scan.
No user data or stored revision is rewritten. Never reset a clock under
an existing epoch. Rebuild with a fresh epoch after replacing the heads table.

Each tracked head insert, revision change or removal advances one row in the
same transaction. The row remembers the tick just before the current run of
edits to one bulletin. Its editor sees that earlier tick while other editors
see the current tick. The dependency token remains an opaque SHA-256.
A missing clock fails the read. Disable the flag before removing triggers.
The old path may cause one extra refresh on switching. Run `node test.mjs`
with local Miniflare to compare reads and writes and exercise retries.

### Private read-stage bulletin clock · 2026-12-27 KST

The Mindex staging APP replica has the singleton and three triggers.
Private mindex-read-stage version 1af9a57f-6ab5-443c-8fb1-9cf632a3adcb
enables BULLETIN_CLOCK and exposes bulletinEditor only over the service
binding. The previous version was ca62477e-3a67-4102-9324-ff915c6a46da.
No public route, production traffic switch or write-stage deployment.
The deployed editor row matched the scan result. Both service-binding modes
returned the same token as the instrumented clock path.

Wrangler remote preview ran the adapter against ICN D1. Order alternated,
with four warmup pairs and 40 measured pairs per operation. Elapsed times
cover the Worker adapter including D1 waits. SQL times sum D1 statement
timings within each operation. P95 uses rank 38. The dependency-only poll
used a synthetic ID against all staging heads, including 1,906 songs.
Saves used bulletinPatch on two identical isolated schema copies in the
parity lab. All 46 revision payloads per copy matched, including seeds and
warmups. No recovery rows remained. Temporary tables were removed.

| Operation | Rows read/written | Median/P95 ms | SQL median/P95 ms |
|---|---:|---:|---:|
| Poll, scan | 2285/0 | 201/292 | 1.923/2.473 |
| Poll, clock | 1/0 | 145/148 | 0.083/0.112 |
| Save, scan | 12/7 | 363.5/367 | 0.641/0.854 |
| Save, clock | 14/8 | 365/368 | 0.768/1.044 |

The write overhead applies on tracked head changes even if readers revert.
To retire the clock, disable all clock readers before removing the triggers.

### Private worship and praise polling · 2026-12-27 KST

Mindex read-stage 4623735c-02c1-4128-84de-d0ef01123bb4 adds read-only methods
for worshipHead, revision, pollRevisions and praiseStatus. Prior read stage
1af9a57f-6ab5-443c-8fb1-9cf632a3adcb. The compatibility bridge was exercised
in a temporary remote preview. No application routes or write services changed.

The isolate stores at most 64 metadata entries. Each reuse checks the existing
bulletin clock epoch and tick against D1. A miss fetches the stamp and result
in one D1 batch. Any tracked change invalidates cached entries, including edits
to unrelated bulletins. Never share an epoch across independently writable
replicas or restore it with an earlier tick while cached values may survive.
The status manifest is still the hash of the ordered id/revision list. On cold
start this needs a full scan plus one clock row. Live IDs use primary key
lookups, five per compound query. Only changed songs need a body. Service
revision polling preserves imported zero on the first snapshot and reports
the committed revision after later edits. See test.mjs for local regression
checks including missing, removed, edited and reinserted rows.

The comparison used Worker adapter elapsed time including D1 waits, excluding
fixture selection, the outer preview connection, and rendering. Before and
after order alternated. Rank 19 of 20 completed pairs is P95 after four
warmups. The status, conditional worship RPC and save measurements precede
the final lookup refinement, which did not change their implementation.
Saves used identical isolated synthetic schemas with the previous bulletin
clock installed on both. Both copies matched across 52 revision payloads,
including seeds and retry checks. Temporary tables removed.

| ICN operation | Reads before → after | Writes each | Median ms | P95 ms |
|---|---:|---:|---:|---:|
| Editor id,save_revision | 676 → 1 | 0 | 1521 → 149.5 | 2369 → 165 |
| Worship if changed | 1 → 1 | 0 | 171 → 161 | 177 → 164 |
| Praise status | 1907 → 1 | 0 | 203 → 162 | 206 → 166 |
| Live 8 songs | 9 → 1 | 0 | 1325 → 147 | 1472 → 151 |
| Live 43 songs | 44 → 1 | 0 | 6533.5 → 146.5 | 6631 → 152 |
| Worship save | 11 → 11 | 8 | 398 → 396 | 404 → 400 |
| Praise save | 11 → 11 | 8 | 395 → 396 | 404 → 400 |

One editor comparison request returned HTTP 503 without per-side timings.
A fresh preview warmed up before resuming at pair 16. First misses cost
3 rows for editor, 1908 for status and 10/45 for live 8/43. These are
repeated unchanged checks, not cold launch or production app timings.

### Cold praise catalog · private staging · 2026-12-27 KST

Read-stage f8e6e236-6762-4383-a51c-2f64ef264c2e enables PRAISE_POLL.
Run installPraisePoll once on a fresh staging replica after importing heads.
It creates one metadata map and three transactional triggers, with a random
tag per change. Every hit checks D1. Unsupported IDs or an oversized map
disable the compact path until rebuilt. Disable PRAISE_POLL on all readers
before retiring the triggers. The previous stage is 4623735c-02c1-4128-84de-d0ef01123bb4.
Installation cost 1,909 reads, 6 writes and 53,248 bytes.

15 alternating, completed pairs on remote D1, empty client state and
status cache reset at start. The sequence measures outer preview wall time
for status, index, ten brief pages in five lanes and final status. It
includes fixture lookup and returns hashes instead of delivering full bodies
to the UI. All 13 hashes matched per pair. Counts exclude fixture lookups.
Individual operations use Worker elapsed time. P95 is the maximum at n=15.
Editor and synthetic saves used 20 pairs each.

| Operation | Median reads | Writes | Median ms | P95 ms |
|---|---:|---:|---:|---:|
| Cold status | 1908 → 1 | 0 | 175 → 180 | 202 → 202 |
| Cold sequence | 26698 → 3825 | 0 | 3865 → 3825 | 8409 → 4871 |
| Praise save | 11 → 12 | 8 → 9 | 385 → 390.5 | 401 → 404 |
| Editor revision | 676 → 1 | 0 | 1837.5 → 160.5 | 3339 → 163 |

Excluded incomplete runs include preview interruption and HTTP 503
on legacy brief pages (Worker resource limit 1102). A timed-out save
was verified absent on both sides before resuming. All 1926 synthetic
revision payloads matched. The previous editor 503 did not recur and
its original cause remains unknown. The local lab proxy retries only
specific transient reads. For large brief pages it retries in ordered
groups of 50. Injecting 503 for pages 8 and 10 and querying the private
service binding recovered both original hashes. Preserve final manifest
verification. No production route or installed client was changed.

### 전환 직전 문서 대조

비공개 로컬 폴더에서 같은 범위로 추출한 원본 변환 결과와 복제본을
`node replica-delta.mjs source.json replica.json`으로 비교한다. 각 파일은
`{kind,id,revision,doc,sha256}` 객체의 배열이다. doc은 gzip JSON의 hex,
sha256은 압축 전 바이트의 체크섬이다. 구형 곡 목록 등 버전이 없는 자료는
양쪽 모두 같은 고정 버전을 사용한다. 비교할 때 JSON 키 순서는 무시하고
배열 순서는 유지한다. 버전이 같아도 본문이 다르면 drift로 집계한다.
차이가 있으면 종료 코드 1을 반환한다. replicaOnly, ahead, drift는 기존
이력을 덮어쓰지 않고 격리된 새 복제본에서 원인을 확인한다. 이 검사는
추출 범위가 완전한지 보장하지 않으므로 별도 테이블 및 미디어 검사도 수행한다.

원복 기록을 남기는 예배 저장은 원본 RPC와 동일하게 문자열 sourceText가
필요하다. 예배 ID, 날짜 또는 문서 목록 형식이 맞지 않으면 초안만 유지한다.

원복 창을 연 뒤에는 예배·찬양·주보·월별 일정·템플릿 이외의 문서 쓰기를
거부한다. 교회력 등 지원되지 않는 자료는 읽기만 가능하다. 이 제한은
복제본의 heads와 revisions에 적용된다. 별도 비공개 상태 테이블과 외부
저장소 변경은 이 기록에 포함되지 않는다. 전환 전에 각각 대조해야 한다.

### 대용량 미디어 격리 원복 검사

`node test-multipart-recovery.mjs`는 Miniflare에서만 실행한다. 별도 R2
버킷에 합성 바이트를 8개 파트로 올리고 오프라인 작업자용
`promoteMultipart(db,staging,bucket,manifest)`를 검증한다. 호출자는 사전에
접근 권한과 파일 형식을 확인하고 신뢰하는 경로, 길이, MIME, SHA-256을
전달해야 한다. 최종 경로에 직접 multipart 완료를 요청하지 않는다.
스테이징 파일의 해시를 확인하고 ETag가 유지된 경우만 새 경로에 조건부로
복사한다. 완료 응답을 잃으면 같은 명세로 재시도한다. 검증된 최종 파일과
원복 기록이 모두 남은 뒤에만 임시 파일을 정리한다.

원복 창에서는 기존 미디어 목록 행을 삭제하거나 교체할 수 없다.
R2에서 직접 지운 파일은 DB 트리거로 되살릴 수 없으므로 물리 삭제 권한은
이 경로에 연결하지 않는다. 실제 브라우저 업로드와 원격 저장소 권한,
영상 재생은 별도 검증 대상이다.

### D1 단독 저장과 SQL Editor 원복 검증

격리 DB에서만 검증했다. legacy-fence.sql은 처음에는 쓰기를 허용하고 변경된 키와
UUID를 수집한다. 구버전 차단은 control의 frozen이 true로 바뀌는 트랜잭션이
커밋된 뒤 적용된다. drain.mjs는 전송 콜백이 대조를 마쳐야 해당 UUID만 지운다.
변경 중인 행과 실패한 작업은 남는다. 이 모듈 자체는 상시 동기화 서비스가 아니다.
mirrorRevision은 증가하는 버전의 문서만 처리하며 삭제나 같은 버전의 수정은 별도 대조가 필요하다.

rollback.mjs의 editorRollback({APP,VIDEO,target})은 검증한 변경을 PostgreSQL 한
트랜잭션에서 재생하는 SQL을 반환한다. 기본 종료는 ROLLBACK이다. 생성 단계에서도
D1 기록을 마감하고 대상 버킷에 새 파일을 복사할 수 있으므로 별도 복제본에서만 연습한다.
실제 복원용 옵션은 두 번째 인수 {commit:true}이며 원본 차단이 유지된 상태에서만 실행된다.
실패 시 같은 세션에서 ROLLBACK 후 차단과 원본 상태를 재확인한다. 반환 SQL에는
비공개 자료가 포함되므로 공유 쿼리, 로그, Git에 남기지 않는다. 실제 복원 전에
SQL Editor 기록 접근 범위와 쿼리 크기, Storage 대상의 별도 복원 권한을 확인해야 한다.

node test-fence.mjs는 PostgreSQL과 Miniflare에서 진행 중인 저장, 변경 재전송,
구버전 차단, 기기별 초안, 부분 실패와 재실행을 검사한다. node test-rollback.mjs와
--legacy 옵션은 일반 및 초기 버전 0의 SQL 연습과 미디어 무결성을 확인한다.
검증된 기기 식별자는 호출자가 전달해야 한다. 브라우저 헤더를 신뢰하지 않는다.
lab 계정, preview 식별자, 테스트 Storage를 운영에 연결하지 않는다.

### 일반 예배 저장과 기기별 초안

일반 예배 수정은 비로그인 상태에서도 허용한다. 기기 등록 명단은 사용하지 않는다.
device-access.mjs는 기존 기기 토큰을 개인 복구 및 재시도에만 사용한다. 전송하는
토큰은 기존 프로젝트의 저장 영역에서 가져와 같은 출처로만 전송한다. 다른 출처로
리디렉션하지 않는다. 관리자·Remote 권한은 이 경로에서 발급하지 않는다.
개인 상태를 읽을 때 device_entries 인덱스로 해당 기기만 조회한다. 테스트 서버의
mindex-device-rpc 메타 태그로만 활성화되고 공개 앱 설정은 바뀌지 않는다.
연결 초안은 연결 시 입력한 별도 토큰으로 조회하고 저장한다. 연결이 성공할 때까지
새 토큰을 기기에 저장하지 않는다. 개인 복구본과 연결 초안의 저장 영역은 분리한다.

* private-inventory.sql과 python3 private-inventory.py는 원본과 D1의 비공개 기록
  수, 버전 합계, 키와 버전의 전체 해시를 비교한다. 본문 동일성을 보증하지 않는다.
* device-sync.mjs의 syncDevice는 기존 RPC로 선택한 기기의 변경만 가져온다.
  전환 전 격리 조회 환경의 preCutoverSync에만 연결하고 이 환경은 저장을 거부한다.
  RPC 시간 초과 시 전체 페이지의 버전이 같은지 확인한다. 삭제 표시는 유지한다.
  D1 원복 기록을 시작하면 가져오기를 거부한다. 연결되지 않은 기기와 세션 기록은
  최종 차단 후 별도로 대조해야 한다. 개인 토큰을 목록으로 모으거나 기록하지 않는다.
* node test-device-sync.mjs는 로컬 모의 원본을 사용한다. --remote-read는 무작위
  기기로 운영 빈 영역만 조회한다. --remote-lab은 합성 자료를 민덱스 전용 D1 검사
  DB의 독립 테이블에서 검증한 후 정리한다. 두 옵션 모두 운영 DB에 쓰지 않는다.

* node test-fence.mjs --browser 로 격리 PostgreSQL, Miniflare 및 앱의
  Chromium·WebKit 저장 경로를 검사한다. 기기 토큰 없는 일반 저장, 다른 기기의
  초안 접근 거부, 슬라이드 소유 관계 검증, 섹션·항목 추가, 저장 도중 원본 차단,
  중복 전송, 원복 실패와 재실행을 포함한다. 실제 원격 D1 테스트와 구별한다.
* sync-source.mjs의 syncUntilFrozen(pg,APP)은 원본 PG 연결이 있는 동안 반복한다.
  동시에 한 작업자만 사용한다. 비공개 상태·기존 예배·찬양·주보·월별 일정과 양식을
  대상으로 한다. 원본과 같은 버전에서 값이 달라지거나 원본 삭제, 교회력 또는 미디어
  변경이 발견되면 자동 완료하지 않는다. 다른 처리기로 대조한 뒤에만 진행한다.
* 직접 연결이 없으면 비공개 SQL Editor에서 export-dirty.sql 결과의
  mindex_change_v1 열을 applyEditorPage(APP,encoded)에 배열로 전달한다.
  대조가 끝난 뒤 반환한 SQL만 동일 원본에서 실행한다. 동시 수정된 행은 남는다.
  SQL Editor 방식은 운영자 개입이 필요하다. 내보낸 결과는 비공개 데이터다.
* 원본 쓰기 중단과 최종 대조 이전에는 원격 복제본에서 beginRollbackWindow를
  실행하지 않는다. 이 상태에서는 동기화 중인 예배 쓰기도 원복 방어 규칙에 걸린다.
  새 예배 생성과 삭제, 교회력 연동, R2 변경 및 삭제의 전체 복구가 확인되기 전까지
  이 부분 경로를 전역 저장 엔드포인트로 사용할 수 없다.

### 연결된 요청과 미디어 삭제 원복

예배 삭제 시 연결 주보를 포함한 삭제 대상, 교회력 담당자 변경 시 해당 예배의
요청을 같은 D1 batch에 기록한다. 원복은 기존 PostgreSQL RPC를 한 번만 실행한다.
작업 전후 모든 항목을 비교하며 원본의 별도 변경, 이력 손상 또는 관계 불일치 시
전체 트랜잭션을 취소한다. 묶음이 있는 경우 원본 쓰기 차단이 필요하다.
기존에 설치한 원복 창에는 새 테이블이 없으므로 열려 있는 창을 덮어쓰지 않는다.

media-retention.mjs는 권한을 검증한 호출자에게만 제공한다. 물리적인 파일은
보존하고 삭제 표시가 있는 파일은 visibleMedia에서 숨긴다. 새로 추가했다가
삭제한 파일은 원복 시 복사하지 않는다. 원본에 이미 있었던 파일은 대상 저장소에서
별도 보관 사본과 기존 경로 부재가 확인되어야 한다. 기존 storageTarget에는
verifyArchive가 없으므로 이 경우 원복을 중단한다. 실제 Storage 보관과 기존 직접
URL 접근 차단을 이 도구만으로 수행할 수 없다.

민덱스 계약 테스트 계정에서만 아래 검사를 실행한다. 합성 자료에만 접근하고
실행마다 무작위 이름을 사용한다. 종료 시 해당 실행에서 만든 자료만 정리한다.

* node test-fence.mjs --remote-lab --browser 는 원격 D1과 로컬 앱, 격리된
  PostgreSQL을 연결한다. 브라우저는 예배 수정·항목 추가를, RPC 검사는 생성·삭제와
  교회력 동시 변경을 담당한다.
* node test-remote-media.mjs --remote-lab 은 원격 테스트 R2의 서로 다른 경로에서
  업로드·삭제·원복과 중복 처리를 점검한다. 실제 Supabase Storage는 사용하지 않는다.

### 격리 앱의 직접 저장과 원복

로컬 앱에서 mindex-device-rpc를 켜고 device-access에 동일한 격리 D1을 DIRECT로
전달한다. 공개 앱에서는 이 설정을 켜지 않는다. x-mindex-write 헤더는 요청 형식을
구분하며 관리자 권한을 부여하지 않는다. 기존 Supabase 클라이언트의 쓰기는 별도
legacy-fence.sql로 차단한다. 기기 토큰은 개인 초안의 접근 범위를 결정한다.

* 참고자료 링크 생성·일괄 수정·삭제, 과거 예배 인도자, 예배 유형 기본값이 대상이다.
  인도자는 updated_at, 기본값은 config로 충돌을 검사한다. 링크는 새 앱의 이전 값 토큰으로
  항목별 변경과 목록 구성을 검사한다. 구버전 호환 기간은 아래 전환 절차를 따른다. 삭제된 링크의 일괄 갱신은 거부한다.
* 전환 전 export-dirty.sql과 applyEditorPage 또는 syncBatch로 변경분을 반영한다.
  원본 차단과 마지막 수신 확인을 마친 뒤에만 beginRollbackWindow를 시작한다.
  기존 실험 DB에 새 기록 테이블이 없으면 새 격리 복제본에서 시작한다.
* direct.mjs는 원본 위에 변경 기록을 적용한다. 일괄 저장 한 건은 D1 한 행으로
  확정한다. 원복 시 건수·순서·해시와 수정 전후 필드를 확인하며 충돌 시 같은
  PostgreSQL 트랜잭션 안의 모든 복원을 취소한다. SQL Editor에서는 오류 후
  ROLLBACK을 실행한다. 원복 기록은 삭제하지 않는다.
* node test-fence.mjs --browser는 격리 앱 SDK와 PostgreSQL로 세 경로의
  저장·삭제·구버전 차단·원복 충돌을 검사한다. 원격 옵션은 기본 검사에 포함하지 않는다.

### 원복 시 D1 조회

rollback.mjs는 쓰기가 닫힌 원복 시도 한 번에 한해 변경 버전과 직전 버전,
예배 저장 요청을 최대 24개씩 묶어 읽는다. 묶음당 압축 바이트는 750,000 이하로
제한하고 한 시도에서 16 MiB까지 압축 자료를 보관한다. 큰 행과 미리 읽지
못한 버전은 개별 조회한다. 재시도마다 다시 읽으며 건수나 체크섬이 다르면
원복을 중단한다. node test-rollback.mjs에서 부분 응답과 손상도 검사한다.

### D1 전환 후보의 Remote와 변경 알림

* 공개 설정은 기존 서버를 유지한다. 격리 환경에서만 부팅 전에 MINDEX_BACKEND를
  d1으로 지정한다. 웹은 같은 출처의 REST와 WebSocket을 사용한다. 기존 프로젝트
  이름으로 개인 초안의 기기 키를 찾는다. 공용 주보 양식과 Remote·접속 현황에는
  기기 키를 전달하지 않는다. 설치본의 file 출처를 공개 게이트웨이에 허용하지 않는다.
* remote-room.jsonc는 민덱스 전용 비공개 Worker 설정이다. REALTIME 서비스
  바인딩으로만 연결한다. 관리자 4자리 PIN은 관리자가 REMOTE_ADMIN_PIN Secret에
  직접 설정한다. 설정이 없으면 관리자와 Remote 세션 요청은 거부된다.
  임시 테스트 PIN이나 이전 서버의 세션을 복사하지 않는다.
* Remote 제어는 현재 연결에만 전달한다. 로그아웃·만료 시 연결을 닫는다.
  알림에는 편집 본문을 싣지 않는다. 재연결하면 서버에서 다시 확인한다.
* 전환 전 legacy-fence.sql과 remote-fence.sql을 함께 검증한다. 진행 중인
  송출이 감지되면 동결을 취소한다. 세션과 인증 자료는 변경분에 기록하지 않는다.
  원복 시 같은 control 행의 동결을 해제하고 원격 기기는 다시 연결한다.
* node test-remote-room.mjs --browser는 로컬 Worker와 임시 값으로 Remote 화면,
  암호화 명령, 로그아웃과 변경 알림을 확인한다. node test-fence.mjs --browser는
  PostgreSQL에서 기존 앱 차단과 송출 보호, 브라우저 두 종류에서 저장과 복구를
  검사한다. 운영 PIN, 설치본 통신, 운영 데이터 최종 대조와 공개 검증은 별도다.

### 게이트웨이 전환과 원복

gateway.jsonc는 민덱스 계정의 비공개 조회 검사 전용이다. 공개 경로는 없고
CUTOVER=preflight에서 쓰기와 소켓 연결을 거절한다. 이 모드에서는 원복 테이블을
만들기 전이므로 원본 목록을 사용한다. 예배 목록은 본문과 이력을 제외하고
각 필드의 존재 여부를 제공한다. 본문은 해당 예배를 열 때 조회한다.

* check-public-sync.mjs는 기본으로 조회만 한다. --praise-only는 활성 곡 ID와
  revision을 대조한다. --apply-replica를 함께 지정하면 원본이 앞선 곡만
  복제본에 추가하고 다시 대조한다. 삭제, 역행, 원복 기록 시작 후에는 중단한다.
  발급 ID 집합과 번호 카운터도 최종 동결 후 대조한다.
* 앱의 d1 모드는 배포 설정으로만 지정한다. 기존 기기 저장 공간을 유지한다.
  웹은 기존 Pages 출처만 허용하고 설치본은 등록된 창의 최상위 프레임에서만
  고정 HTTPS 경로와 WebSocket을 허용한다. 일반 편집은 익명으로 유지한다.
* 전환 직전 송출 중단 여부와 양쪽 원본 일치를 확인하고 기존 저장을 동결한다.
  최종 차이를 반영하고 검증한 뒤에만 beginRollbackWindow를 실행한다.
  활성 쓰기는 CUTOVER=active와 ROLLBACK_CAPTURE=1이 함께 필요하다.
  찬양 생성, 판본 변경, 관계 변경과 삭제는 원 요청과 구성원을 같은 D1
  트랜잭션에 기록하고 PostgreSQL 원복 시 그룹 앞뒤의 레코드를 대조한다.
* 원복은 CUTOVER=media-only에서 신규 저장을 차단하고 공개 미디어 조회만
  유지한다. 기존 Storage도 동결되므로 editorRollback의 target에는 별도
  비공개 mindex-media-rollback-v1 버킷을 사용한다. 기존 미디어를 숨긴 경우에는
  별도 원본 보관 증명도 필요하다. SQL을 먼저 ROLLBACK으로 검사한 뒤 같은
  기록으로 COMMIT한다. 동결 해제 확인 후 finishMediaReplay에 같은 버킷을
  escrow로, 원래 Storage 어댑터를 target으로 넘긴다. 기존 경로를 덮어쓰지 않고
  크기, 형식과 해시를 대조한다. 새 URL을 참조하는 사본이 남아 있는 동안
  게이트웨이 미디어 조회와 보관 파일을 유지한다.
* 격리 검사는 이 디렉터리에서 node test-edge-gateway.mjs,
  node test-public-sync.mjs, node test-fence.mjs --browser로 실행한다.
  운영 PIN 입력, 설치본 실기, 실제 운영 동결과 게시 여부는 별도 확인한다.

송출 슬라이드 조회는 mindex_worship_presenter_slides GET에서 예배 스냅샷의 sections, elements, slides를 기존 뷰와 같은 필드로 결합한다. 저장된 슬라이드가 없으면 빈 배열을 반환해 앱의 문서 기반 송출을 유지한다.

송출 조회 회귀 검사는 tests/test_presenter_gateway.cjs를 cloud/check.py에서 실행한다. 앱의 실제 요청과 D1 게이트웨이를 함께 검사하고 빈 목록과 저장된 슬라이드 순서, 재조회 및 자동 송출 방지를 확인한다.

### 설치본 1.5.1 요청 호환성

예배 재진입과 과거 자료 갱신은 service_id, section_id, 원본 id 묶음과
후보 목록 필터를 사용한다. 예배 목록의 두 번째 페이지는 id 오름차순에서
gt 커서를 받는다. input_mode와 content_state 열 확인 요청에는 실제 예배
자료를 노출하지 않고 빈 결과를 반환한다. 주보 최근 수정, 같은 유형의 다른
주보 조회와 이전 곡 연결용 id,title,hymn_no 조회는 클라이언트의 필드 범위로 제한한다.

일반 교회력 칸과 기존 성경 자료의 PATCH는 활성 D1의 reverse_direct에
기록한다. 원본 가져오기 분류는 유지한다. 부서 담당자와 연결된 네 필드는
save_calendar_assignee_v1에서만 처리한다. 직접 편집 내역은 목록과 부서
응답, 주보 원본 조회에 합성하고 주보 의존성에 기록 순번을 반영한다.
원복 시 연결된 변경을 먼저 처리한 뒤 직접 편집 컬럼의 이전 값과 결과를
대조한다. 섹션·요소·주보 조회는 tests/test_presenter_gateway.cjs에서,
직접 편집과 PostgreSQL 원복은 test-fence.mjs --browser에서 검증한다.

### D1 예배 영상 원본 업로드

활성 게이트웨이에서 services/ 아래 50 MiB 초과 500 MiB 이하 MP4는
변환 없이 8 MiB 단위로 전송한다. 각 조각의 SHA-256과 길이를 확인하고
전송 오류나 5xx에서만 최대 두 번 재시도한다. 임시 버킷에서만 multipart를
완료하고 전체 해시를 계산한다. 기존 예약, 조건부 생성, 해시 검증,
공개 기록 절차를 유지한다. 게이트웨이 적용 후 클라이언트를 배포한다.
격리 검증은 node test-edge-gateway.mjs 로 실행한다.

운영자 복구 시 large-video.mjs의 stageVideo(STAGING, file, path)가
반환한 manifest를 원본 해시와 대조하고 보관한다. publishVideo({APP,
STAGING, VIDEO}, manifest)는 기존 promoteMultipart를 호출한다.
대용량 버킷 간 복사는 서버에서 실행한다. 공개 주소의 길이, SHA-256과
Range를 검증한 후 예배 저장 경로에서 연결한다.

### 예배 동기화 Pages 후보

- 기존 게이트웨이와 같은 D1 APP·HISTORY, 같은 REALTIME 서비스에 연결한다.
  새 알림 방을 만들지 않는다. GitHub Pages 앱 주소와 기기별 저장 키는 유지한다.
- sync-pages.mjs를 Pages의 _worker.js로 번들한다. 기존 게이트웨이와 같은
  nodejs_compat 설정을 사용한다. SYNC_ORIGIN은 민덱스가 소유하고 제어하는
  고정 HTTPS 주소로 지정한다. 임시 QA 주소나 미확인 주소는 사용하지 않는다.
  미리보기 환경에 운영 바인딩을 전달하지 않는다. CUTOVER=active와
  ROLLBACK_CAPTURE=1이 모두 있어야 예배 요청을 처리한다.
- 기본 syncOrigin은 비어 있다. 전환 후보는 mindex.edge-client.mjs,
  electron/edge-transport.js, electron/preload.js 세 파일에 검증한 동일 주소를
  고정하고 앱과 설치본을 함께 검증한다. 예배 문서나 로컬 설정에서 주소를 읽지 않는다.
- 로컬에서 node test-sync-pages.mjs로 구·신 경로 간 저장, 요청 재처리,
  양방향 알림을 확인한다. 저장소 루트에서 node tests/test_sync_pages.cjs로
  구버전 호환과 접근 범위를 확인한다. 실제 전환 전 브라우저와 설치본에서
  접속 지역, CORS, 재연결, 저장 실패 시 초안 보존을 다시 대조한다.
- 원복할 때는 두 진입점 모두 쓰기를 닫고 확인한 후에 원복 기록을 처리한다.
  배포된 클라이언트에 주소가 남아 있는 동안 해당 도메인은 계속 보유한다.

### 예배 목록 조회 최적화 (미적용)

- `worship-list.sql`은 APP에 다시 만들 수 있는 목록 테이블만 추가한다. 본문과
  문서 이력은 제외하고 두 필드의 존재 여부는 기존 목록과 동일하게 유지한다.
  전체 문서 조회와 복구는 기존 revisions를 사용한다.
- 초기화 순서는 테이블 생성, 모든 저장 경로에서 `WORSHIP_LIST=build`로
  동시 기록, 관리용 연결에서 `backfillWorshipList(APP)` 실행, 현재 heads와
  id·revision 일치 및 목록 결과 대조, 그 뒤 `WORSHIP_LIST=1`로 읽기 전환이다.
  동기화 Pages와 기본 Worker, 예약 생성용 scheduled-gateway에도 동일하게 설정한다.
  예약 생성 활성화 전 test-worship-schedule.mjs로 인덱스 비활성·구축·조회 단계에서
  동시 생성과 오래된 설정으로 거부된 요청이 목록에 미치는 영향을 확인한다. 초기화 함수는 HTTP로 노출하지 않는다.
  비활성화하려면 플래그를 제거한다. 기존 저장 및 원복 경로는 테이블 없이 동작한다.
- 저장 시 변경된 예배마다 목록 한 행을 동일 트랜잭션에서 갱신한다. 삭제도 함께
  처리한다. 구버전 저장 등으로 요약이 누락되거나 버전이 다르면 그 건만 원본에서
  읽는다. 이 경로는 DB에 쓰지 않는다. 대량 재수입 시 읽기 전환 전에 다시 구축한다.
- `MEASURE_LIST=1 node test-edge-gateway.mjs`는 합성 예배 236건을 로컬 D1에
  넣고 앱의 필드 및 정렬 조건으로 전후 각 40회를 교차 측정한다. Node 스레드 CPU는
  Miniflare 연결 비용을 포함하며 Cloudflare 운영 CPU 측정값과 구분한다.
  `node test-sync-pages.mjs`는 원복 기록이 활성화된 두 경로에서 동일한 목록을 확인한다.

#### 원격 목록 비교 · 2027-01-02

같은 임시 Worker에서 5a75e0273 이후 ac5f7d3ab의 기존 경로와 요약 색인 및
정렬 개선 경로를 번갈아 요청했다. 합성 예배 236건, SEA 진입, 경로별 준비
2회 후 40회씩 측정했다. 정렬 최적화는 날짜와 영문 소문자·숫자·하이픈·밑줄로
구성된 예배 유형에만 적용한다. 한글 등이 섞이면 기존 지역별 비교를 유지한다.

| 지표 | 기존 | 개선 |
|---|---:|---:|
| HTTP 중앙값 / P95 (ms) | 1443 / 1695 | 377 / 482 |
| Worker CPU 중앙값 / P95 (ms) | 28 / 42 | 1 / 3 |
| CPU 10ms 초과 / 수집 | 40/40 | 0/39 |
| D1 쿼리 / 읽기 / 쓰기 | 6 / 709 / 0 | 1 / 472 / 0 |

HTTP 응답은 전부 200이며 내용과 순서가 일치했다. 개선본 1건은 실시간 로그가
누락됐다. 개선본 첫 준비 요청 CPU는 8ms였다. 1102는 양쪽 모두 재현되지
않았다. 운영 데이터 및 앱 전체 시작 시간은 이 비교 범위에 포함하지 않았다.

#### 개별 수정과 목록 버전

- 목록에서 `save_revision`을 명시적으로 요청하면 개별 조회와 같은 확정 버전을 반환한다.
  기존 자료의 첫 버전이 0인 경우는 유지한다. 본문 안에 남은 예전 번호는 변경 감지에 쓰지 않는다.
- 이전 요청을 다시 받아도 최신 예배와 목록을 과거 버전으로 바꾸지 않는다. 같은 기기의
  예배·요청 ID·예상 버전·내용 해시가 일치하고 해당 저장 영수증이 남아 있을 때만
  그 요청의 임시 복구 기록을 정리한다. 별도 충돌 초안과 원복 이력은 남긴다.
- 직접 테이블을 수정하면 저장과 동기화 절차를 건너뛰므로 일반 편집과 개별 보정 모두
  앱의 저장 API를 사용한다. 이 변경은 기존 운영 데이터의 일괄 정리를 수행하지 않는다.

#### 예배 생성 요청의 본문 재사용

기기 검증을 통과한 JSON을 같은 프로세스의 bridge에서 재사용한다. 요청 헤더는
Accept만 전달한다. 크기 제한과 기기 검증, 저장 및 원복 절차는 유지한다.

격리된 원격 D1에서 빈 합성 예배를 기존·수정 각각 11건씩 3회 생성했다.
각각 2회는 첫 요청으로 생성하고 1회는 목록부터 조회했다. LAX 진입, 각 회차
내 HTTPS 연결 재사용, P95는 올림 순위 기준이다.

| 지표 | 기존 | 수정 |
|---|---:|---:|
| 생성 HTTP 중앙값 / P95 (ms) | 562 / 991 | 561 / 1062 |
| HTTP 1초 초과 | 1/33 | 2/33 |
| Worker CPU 중앙값 / P95 / 최대 (ms) | 2.5 / 8 / 13 | 2 / 9 / 9 |
| CPU 10ms 초과 / 수집 | 1/32 | 0/33 |
| D1 쿼리 / 읽기 / 쓰기 | 8 / 17 / 12 | 8 / 17 / 12 |

기존 CPU 로그 1건 누락. 매 회차 첫 생성 재시도와 66건의 본문·목록·재시도
기록 버전 대조를 통과했다. 1초 초과는 모두 새 연결의 첫 요청에서 발생했다.
첫 요청 표본이 적고 HTTP P95가 늘어 속도 개선이나 CPU 초과 해소를 확정할 수 없다.

#### 예배 추가 창의 연결 준비

D1 모드에서 예배 추가 창을 열 때 최근 30초 내 성공한 REST 응답이나 연결 준비 시도가
없으면 `HEAD /rest/v1/mindex_connect`를 한 번 보낸다. 오프라인 또는 일일 한도
대기 중에는 생략한다. 이 경로는 기기 토큰과 본문 없이 204를 반환하며 D1을 호출하지
않는다. 창 표시와 저장은 준비 응답을 기다리지 않는다. 실제 저장과 재시도는 그대로다.

격리 Chromium에서 매번 새 브라우저 컨텍스트를 만들었다. 임시 Worker(LAX)에서
합성 예배를 생성했고 900ms의 폼 입력 시간을 두고 두 조건을 교대로 비교했다.
측정은 저장 요청 시작부터 응답 본문 처리까지이며 폼 입력 시간은 제외했다.
별도 실험에서 preconnect 힌트만 준 경우 사전 요청의 연결 재사용은 0/24였다.

| 항목 | 기존 | HEAD 준비 |
|---|---:|---:|
| 저장 중앙값 / P95 (ms) | 1100 / 1199 | 756 / 807 |
| 1초 초과 | 23/24 | 0/24 |
| OPTIONS 연결 재사용 | 0/24 | 24/24 |
| POST 응답 대기 중앙값 (ms) | 567 | 571 |
| 생성 CPU 중앙값 / P95 (ms) | 3 / 10 | 3 / 13 |
| 생성 CPU 10ms 초과 | 1/24 | 2/24 |
| 생성 쿼리 / 읽기 / 쓰기 | 8 / 17 / 12 | 8 / 17 / 12 |

연결 수립 비용이 폼 입력 시간으로 이동했다. 창을 바로 제출하거나 연결이 다시
끊기면 같은 효과를 기대하기 어렵다. CPU 10ms를 넘긴 3건 모두 해당 Worker
인스턴스에서 측정한 첫 생성 요청이었다. 실제 설치 앱의 지연 시간은 별도 측정이 필요하다.

#### 예배 생성과 저장의 첫 RPC 실행

예배 생성·저장 요청을 먼저 분기해 나머지 RPC 분류 코드의 첫 실행 비용을 줄인다.
성공한 RPC는 내부에서 생성한 JSON 응답에 직접 no-store를 설정한다. 기존 문서
검증, 기기 권한, 초안과 원복 기록은 유지한다.

격리된 Chromium에서 매번 새 컨텍스트로 HEAD 준비를 시작한 900ms 뒤 빈 예배를
생성했다. 같은 임시 주소(SEA)에서 기존, 수정 순으로 측정했다. 최초 시도에서
사전 요청 뒤 fetch가 실패해 새 ID로 측정을 재시작했다. 아래는 이후 완료한 두 회차다.
첫 생성은 인스턴스 내 인증된 측정 요청 순번 1로 구분했다.

| 지표 | 기존 | 수정 |
|---|---:|---:|
| 생성 CPU 중앙값 / P95 / 최대 (ms) | 3 / 11 / 12 | 3 / 9 / 13 |
| 첫 생성 CPU 중앙값 (ms) | 10 | 8.5 |
| 첫 생성 CPU 10ms 초과 | 2/6 | 1/6 |
| 이후 생성 CPU 10ms 초과 | 0/26 | 0/26 |
| POST Worker 경과 시간 P95 (ms) | 430 | 428 |
| 브라우저 중앙값 / P95 (ms) | 811 / 5307 | 821 / 3815 |
| 브라우저 1초 초과 | 10/32 | 14/32 |

생성당 D1 쿼리 8개, 읽기 17행, 쓰기 12행으로 동일했다. 각 회차 첫 저장을
재시도하고 64건의 본문·목록·원복 기록 버전을 대조했다. 수정본 최장 6925ms 중
약 5820ms는 POST 전 대기였고 POST Worker 경과 시간은 405ms였다.
첫 실행 표본이 적고 회선 편차가 커서 CPU 초과 해소나 체감 속도 향상은 확정하지 않는다.

### 예배 예약 실행

이 경로는 다음 통합 배포 후보이며 Pages만 배포해서는 실행되지 않는다.
기본 gateway.jsonc는 기존 preflight 검사용으로 유지한다. 앱/게이트웨이 동일
후보에서 다음을 검사한다. 빌드 도구는 tools/builddeps의 고정 Terser 5.44.0,
격리 검사는 Node 24, Miniflare 5.20261208.1과 esbuild 0.28.2를 사용한다.
이 디렉터리에서 실행한다. 생성 파일과 운영 설정은 커밋하지 않는다.

```sh
node build-worship-engine.cjs
node test-worship-schedule.mjs
node test.mjs
node test-edge-gateway.mjs
./cf-mindex deploy --dry-run --config .cache/gateway-scheduled.jsonc --outdir .cache/bundle
```

- 빌드는 앱의 날짜·특수 예배 판정, 생성 행, 담당자와 문서 구성 함수에서
  참조하는 선언만 묶는다. 브라우저 초기화와 접속 코드는 실행하지 않는다.
  곡 DB 조회와 화면 렌더링은 앱 담당이다. 서버는 편집기와 같은 초기 저장
  범위를 따른다. 일반 예배는 달력 담당자와 이전 부서 광고 등 초기 자료를
  저장하고 어린이부에는 준비된 전체 기본 행과 봉헌 영상을 포함한다.
- 공개 HTTP 생성 경로를 추가하지 않는다. 예약 실행의 진입점은
  scheduled-gateway.mjs다. 배포 조정자는 실제 활성 게이트웨이 설정의 기존
  경로·바인딩·변수를 보존한다. 생성된 검사 config는 비공개·off 상태다.
  활성 설정에 진입점과 30분 주기 Cron Trigger를 함께 반영한다. 배포 전
  CUTOVER=active, ROLLBACK_CAPTURE=1, BULLETIN_CLOCK=1, 열린 원복 기록과
  직접 편집 카운터를 확인한다. 앱에는 server_schedule 인식 코드가 필요하다.
- WORSHIP_AUTOMATION=preview로 먼저 비교한다. 이때 자동 저장은 앱이
  담당한다. 예약 로그의 날짜·유형·건수, 실제 CPU·쿼리 한도, 특수 예배와
  이전 광고 복사, 빈 교회력 보류를 확인한다. 진행 중인 구버전 생성이 끝난 뒤
  server로 전환한다. server에서는 구 앱의 새 자동 생성 요청을 거절하고
  수동 작성과 기존 요청 재확인은 유지한다. 활성 전환 후 첫 생성과 다음 주기의
  중복 부재, 앱 재조회와 worship_replay를 확인한다. off로 원복하면 다시
  앱이 담당한다. 생성한 예배는 삭제하지 않는다.
- 한 회차의 ID는 날짜·예배 종류·특별예배 별칭으로 고정한다. 원복 기록에만
  남은 동일 ID도 재사용하지 않는다. 자동 생성 도중 달력·예배·직접 설정이
  바뀌면 bulletin_clock 및 reverse_direct_count 조건이 revision 삽입을
  차단한다. 현재 실행을 멈추고 다음 실행에서 다시 계산한다. 개별 입력 오류는
  독립된 다른 서비스의 제출을 막지 않는다. 재시도는 현재 시각과 최신 원본을
  사용한다. 일요일 교회력 행이 없으면 해당 날짜의 자동 생성을 보류한다.

## 공통 운영 기능 통합 배포 후보

위 예배 자동 생성 후보와 함께 다음 통합 배포에서 적용한다. 개별 배포나
운영 데이터 재작성은 하지 않는다. 하드코딩 입례송 후보는 제외한다.

1. 기존 gateway의 경로, 변수, 바인딩과 30분 예배 트리거를 유지한다.
   로컬 격리 검사로 아래 명령을 실행하고 통합 SHA의 전체 검사도 통과한다.
2. 원복 창과 reverse_retired가 준비된 APP D1에서 백업과 충돌 여부를 확인한 뒤
   operations.sql을 적용한 다음 policy.sql을 적용한다. 테이블과 트리거를 확인한다. 기존 자료를
   수정하지 않는다. ops_policy만 사람이 관리하는 원본이다.
3. scheduled-gateway.mjs를 먼저 반영한다. EDIT_GUARDS는 호환 모드로 두고
   운영 설정 권한은 아래 관리 키 절차를 따른다. OPERATIONS_INDEX=1과 별도 Cron Trigger `*/5 * * * *`를 등록한다.
   5분 트리거는 집계 전용이다. 운영 설정을 읽는 API에는 별도의 쓰기 경로가 없다.
   기존 일정 생성은 위의 preview 검증을 거친다.
4. 달력·주보 응답, 구버전 읽기, 홈과 배경 집계의 CPU·D1 비용 및 오류를 확인한다.
   Web과 설치 앱을 갱신한 뒤 같은 칸 동시 수정 차단, 서로 다른 칸 저장,
   말씀 메모, 링크 순서와 삭제, 직접 입력한 주보 호수 및 송출 상태를 확인한다.
   구버전 저장 종료 시 EDIT_GUARDS=required로 이전 값 없는 갱신과 삭제를 막는다.
   적용 후 브라우저 두 세션과 실제 설치 앱에서 다시 확인한다.
5. 원복 시 먼저 EDIT_GUARDS를 해제한다. 집계에 문제가 있으면 5분 트리거를 제거하고
   OPERATIONS_INDEX를 끈다. 이때 연간 정책도 기본값으로 돌아간다. 웹과 설치 앱
   호환성을 확인한 뒤 gateway를 되돌린다. ops_policy와 원본, 원복 기록은 보존한다.
   기존 DB 트리거는 플래그와 독립적이므로 원복 때 쓰기 비용과 동작도 확인한다.

```sh
node tests/test_operations.mjs
python3 tests/smoke_operations_admin.py
cd tools/mindex-edge
node test-operations.mjs
node test-edge-gateway.mjs
node test-worship-schedule.mjs
```

### 연간 운영 정책

ops_policy의 year는 민간력 연도, rules는 JSON 객체다. 검토된 변경만
운영자가 기존 rules와 대조해 저장한다. 추가 일정은 읽기 전용으로 표시하고
부서 기도자나 날짜 원본을 생성하지 않는다. exclude는 해당 날짜의 자동 절기만
제외한다. advent는 해당 연도의 대림절 첫 주일이다. 다음은 가상 예시다.

```json
{"events":[{"date":"2027-05-02","label":"기념 주일"}],"exclude":[],
 "advent":"2027-11-28","bulletins":{"young-adult":{
 "anchors":{"2027-01-03":1},"profile":{"brand":"예시 부서"},
 "backgrounds":{"2027-05-02":"example.png"}}}}
```

부서는 young-adult, children, youth를 사용한다. profile에는 brand, church,
notices, staff, motto, verse, website, address, meeting, welcome을 지정할 수 있다.
연도별 기본값 위에 기존 공통 입력과 명시적 빈 값을 보존한다. 부서별 연간 일정에서
집회 없는 날을 빼고 날짜를 중복 제거한다. 저장된 호수와 월별 공통 일정을 존중한다.
이전 데이터 표시와 오프라인 캐시를 위해 기존 앱의 기본값 경로도 유지한다.

### 편집과 집계

교회력은 셀별로, 말씀과 링크는 항목별로 _edit를 읽어 _expected로 보낸다.
링크 전체 순서 저장은 목록 구성과 모든 항목을 확인하고 한 번에 기록한다.
EDIT_CONFLICT는 재조회 후 사용자 입력을 대조한다. 부서 담당자와 예배는
기존 atomic save를 사용한다. 이 검사는 편집 충돌 방지용이며 인증 수단이 아니다.

매 주기 최대 32개의 변경 문서와 R2 객체 하나를 점검한다. 집계가 완성되기 전에는
기존 조회를 사용한다. 현재 버전이 바뀌면 ops_summary를 무효화한다.
공개 응답은 그룹 기준 곡 수, 성경 역본, 최근 편집 식별자와 시각으로 제한한다.
찬양 brief의 title_index=1은 제목과 초성 검색 후보를 추가한다. 가사 검색과
입력 중 순위 결정, 오프라인 조회와 송출은 앱에 남긴다.

운영자 전용 ops_summary.report_json은 정규화된 제목 중복 후보, 곡 ID별 사용
예배 수, 현재 예배·찬양·주보·템플릿·미디어 문서에서 찾지 못한 경로를 제공한다.
ops_media_check는 R2 크기, MIME, SHA-256 검사 결과와 시각을 기록한다.
review는 네트워크 오류도 포함하므로 재확인한다. 이전 버전·개인 초안·외부 링크·
오프라인 참조와 문장 안의 경로는 누락될 수 있다. 삭제나 곡 병합은 수행하지 않는다.

### 연간 운영 설정 관리자와 버전 복원

동일 통합 후보에 포함한다. operations.sql 다음에 policy.sql을 적용하면 기존
ops_policy를 최초 이력으로 보존하고 연도별 변경을 ops_history에 추가한다.
전체 설정의 기준 리비전은 그 해의 최신 이력 번호다. 동일 기준에서 두 번
저장하면 뒤의 요청은 409로 거절된다. 예배 자동 생성은 최초 조회 후
정책 이력이 바뀌면 원자적 저장 단계에서 중지하고 다음 주기에 다시 계산한다.
정책 이력은 연간 설정으로 한정한다. 개별 예배, 예배 유형의 worshipPlansV1,
찬양 원본, 기존 공통 주보 템플릿에는 각각 기존 저장 경로를 유지한다.

- 게이트웨이에 OPERATIONS_INDEX=1과 독립적인 Worker secret
  POLICY_ADMIN_KEY를 설정한다. 운영자가 안전한 난수로 만든 32바이트 이상 키를
  32~256자의 인코딩된 문자열로 등록한다. 앱 번들, 공개 설정, 로그, 채팅에는
  키를 넣지 않는다. 리모컨 권한과 별개다. 미설정 시 관리자 API는 차단된다.
  운영자가 바뀌면 키도 교체한다. 설정 본문은 앱에서 읽으므로 비밀을 넣지 않는다.
- 홈의 운영 → 운영 설정에서 적용 연도와 키를 입력하고 조회한다. 설정 영역별
  입력칸의 ‘편집본에 반영’은 로컬 편집만 한다. 변경 비교 후 변경 저장을 누른다.
  저장 후 별도 조회가 일치해야 완료를 표시한다. 창을 닫으면 관리 키를 지운다.
- 버전 선택 → 이력 비교 → 이 버전 복원은 해당 연도의 전체 설정을 새 버전으로
  저장한다. 이후의 기록도 보존된다. ‘설정 전 기본값’은 빈 연간 설정이다.
  편집 충돌 시 편집 내용을 따로 보존하고 재조회한 다음 변경점을 대조한다.
- 서버 예약 작업은 다음 실행에서 읽는다. 앱은 예배 유형과 연결 자료를 다시
  읽어야 한다. 송출 중 화면을 원격으로 변경하지 않는다. 현장에서는 송출 종료 후
  앱을 다시 열고 미리보기와 출력 창을 대조한다.
- 원복은 필요한 연도별 이력을 먼저 복원하고 관리자 키를 해제한다. 이전
  게이트웨이로 복귀할 때도 ops_history와 연간 정책을 보존한다. 예배 생성을
  서버에 위임한 상태에서 OPERATIONS_INDEX만 끄면 연간 제외 조건도 해제되므로
  자동 생성을 먼저 preview로 전환하고 구 앱의 자동 생성 여부까지 확인한다.

설정 키가 없으면 기존 동작을 따른다. features의 autoCreate, special, styles,
layouts는 각각 해당 연도 신규 예배 자동 생성, 추가 예배 규칙, 송출 스타일,
신규 주보 지면 사용 여부다. 기존 앱이 실행 중일 때 자동 생성을 제어하려면
WORSHIP_AUTOMATION=server 전환과 구버전 차단을 먼저 완료한다.

- special 배열의 한 항목은 date, from, until, weekday(일 0~토 6),
  week(월중 1~7일이 1주), contains(교회 일정 문구) 조건을 모두 만족할 때
  적용한다. all은 온세대 여부, friday는 monthly, culture, 3355, district-union,
  regular, skip 중 하나다. 같은 조건이 겹치면 뒤의 명시 값이 우선한다.
  skip 배열은 제외할 기존 유형 ID를 합산한다. 기존 생성 후보 범위에서만 작동한다.
- styles는 lyrics, scripture, title, song-title, title-assignee, component,
  liturgical-body, title-content의 텍스트 영역에 적용한다. font는 sans-serif,
  system-ui, serif, Paperlogy를 지원한다. color는 6자리 HEX, align은 left,
  center, right다. size(1~10), padding(0~20), x(-20~20)는 화면 너비의
  백분율이고 y(-20~20)는 높이의 백분율이다. 줄 넘침 방지와 개별 요소의 전용
  스타일은 유지한다. 영상·이미지·악보에는 적용하지 않는다.
- bulletins의 부서별 layouts에 이름, 적용 기간, 기반 디자인과 frames를
  지정한다. 기간은 시작일 순으로 겹치지 않게 등록한다. 같은 이름과 기간으로
  여러 요소를 편집할 수 있다. x, y, w, h는 mm 단위다. 기존 요소를 재배치하고
  크기, 정렬, 표시 여부를 바꾼다. 새로운 요소 종류는 별도 구현이 필요하다.
  저장본과 로컬 초안에는 자동 적용하지 않는다.

아래 예시는 관리 화면의 각 영역에 해당하는 부분만 편집한다.

```json
{
  "features":{"special":true,"styles":true,"layouts":true,"autoCreate":true},
  "special":[{"weekday":0,"week":3,"contains":"연합","all":true},
             {"weekday":5,"week":3,"friday":"3355"}],
  "styles":{"lyrics":{"font":"sans-serif","size":4,"y":-2,"color":"#ffffff"}},
  "bulletins":{"young-adult":{"layouts":[{"name":"상반기","from":"2027-01-01",
    "until":"2027-06-30","design":"simple","frames":[{"id":"news","x":10,"w":110}]}]}}
}
```

### 예배 저장 지연과 Worker 실행 위치

준비와 저장은 복구본과 충돌 검사를 위해 D1에 여러 번 접근한다. 요청을 받은
공항 코드와 APP의 주 DB가 다른 경우, 테스트 Worker에서만 실행 위치를 비교한다.
D1의 읽기 결과에서 `meta.served_by_primary`가 참인 응답의
`meta.served_by_colo`를 확인한다. 클라이언트 위치로 DB 위치를 추정하지 않는다.

- `node build-worship-engine.cjs --primary-colo=HKG` 또는 확인된 서울 DB의 경우
  `--primary-colo=ICN`으로 생성한 설정에서 `placement`만 가져온다.
- 기존 바인딩, 인증, 예약 실행, 복구 기록과 공개 범위를 유지한다.
  생성한 사전 점검 설정 전체를 활성 서버에 덮어쓰지 않는다.
- 같은 예배에서 두 방향의 저장부터 상대 화면 표시까지 비교한다. 단일 읽기,
  실시간 알림, 관리자·Remote, 충돌과 재시도를 함께 확인한다.
  위치 지정은 힌트이므로 D1 왕복과 응답 시간을 모두 측정한다.
- 옵션을 생략하면 기존 기본 설정을 생성한다. 기존 배치를 되돌릴 때는 변경 전
  설정을 사용한다. 이 명령 자체는 배포하거나 DB를 옮기지 않는다.

### 비공개 예배 저장 Worker

실시간 알림과 재조회는 기존 게이트웨이에 둔다. 복구본 준비 2종과
`save_worship_service_v1`만 `WORSHIP_WRITER` 서비스 바인딩으로 전달할 수 있다.

1. 격리 환경에서 `worship-writer.mjs`를 별도의 비공개 Worker로 준비한다.
   workers.dev, 미리보기 URL, 라우트, Cron은 모두 끈다. 위의 지역 지정은
   이 Worker에만 설정한다. 게이트웨이 전체에 지정했던 경우 기존 자동 설정으로
   복귀하려면 `placement.mode`를 `off`로 명시한 뒤 새 WebSocket으로 재검사한다.
2. 두 Worker가 같은 계정의 동일한 APP 및 HISTORY에 연결되고
   CUTOVER=active, ROLLBACK_CAPTURE=1, WORSHIP_LIST=1, EDIT_GUARDS=required인지
   확인한다. 비공개 Worker에 자기 자신을 바인딩하지 않는다. 관리자 키, 미디어,
   Remote 권한은 전달하지 않는다.
3. 게이트웨이에서만 WORSHIP_WRITER를 바인딩한다. 응답이 끊겨도 기존 클라이언트의
   동일 요청 ID 재시도만 허용한다. 분리 해제 시 바인딩을 먼저 제거하고 미처리
   요청과 복구 기록을 확인한다. 저장 중단이나 원복 시에는 양쪽 쓰기를 닫는다.
4. `node test-edge-gateway.mjs`와 실제 양방향 저장·응답 유실·충돌을 확인한다.
   기본 설정에는 별도 Worker가 없으므로 바인딩을 추가하기 전까지 기존 경로를 사용한다.
