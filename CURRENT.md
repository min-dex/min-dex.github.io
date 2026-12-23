## 1.4.2 공연 자막과 음원 관리 · 2026-12-24

공연 섹션 제목, 직접 입력한 찬양 자막, 표지 교체와 음원 등록·재생창을 수정한다. 기존 14개 버전의 Mac·Windows 설치 보존 검사를 포함한다.

## 1.4.1 저장·송출 안정화 · 2026-12-22

찬양 검색과 예배 저장 최적화, 편집 초안 복구, 재연결 시 동일 요청 확인, 예배 전환과 송출 창 복구를 포함한다.
웹과 Mac arm64·Windows x64 설치본을 같은 커밋으로 검증한다. 1.4.0을 포함해 공개 13개 버전에서 업데이트 보존을 검사한다.
서버 변경·원복 SQL은 검증 자료로 보존하며 이 배포에서 운영 DB에 실행하지 않는다.

## 1.4.0 예배 송출 화면 내보내기 · 2026-12-20

웹과 Mac Apple Silicon·Windows x64 설치본의 공동 후보. 주보 배율을 포함한
`9e5c0804d`에서 송출 화면 PPTX·PDF와 영상 포함(`05cf62ba2`),
어린이부 설교 선택 인용 구절 및 기존 입력 보존(`4d58448dc`)을 통합했다.
이전 1.3.7까지의 배포본 12개에 대해 각 플랫폼의 설치 보존 검사를 실행한다.

## 1.3.7 설치 보존 검사 병렬화와 어린이부 주보 · 2026-12-20

Mac과 Windows에서 1.3.6까지 11개 버전의 업데이트를 각각 검증한다. 최신 버전은 빌드 작업에서 확인하고 나머지는 독립된 7개 작업으로 나눠 결과를 대조한다. 어린이부 주보는 온세대 찬양예배 전 주에 14일치 잠잠성경을 채우고 새길 말씀의 성구 조회와 본문 편집을 지원한다.

## 1.3.6 성탄예배 단일 표시와 자료 화면 · 2026-12-20

12월 25일에 연결된 성탄예배가 있으면 금요기도회 대체 카드는 숨긴다. 설교의 자료 화면은 인용 구절보다 먼저 배치한다. 기존 참고 화면 파일과 원문은 그대로 읽고 구버전 및 봉헌 검색 호환을 위해 저장용 이름을 유지한다.

## 1.3.5 연말 예배와 신년 수요예배 시간 · 2026-12-19

구역연합예배 자동 지정은 2026년 8~10월 넷째 금요일에 한정한다. 12월 23일 성탄 축하의 밤은 기존 수요예배이며, 25일은 오전 10시 30분 성탄예배로 금요기도회를 대신한다. 31일 송구영신예배는 밤 11시다. 2027년 1월 6일부터 수요예배는 오후 7시 30분에 시작한다. 개별 지정 시간이 우선한다.

## 1.3.4 예배 편집과 주보 광고 · 2026-12-19

예배 순서 이동과 실행 취소를 보드·왼쪽 목록에 함께 반영한다. 주보의 이번 주 광고는 해당 부서 예배 한 항목에 저장한다. 이전 광고 사본 혼입과 송폼 삭제 후 번호 누락을 개선하고 미생성 순서의 봉헌찬송 연동은 대상 저장 때 재확인한다. 설치 보존 검사는 공개 1.3.3까지 포함한다.

## 1.3.3 저장·동기화 안정화 · 2026-12-16

1.3.2 단독 게시를 생략하고 송출 위치 복구 우선 처리와 단일 찬양 판본의 검토·자료·관리 한 줄 배치를 통합한다. 초안 대상별 조회, 예배 변경분 저장, 복구본 중복 방지와 대기 중 리모트 조회 절감을 포함한다. 직전 1.3.1의 Mac ARM 및 Windows 설치본을 보존 검사에 추가한다.

## 1.3.1 예배 화면·조회 최적화 · 2026-12-14

주보와 찬양의 중복 조회를 줄이고 대형 예배 보드와 음량 표시 갱신을 최적화한다. 공개 1.3.0을 이전판 보존 및 차등 설치 검증 기준에 추가한다.

1.3.1부터 설치본 배포 대상은 Apple Silicon Mac과 Windows x64다. 과거 Intel Mac 공개본과 검증 기록은 보존한다.
Windows 내부 설치본은 호환되는 후속 버전의 화면 변경분을 기존 업데이트 버튼으로 준비한다.
다음 실행에서 정상 기동한 뒤 구버전 전용 파일을 정리한다. 설치본 변경은 기존 검증 경로를 유지한다.
운영 매뉴얼에는 예배, 민덱스 사용법, 버전 일람을 제공한다. 1.2.0의 표기는 Advent다.

## 1.3.0 예배 준비와 찬양 콘티 · 2026-12-14

운영 → 찬양 콘티의 예배 유형별 인도자 기본값은 Enter 또는 포커스 이동 시 저장한다.
기존 회차와 직접 입력은 유지하고 새 회차에만 적용한다. 동시 변경은 덮어쓰지 않는다.
설치 앱에서 같은 예배를 다시 준비할 때 Keynote는 manifest와 각 파일 해시를 검증하고
음원·영상은 서버의 강한 ETag, 크기와 로컬 SHA-256이 일치할 때만 재사용한다.
다운로드는 최대 4개씩 처리하고 전체 성공 뒤 준비본을 교체한다.
오프라인 재생은 준비한 자료에 한하며 온라인 원본이나 예배 저장 경로를 변경하지 않는다.

## 음원 상태·오프라인 예배·봉헌찬양 작업 · 2026-12-13

송출 조작부에 동기화 상태를 표시한다. 설치 앱은 내려받은 예배를 읽기 전용으로
열고 로컬 창에 송출한다. 봉헌 영상은 일반 찬양 유형 선택과 곡명 한 칸을 쓰며
일반 찬양 제목 장 뒤에 영상과 자동 빈 화면을 둔다. 로컬 검증 후보이며 미게시다.

## 풀스크린 광고 하단 여백 웹 반영 · 2026-12-13

하단 안내 글자 크기와 위치를 유지하면서 실제 높이만 본문에서 제외한다.
배포 기록은 `bda395f11092484293d3dbcc8626a772`다.

## 예배 입력 버튼 웹 반영 · 2026-12-13

봉헌 및 파송 기도 선택을 항목 머리글에 배치하고 저장·이동·삭제를 묶는다.
선택 데이터, 봉헌 자료 유형과 기존 저장 계약을 유지한다.
배포 기록은 `6729d942e35e486c935420fc2f7ece70`다.

## 1.2.18 Keynote 참고 화면·저장 대기열 · 2026-12-13

Keynote의 제목을 헤더에서 편집하고 자료 교체·다운로드를 한 메뉴에 모은다.
장수·재생 조작부는 썸네일 위에 두고 썸네일은 왼쪽부터 배치한다.
명시적 서버 보관은 이미 진행 중인 요청과 뒤에 들어온 대기 변경까지 기다린다.
1.2.17 설치본 업그레이드 보존을 기존 시험에 추가한다.
배포 기록은 `5060545c65d84d3ea9bbd912901f4fbd`다.

## 1.2.16 미사용 코드·중복 자산 정리 후보 · 2026-12-12

주일 예배의 읽기 경로에 남아 있던 무동작 공유 함수와 분기를 제거한다.
읽기는 각 예배에 저장된 항목을 사용하며, 저장 후 atomic 동기화 및 충돌 방지는
유지한다. 기존 파일과 바이트가 같은 구형 아이콘 두 사본을 정리하고 인쇄 보조
문구 우선순위가 반영된 공개 웹 소스를 설치본 후보에도 포함한다.
배포 기록은 `d6a78c6718ba4286926cc41b62aebbde`다.

## 1.2.15 주보 편집·예배 안정화 후보 · 2026-12-12

주보를 이번 주 편집, 부서 기본값, 월별 공통 일정으로 정리하고 광고·설교·성경 본문의
편집 위치를 예배 탭에 연결한다. 실시간 말씀·프리즈·송폼·탭과 저장 회귀 수정,
광고 하위 항목 서식 및 같은 커밋의 검증 설치본 재사용을 함께 검증한다.
배포 기록은 `5c50b36488864150957ea07c5c634bec`이다.

## 1.2.14 기본 UI 복원 후보 · 2026-12-11

컨트롤러 눈 효과와 날짜 기반 장식, 크리스마스 앱 아이콘을 제거한다.
시작·홈·Remote·웹/PWA·설치 아이콘은 기존 Dawn 디자인으로 되돌린다.
예배 자료와 교회력, 준비 영상, 송출·주보 렌더러는 1.2.13의 동작을 유지한다.
배포 기록은 `b79eeeaf60b04b1682122d150baa6b06`이다.

## 1.2.13 예배·미디어 안정화 후보 · 2026-12-11

승인된 봉헌찬양 DB 영상 검색과 입력 배치, Keynote 준비·송출, 예배 읽기와
슬라이드 이동 변경을 한 후보로 검증한다. DB 영상 검색은 호출자 권한 안에서
검색어와 일치하는 자료만 반환한다. 운영 웹 게시 전에
`migrations/2026-12-11-offering-video-search.sql` 설치와 기존 역할 읽기를 확인한다.
설치본 검증은 1.2.10 기준을 유지하고 공개 1.2.12 업그레이드도 확인한다.
배포 기록은 `d47620f0e8364660936262037dd0b578`이다.

## 1.2.12 주일 자동 생성·콘텐츠 해시 · 2026-12-08

12/13 자동 생성이 어린이부 placeholder의 `title` element type에서 DB 제약에
걸려 3부 이후(부서 예배·오후예배)를 만들지 못한 문제를 고친다. 생성 경로는
저장 경로와 같은 DB type으로 변환하고, 한 예배가 실패해도 나머지를 계속 만든다.
함께 Pages boot 자산의 content-hash URL, 실패 run의 artifact 24시간 보존,
송출 test의 수신 구간 대기, 공개 설치본 cache·Intel x64 전용 artifact로 줄인
desktop CI, Codex 남은 test·문서 정리를 같은 SHA로 검증한다. 운영 DB는 쓰지
않으며 12/13 예배는 배포 후 앱이 자동 생성한다.
배포 기록은 `d75f7bed89da4bc0829822f71f615691`다.

## 1.2.11 예배 편집·송출 패널 · 2026-12-06

1.2.10 공개 설치본을 업그레이드 검증 기준으로 유지한다. 예배 입력 도구,
어린이부 봉헌찬양 DB 영상, 한 패널로 이어지는 송출 조작과 짧은 창의 미리보기,
주보 버튼 대비 및 참고 이미지 행 정리를 한 묶음으로 검증한다. 같은 버전
설치 자산의 보존 이력 비교는 shallow checkout에서도 검증한다.
배포 기록은 `6264e1defd894329949066f1415b9454`다.

## 1.2.9 주보 곡별 조회·배포 용량·미리보기 · 2026-12-06

공개 1.2.8 위에 주보 연결 찬양 곡별 증분과 메타데이터 재사용, 무손실 미리보기
재압축과 제작용 파일 패키지 제외, WebKit 1920×1080 미리보기 보정을 묶는다.
곡별 RPC는 이전 클라이언트의 전체 곡 응답을 유지하며 별도 운영 검증이 필요하다.
공개 1.2.8 설치본을 실제 업그레이드 보존 검사에 추가한다.
배포 기록은 `ce310f26c6df498ba20f52bad44d352f`다.

## 1.2.8 송출·예배 조회 성능 · 2026-12-06

1.2.7 공개본 `1287996f`에 송출 우선 갱신, 자동 스크롤 중복 감소,
우측 미리보기 배율과 송출 배경 재사용, 예배·주보 조건부 조회를 묶었다.
서버 읽기 RPC 미설치 환경에서는 기존 읽기 경로를 사용한다.
공개 1.2.7 설치본을 기존 보존 검사에 추가한다.
공개 SHA는 `bc63ce003ae135bfeccc7c2f8f23117fcffd28d7`, 배포 기록은
`b643a871d9054964a3da810e69344115`다. 운영 읽기 RPC 4개를 12월 6일 별도
적용했다. 새 RPC 실행 권한은 `anon`/`authenticated`를 명시하고 PUBLIC을
거두었으며 기존 저장 함수·테이블 권한·RLS·역할 옵션 지문은 보존했다.
운영 청년부 예배의 같은 리비전과 오래된 클라이언트 리비전을 읽기만 하여
주보 범위 단위·예배 aggregate·연결 찬양 개별 증분을 대조했다. 앱 재게시 없이
활성화되며 미지원 RPC를 이미 확인한 세션은 새로고침 후 다시 감지한다.

## 1.2.7 설치 종료 후속 검증 · 2026-12-05

웹 `f9e2db91`은 Pages 게시·공개13파일과 실제 주보6면 픽셀 동일성을 확인했다.
설치본은 같은 SHA main Windows에서 relay EOF 누락으로 미게시다. 실행 중인
muxer에 상대 TLS 응답 EOF를 전달해 로컬 source를 먼저 닫는 순서를 재현하고
응답 pipe의 `end:false`로 보완한다. 이전 EOF·오류·8초 제한 보호는 유지한다.
수정 전 실패/후 통과는 로컬 근거이며 새 exact 전체 web/native 및 main 게시,
설치본 공개 확인 전까지 설치 완료가 아니다. 주보/PDF·운영 데이터 변경 없음.
같은 journal `4983a3dc8f0a49b6aaa3c420b26b4b69`와 FIFO를 유지한다.

## 1.2.7 주보·광고 합본 후보 · 2026-12-05

사용자 요청으로 1.2.6 단독 게시를 보류하고 `e94eb0ea`에 승인된
`97b1a808` 광고 항목별 송출·주보 무기호 들여쓰기를 통합한다.
Swiss 일정·소식의 승인 간격(행 간 1.25mm, 제목/환영 뒤 2.5mm,
staff 앞 예약 간격 5mm)을 유지하며, 명시한 빈 줄과 작성 원문도 보존한다.
기존 후보의 실시간 말씀 도구줄·광고 담당 입력·TLS EOF 회귀 수정도 포함한다.
운영 쓰기는 없으며 웹/설치/PDF 공개 readback 전까지 후보 상태다.
1.2.6 branch gate는 변경/취소하지 않고 별도 증거로 보존한다.
1.2.7 exact 전체 gate가 새로 필요하며 1.2.5/1.2.6 설치본은 미게시다.
최신 published upgrade 기준은 1.2.4, 공유 journal은
`4983a3dc8f0a49b6aaa3c420b26b4b69`를 유지한다.

## 1.2.6 주보 출력 간격·입력 도구 후보 · 2026-12-05

공개 웹 1.2.5 `9a83c79`에 `cbeb0644` 주보 간격과 `3ca371a8f` 입력 도구 변경을 통합한다.
주보 간격은 검수 PDF와 일치한다. 최신 1.2.5의 어린이부 안쪽 예배의 부름
담당자 표기 추가 외에는 기존 PDF 6면과 픽셀 단위로 일치한다.
일정/소식 글자 크기와 원문을 보존하며 여전히 넘치는 내용은 인쇄를 차단한다.
양엔진 합성 회귀 및 실제 서버 읽기 검증은 필수 web/native gate·공개 배포와 별개다.
설치본의 TLS/로컬 EOF 순서 회귀 수정과 비밀값 없는 종료 단계 진단을 포함한다.
1.2.5 설치본은 미게시이며 최신 published upgrade 기준은 1.2.4다.
release journal: `4983a3dc8f0a49b6aaa3c420b26b4b69`.

## 광고 항목별 송출·주보 들여쓰기 후속 · 2026-12-05

`codex/announcement-readable`은 공개 웹 1.2.5 `9a83c79` 기반 후속이다.
전체화면 광고는 번호별 한 장, 긴 항목은 어절 경계로 이어지는 장을 만든다.
크로마키도 번호 경계를 먼저 분리한다. 환영·하단 안내·강조와 원문은 보존한다.
주보는 전체 내용을 유지하고 번호 아래 일반 설명도 `-` 없이 들여쓴다.
Swiss 간격은 현재 값 그대로이며, 1.2.6 통합 시 그 후보의 승인 간격을 유지한다.
운영 저장은 없고 공개 배포 전이다. 1.2.6 native 진단/배포 소유자와 분리해
다음 배치로 보존한다. Chromium/WebKit의 광고 분할·어절/overflow·편집 연동,
Swiss 3부서·인쇄 원본 검사와 inline/blank-line/주보 단위 검사를 통과했다.
Journal `3a4d30cd2e8947e79e6fe1a543b3c4f0`.

## 1.2.5 주보·복구본 후속 후보 · 2026-12-05

1.2.4 `7d5b13ed`와 주보/복구본 `00b556bc`, 주보 양식 버튼 `e0682624`,
다가오는 예배 목록 `3d2d4326`와 Safari 인쇄 `3b723de4`를 통합한다. 주보 세 항목 실제 제거, 확인 호수
기준 자동 계수, 날짜 내 부서 순서, 예배의 부름 담당 입력, 특송 판본 선택과
새찬송가 우선 연결, 자동 복구본 양쪽 보존을 포함한다. 직접 편집한 내용의
충돌 확인과 atomic 예배 저장은 유지한다. 기존 가사·송폼·명시 판본은 보존한다.
Safari 인쇄 두 쪽의 WebKit print-media 배치·복구를 검증했다. 실제 Safari 시스템
미리보기는 CUA 연결 오류로 미확인이고 물리 인쇄는 하지 않았다. 복구본은 원문
바이트와 내용 hash를 사용해 4MiB 한도·중복 보관을 보호한다.
b4152198의 native 전체는 통과했지만 재실행 web에서 늦은 공통 양식 갱신이
저장 완료 revision/dirty를 되돌리는 경쟁을 발견했다. pointerdown→focusout→click
사이 갱신을 지연해 재현하고 CAS revision guard로 수정했다. 새 SHA 전체 gate와
공개 확인 전이며 1.2.4 공개판은 유지한다.

사용자 승인 운영 작업은 저장 주보12행의 세 필드/프레임 삭제와 호수 보정,
youth-tov 공통 양식 잔여 항목 제거까지 최신 CAS 및 독립 재조회 완료다.
12/6 특송은 서버에서 새301장 연결을 읽기 확인했으며 예배/Praise 저장은 없다.
공개 1.2.4의 세 설치본을 최신 실제 업그레이드 기준에 추가하고 기존 다섯 기준을 유지한다.
Journal `623f1fc0379145bfa676417217474a92`, claimed ticket
`6d8697491ddc4c199c2ba1c7fd728ef3`. 소스 후보와 운영 결과를 배포 완료로 혼동하지 않는다.

## 1.0.19 통합 후보 · 2026-11-22

공개 웹 1.0.18 `3d131c0d` 위에 Swiss `09e08675`, 출력 수명 진단
`f745370f`, 버튼 `b3ac98b9`, RTMPS 종료 drain `0e3c4bae`를 통합한다.
1.0.18 설치본은 미게시이므로 설치 업그레이드 기준은 공개 1.0.17을 유지한다.
주보 운영 적용과 실제 앱 검증은 공개 후 별도이며 현재 운영 쓰기는 없다.
검사·게시 완료가 아닌 후보 상태다.

## 1.0.18 공동 후보 · 2026-11-22

공개 1.0.17 `9b88805a` 기반. 세 부서 확정 주보(로고·표지·명단·필기줄·교회력 셀 모임), 접속/활성 송출 상태, 컨트롤러 버튼 배치와 업데이트 진행률 간격, 음원 시작 지연 및 음원 가사 fullscreen 송폼 표시 후속을 통합한다. 음원도 수동→서비스 기본→곡 기본 송폼을 우선한다. 사용자·서비스·곡 송폼이 모두 미지정이면 유효한 등록 음원의 검수된 순서·전환 시각을 기본값으로 유지하고 일반 추정 송폼으로 덮어쓰지 않는다. 구간 순서가 같은 경우에만 기존 음원 페이지·간주·후주·전환 시각을 재사용하고, 다르면 선택 송폼을 표시하되 낡은 자동 시각은 적용하지 않는다. 앞 Title은 이 타이밍과 독립 생성·보존하며, 중간에 직접 쓴 Title의 위치는 바꾸지 않는다. 최종 gate 시작 전까지 준비 상태이며 운영 저장·공개 반영으로 보고하지 않는다.

기존 가사·음원·자동 넘김 시각·수동 송폼·작성 중 입력은 보존한다. 운영 주보 CAS는 부서별 주보 담당이 최신 자료를 다시 읽고 독립 수행하며, 설치 앱은 편집/송출 중 강제 적용하지 않는다. 공개 1.0.9/13/14/16 보존 검사를 유지하고 최신 1.0.17 실제 설치본 업그레이드 기준도 추가한다. 하나의 정확한 SHA가 전체 웹/native gate를 통과한 뒤 웹/설치본 및 공개 readback을 각각 확인한다.

## 1.0.17 통합 준비 · 2026-11-22

공개 1.0.16 `daec1579`를 기준으로 주보 후속 `c12c48ed`/`886f7734`와
예배 화면 후속 `8d2ae9f3`을 통합한다. 직접 작성값·임원진·미저장 입력·인쇄·
송출을 보존한다. 주보 공통 양식의 운영 CAS는 공개 후 별도 주보 담당이 수행한다.
현재 사용자 앱 교체와 실제 `11월4주.key` 준비 확인은 사용자 지시대로 1.0.17에 한다.
1.0.16 웹·세 OS 설치본은 게시/공개 readback을 완료했고 기존 앱은 정상 복구됐다.

이전 공개 버전의 격리 seed/restart 시험도 소유권 확인 종료 helper를 사용한다.
본문 보존 단언을 유지하고 종료 RPC 응답 유실은 실제 main PID와 launcher 종료로 확인한다.
Journal `0faea96ba07c4c44b9582c94b3eaaf9a`. 준비 후보이며 전체 동일-SHA gate와
공개 게시·readback·사용자 앱 확인 전까지 배포 완료로 보고하지 않는다.

## 1.0.16 Keynote·주보 통합 준비 후보 · 2026-11-22

공개 main `f4383c43`의 Keynote 연결·큰 영상 준비, 컨트롤러 정리와 11월27일
금요기도회 기본 규칙을 유지하고, 승인된 부서 공통 그리드 주보 `c1685bf6`을 합친다.
기존 작성 내용·저장된 양식·임원진과 예배 원본을 재작성하지 않는다. 운영 공통 양식
CAS 적용은 주보 담당의 별도 작업이며 여기서는 운영 저장을 수행하지 않는다.

1.0.15는 branch 전체 web/native 검사를 통과해 웹은 게시됐지만, main Windows의
주보 실시간 설정 검증 PASS 뒤 시험 앱 종료에서 멈춰 90분 제한으로 종료됐다.
1.0.15 설치본은 게시되지 않았다. 기존 공개 설치본 1.0.14와 태그는 유지한다.
시험 종료 수정 `475d92ee`는 token·marker·profile·PID·네트워크 격리를 확인한
시험용 창만 정리하며 실제 앱의 미저장 입력·송출·종료 보호는 바꾸지 않는다.
취소되는 unload 회귀 검사와 실패 전파/실제 프로필 거부 검사를 유지한다.

동일 journal `49356d1fd65340e1be9f51ba0fe470bf`와 root 소유 FIFO에서 새 1.0.16
전체 동일-SHA web/native gate·게시·공개 readback을 진행해야 한다.
주보 담당은 개별 gate/push 없이 자기 waiting ticket을 반환해 이 묶음에 합류했다.
현재 설치 파일은 1.0.12이며 마지막 실제 UI에는 미저장 편집이 있었다. 이후 UI 창
접근이 안 돼 강제 저장·재시작·앱 교체는 하지 않았다. 편집/송출 보호 후 실제 앱
준비 확인까지 별도로 완료해야 한다. 소스 후보·공개 웹·설치 게시·실제 앱을 구분한다.

## 1.0.13 새벽기도 음원 후보 · 2026-11-21

새벽기도 자율기도 기본 음원은 승인된 AR 2회 + MR 1회 메들리로 교체하고,
기존 BGM에는 MR 전용 7곡을 연결한다. 예배 전/후 표기는 앱에 넣지 않는다.
기존 직접 연결 음원·운영 데이터는 유지한다. 공개 1.0.12 소스를 통합했고
Chromium/WebKit 음원 재생·정밀 탐색·BGM/전역 제어 검사를 통과했다.
전체 동일-SHA 웹/설치 gate 및 공개 readback 전까지는 배포 후보이다.

## 1.0.10 통합 준비 후보 · 2026-11-19

브랜치 `claude/mindex-1010-candidate`(기준 공개 main·1.0.9 `d2890379`). 운영 DB/예배/설정/사용자 입력 변경 없음, 비공개 소스 이관·게시 경로·권한·refs 변경 없음.
포함(원 커밋): `9fc5f5e92` MP3 첫 재생이 대기 중 재생을 취소하지 않도록 보완(`mindex.mp3-transport.js`) · `168266d6c` 공개 1.0.9 기준 업그레이드 시험 자료 · `87416cab3` 공개 설치 파일 전체 다운로드 확인 CI · `487a3bb4e` 송출 중 인용 구절 실시간 말씀 추가 시 현재 절 유지, 알림창을 오른쪽 패널 열·너비에 맞춤, 업데이트 다운로드 진행률(%) 상시 표시.
버전 파일을 1.0.10(`20261119-internal-1010`)으로 맞췄다: `package.json`·`internal-release.json`·`mindex-release.json`·`index.html` 두 상수·`app.runtime.json`·`product-release.json`. `app.js`는 바뀌지 않아 `app.runtime.js`는 그대로다(소스 해시 일치, `test_app_runtime.cjs` 통과).
검사(로컬): 새 smoke 3개(CI 등록 완료)·`test_desktop_update_ui`·`test_precise_initial_play`·`test_app_runtime`·`test_cloud_check`·`test_check_scope`와 인용·원격·업데이트·프리즈 관련 기존 smoke 통과. Node 테스트 189건 중 실패 33건은 원본 main과 같은 기존 건(이 후보로 새로 생긴 실패 0). `test_internal_publication.py` 9건 오류와 `smoke_citation_scroll/sidebar`, `smoke_live_controller_stability`, `smoke_reload_selection`, `smoke_toast_readability`도 원본에서 동일하게 실패한다.
남은 것: 공유 릴리스 대기열 등록, 필수 branch gate 전체와 main 반복, Mac·Windows 패키지 검사, 공개 Pages·설치 파일 확인. 아직 푸시·배포하지 않았고 실제 방송실 장비·Windows PC 검증도 별도다.

## 1.0.9 Windows 송출 종료·파비콘 후보 · 2026-11-11

비공개 소스 전환은 사용자 요청으로 준비만 유지한다. 이 후보는 현행 공개
1.0.8에서 분리했으며 이관 workflow·게시 경로·권한·refs 변경을 포함하지 않는다.
Windows 종료 지연은 미해결이다. 효과가 입증되지 않은 pipe acceptance 변경은
후보에서 제거했다. 고정 WebM 입력은 Windows 정상 종료와 녹화·수신 패킷
동일성 검사를 통과했으며 브라우저 캡처 경로는 진단 중이다. Safari Dawn
ICO/PNG 경로를 포함한다. 해결 전 게시하지 않는다.
공개 1.0.8에서 1.0.9로 격리 업데이트하며 자료·초안·설정 보존을 검사한다.
기존 1.0.8 asset은 불변이다. 현재는 후보이며 전체 gate·공개 게시 완료가 아니다.

## 1.0.8 배포 마감 · 2026-11-11

웹과 Mac ARM·Intel·Windows 설치본은 `03d666e58b6bd6a597ae64a1fc74d3ea85655d20`에서 배포 완료.
[웹 검사·Pages](https://github.com/min-dex/min-dex.github.io/actions/runs/42940231759)와
[설치·업데이트 검사](https://github.com/min-dex/min-dex.github.io/actions/runs/42940231607)가 통과했고,
설치본 세 개의 전체 다운로드 크기·SHA-256을 확인했다.
공개 1.0.7에서 격리 프로필로 업데이트·재시작하여 자료·설정·미저장 입력 보존을 검증했다.
실제 방송실 장비 및 사용자의 Windows PC 검증은 별도다.

사용자 승인으로 이전 공개 릴리스 6개를 삭제했다. 설치본·영수증 URL 30개는 404이며 소스 태그는 보존했다.
다음 설치 후보는 현재 공개된 1.0.8을 실제 업데이트 기준으로 사용한다.
이 브랜치의 검사 기준 변경은 다음 데스크톱 버전용이며 게시된 1.0.8 설치본은 불변이다.
저장·콘티 후속의 최신 상태는 `docs/work-register.md`를 따른다.

## 현재 미완료 작업 확인 · 2026-11-09

찬양 데이터 정비와 저장·접속 현황 UI 후속은 [진행 중 작업대장](docs/work-register.md)에서 확인한다. 아래 날짜별 기록의 과거 미완료 수치를 현재 상태로 재사용하지 않는다. 완료 근거와 복구 이력은 보존하며, 다른 담당의 설치본·현장 검증은 해당 계약을 따른다.

## Church internal desktop releases · 2026-11-09

1.0.2 was published from `d66c40c5cff97ce734bb323edea67d0c16f722e4`.
The public Apple Silicon, Intel and Windows installers matched their receipt
after full download. The macOS Apple Silicon app was also installed and
restarted with the existing profile.

1.0.3 was skipped. The 1.0.4 batch covers the home overview, ready preview logo,
fixed worship card, Windows toolbar, broadcast and sanctuary controls, and
connection-status UI. Its isolated upgrade checks start with the published
1.0.0, 1.0.1 and 1.0.2 installers. Publication requires the full checks and
Pages result for the same commit.

## 2026-11-06 Church internal delivery — supersedes signing choice below

The owner chooses unsigned church-only 1.0.0 delivery; equipment acceptance is
 deferred and actual broadcasts remain prohibited during verification. Keep the
 signed release command/certificate checks unchanged. The explicit internal
 configuration keeps Mindex app/profile identity and emits an internal build
 receipt, separate from isolated TEST packages and formal signed releases.

Internal updates use the app's Update menu and startup notice to find a newer
 complete `church-vX.Y.Z` GitHub release and open the exact OS/architecture
 installer. Installation/app replacement is manual on both platforms; no claim
 of unsigned automatic installation. Prompts defer during output, download
 action rechecks output and unsaved edits, and no arbitrary URL/command executes.
 Integrated web source `89fd081c` includes the completed lyric-timing preservation batch.
Local ARM installer source `f4b9538d` passed package parity, local RTMPS and
synthetic reinstall/restart data preservation; the combined source still needs
its own full web and native gate.

Signed updater, rollback and data-store paths remain unchanged. Package parity,
 synthetic installation/preservation and local RTMPS gates are still required.

## 2026-11-06 1.0.0 signed-release preparation

The owner now requests 1.0.0 delivery with broadcast-room equipment acceptance
explicitly deferred, and chooses certificate preparation followed by signed
publication. Actual YouTube broadcasting is not started by this work. Certificates
are not available/confirmed; do not weaken signing or publish unsigned packages
as a formal release. Keep the development channel until signing can be qualified.

Candidate includes public main `4bc17d5d` (save-return protection, catalog startup,
precise MP3 transport and approved r2 dawn default). Update package/audio checks
to the documented r2 bytes/hash/duration while retaining immutable older assets
and explicit worship attachments. Installed-app tests additionally check local
file decoding against independent PCM fingerprints. Intel Mac execution reuses
the same-run x64 artifact, checks local RTMPS and same-version reinstall/restart
preservation; it is distinct from ARM/Windows 0.9.0-test to 1.0.0-test upgrades.
All unsigned checks remain separate from real signing/notarization and signed
updater qualification. No production data or active worship output is changed.

## 2026-11-04 Latest web and signing preparation candidate

Merged public web source `8849ecfa` into the native candidate after verified
`32aff00a`. Added an explicit `--no-publish` signed-build path; signing/notary,
reviewed channel, unused version and clean-checkout requirements remain intact.
Certificates are not yet available/confirmed. Actual signing, signed-updater
acceptance, live broadcasting and formal publication remain unperformed.
Offline preflight and scoped UI checks are separate from the new exact-SHA
web/native gate. See docs/electron-packaging-plan.md for first-release acceptance.

## 2026-11-04 Background/audio follow-up candidate

Approved shared web candidate `d702a6cd` (including `6947c5bf`, `d2f58911`, `d6e757d8` preview-cache isolation and source-based praise selection guidance) is integrated after verified native candidate
`e4905211`. Element-owned backgrounds retain playback and bounded cold-load
retries; the supplied final dawn MP3 remains byte-identical. Package acceptance
checks its pinned SHA-256 as well as every tracked renderer blob. Full web/native
checks and isolated TEST upgrade preservation must pass on the combined SHA.
Actual YouTube broadcasting, production data writes, signing/notarization and
formal publication remain excluded. Web publication is confirmed separately.

## 2026-11-04 Final web/native integration candidate

The candidate now includes main `ff65ef9b`: output freeze, staged current-service
refresh and the preserved four-icon window-control row. Native YouTube composition,
local RTMPS acceptance and isolated TEST installation/upgrade preservation remain
included. Windows fixture lookup uses native path joining to avoid MSYS rewriting.
The candidate also includes approved web candidate `9fe4b755` for device-scoped
controller scale. Native upgrade fixtures verify its namespace, raw value and
app readback across restarts. The combined commit requires a fresh full web and native gate; prior component
results do not certify this combined source. Development channel remains active;
no real YouTube broadcast, production data write or formal publication is authorized.

## 2026-11-04 1.0.0 방송 시험 후보 동결

공개 웹 기준 `89e2bd0c`까지 밝기·첫소절·문서 송출·디졸브와 예배 노하우 문서를 통합했다. 40분 CI 한도와 실제 편집창 수명주기 fixture를 유지한다. 후보 브랜치 CI의 웹 검사와 Desktop Packages의 미서명 패키지 검사를 분리한다. 설치 앱의 전체 웹 런타임을 Git 원본과 대조하고 시험 프로필에서 합성 화면을 로컬 RTMPS로 수신한다. 실제 장비·채널·서명 배포 승인은 별도이며 이전 후보의 수신 기록은 아래 이력에 보존한다.

## 2026-11-03 설치 앱 유튜브 직접 송출 후보

공개 main c9563ca1을 로컬 후보에 통합했다. 방송 메뉴의 키 입력·TLS 전송·차단과 복원·연결 끊김을 검사하는 독립 수신 시험은 `tests/test_desktop_youtube_local.cjs`에 있다. 운영 공개판과 후보를 구분하며 실채널·현장 CH8·서명 배포 승인은 별도다. [사용 방법 및 OS별 검증 범위](docs/youtube-desktop-candidate.md).

## 2026-11-03 Union-only font and instrumental background candidate

User correction supersedes the global Paperlogy default below: service99df only
uses Paperlogy in preview/output, while other services and app/Remote UI return
to their prior fonts. Int/direct instrumental blanks retain the song video with
no lyrics or transition overlay; trailing blanks/key/photo cues remain isolated.
Scoped Chromium/WebKit font/cache72cases, fullscreen video continuity/manual/
document restore, boot/preload and title-songform preservation PASS; Node remote
and SOLID PASS. No operational data writes. Required final gate/Pages/public
readback pending; FIFO684f1cdc556a42038b8b48bc4ff768d6 waiting behind root.

## 2026-11-03 Paperlogy self-hosted webfont candidate

UI/Remote/default projection now use the pinned official Paperlogy WOFF2 faces
100–900 with immutable hashes and preserved OFL. No local-font lookup/CDN; all
11,172 modern Hangul syllables verified in every face. Explicit service reading/
artwork/bulletin fonts retained. Scoped Chromium/WebKit: nine faces, 72 exact
common/rare wrapping cases, cache across release changes, preload, 32 lyric-fit
cases, meta typography and retained presenter fallback pass. Remote/runtime Node
checks pass. Final required GitHub gate/Pages/public verification pending.
Queue ticket fc8bc412ba6049fc82c33efe85056528 owned by codex/paperlogy-webfont.
No worship/data writes in this source change; separate BGV readability file is
prepared locally and operational replacement waits for root's 99df save-path repair.

# MINDEX Current

## Current web checkpoint ·2026-10-24

Verified web checkpoint: `f4e0470a` (`20261024-audit-ui-alignment`). Required
full gate, same-SHA Pages and public-file checks passed; isolated public-asset
Chromium/WebKit checks confirmed 30px form/help controls and input/cursor retention.
Disclosure/Remote release `554f5146` and cross-branch pip cache reuse are also
verified. Evidence lives in `output/audit-ui-alignment-20261024/deployment.json`,
`output/disclosure-state-20261024/deployment.json` and
`output/hq-cache-reuse-20261024/verification.json`.
The release queue was empty at HQ review. Praise deletion/12-empty-record cleanup
still requires its separate SQL application and operational confirmation. No
physical-device certification or blanket approval of older data candidates follows.

## Children audio completion · 2026-10-20

Core integration is complete. Bible page numbers and whole-service PNG export
are excluded. Focused presenter view is implemented with isolated Chromium/WebKit
verification; publication status is recorded in deployment receipts. Phone-first remote control
is implemented and web-deployed with isolated local/relay verification; physical-device checks remain separate
(see `docs/presenter-remote-design.md`). Sequence-linked audio/lighting and integrated
video/caption/broadcast remain ideas. See `docs/children-audio-status.md` and `docs/presenter-control-ideas.md`.


- Lifecycle: `active`; HQ inventory identity verified on `2026-09-24`.
- Product identity: independent church operations product; not governed by the EX design family.
- Read first: `HANDOFF.md`, then the relevant contract and owner report.
- Scope boundary: ministry operations, worship preparation, presenter, and shared Supabase data.
- Safety: do not change production data, schema, permissions, or deployment without the Data/UX boundary and explicit approval.
- Verification: use the project-required tests and record local, commit, deploy, and operational status separately.
- Design governance: `docs/design-system.md` and `docs/ui-contracts.md` own the current shell and interaction rules. Similarity to another app is not a requirement.
- Next source of truth: workspace `/Users/parkjihun/Code/docs/app-inventory.json` for routing; `HANDOFF.md` and current contracts for behavior.


## Verified Bible repair caches and scripture entry · 2026-10-14

User requested production cache renewal and reading/search/output checks.
The repair display helper now gives only the 976 independently verified chapters
in GAE, SAE, COG and Easy Bible fresh persistent keys. Original persistent cache
values remain recoverable; unrelated chapters and existing KRV suffixes retain
their keys. Matching in-memory chapters are discarded and an open repaired
reader chapter reloads. Public scope evidence contains addresses only:
`docs/bible-cache-repair-scope-20261014.json` (no Bible bodies or backup payloads).

A reproduced entry bug left translations unloaded when navigating from home
to Scripture. The helper preserves the original module entry loader and adds a
coalesced translation load only for Scripture when no translations/read error
exist. Existing original-loader return values and error behavior are retained.

Validation:1959 cache scope checks; actual persistent read/write stale-body
bypass and original retention; entry loader regression; previous bounded-text
fitting test;72 corrected reader/lookup/output-body checks. Read-only browser
QA used production data and real reader, text-search RPC and output renderer;
PSA146:10 is readable/searchable in SAE. COG GEN1:10, Easy EZK16:1 and GAE
1CH22:1 were visible in actual output. Long KRV JER33 text fits at44.2px,
404px text height within the available frame; no production service was saved.
This refresh does not claim completion of all original-edition proofreading.


### COG Genesis 1 follow-up verified · 2026-10-14

User executed the three-row SQL; independent production read-back matches the
complete expected rows for COG GEN1:22,30,31. Biblia applied the same corrections
with a separate chained receipt and retained pre-follow-up compressed original.
No other-edition proofreading completion is implied. The cache release includes
a distinct GEN1 key to bypass both pre-repair and earlier COG restoration caches.
Deployment verification remains separate.


## SAE complete electronic text comparison · 2026-10-14

All1189 SAE publisher chapters compared with31102 local rows. Restored764
punctuation/spacing differences only;19 speaker/absent-verse editorial notices
are recorded separately. Six combined-range markers and14 absence markers are
accounted for. No SAENEW wording imported. This is complete publisher electronic
comparison, not independent print collation or assurance against publisher errors.

Production transaction returned bible_sae_complete_repaired /764 /764. An
independent public API read-back exactly matches every expected full row. Biblia
applied the same correction and31 Python tests pass, including chained exact
original gzip reconstruction. Full DB backups remain private, with client ACL
revoked. Source bytes, per-chapter hashes and decisions are preserved.

The corresponding cache release covers643 SAE chapters, including prior repairs.
Local3181 cache assertions and existing output fitting test pass. Web deployment
and live UI checks remain pending. Overall12-translation audit remains incomplete.


## KJV independently confirmed damage batch ·2026-10-14

Pinned CrossWire1769 official OSIS commitd490be7e provides a second complete
31102-row comparison. Six unambiguous damages agree with both curated sources:
EXO23:17, DEU19:14, JON1:15/4:11, GAL2:20 and HEB12:24. Existing American
spellings and other punctuation remain; do not silently substitute another KJV
printing. Official references can disagree and contain errors themselves.

Guarded SQL passed exact backup, rollback, replay, drift and ACL tests. Production
full-row read-back matches all6 corrected rows; Biblia applied identical updates
with a reconstructible original package.31 Python tests pass. The overall KJV
printing/orthographic comparison remains incomplete. New cache release retains
all prior KRV, SAE, GAE, COG and Easy scopes; only the six new KJV chapters join.


## COG regular chapter original-edition batch ·2026-10-14

Original COG selected-option identity and exact address equality were checked
for every eligible chapter.1125 chapters /29126 rows are completely collated
with publisher electronic text.8103 remaining full-verse textual/punctuation
restorations applied to production; independent full-row read-back matches all
8103 expected rows. Biblia applied the identical batch;35 Python tests pass,
including exact reconstruction through every earlier correction stage.

64 structural chapters are quarantined: combined ranges, split parts, cross-chapter
display relocations, absence markers and Joel/Malachi original numbering. A new
address-aware parser preserves41:6 as chapter41 verse6, separately records split
parts, and retains all1189 original-edition source pages (including Joel4). Earlier
numeric-only candidate reports stay historical and must not approve structural
corrections.46 non-final parser tails were checked as editorial headings; no
canonical continuation was dropped in the eligible chapters; final tails are empty.

Full originals and source bytes remain private. No COGNEW wording substituted,
no Bible/worship rows deleted. Cache renewal retains all earlier verified scopes
and COG GEN1 override. Overall twelve-translation audit is incomplete.


## Canonical KJV baseline replacement · 2026-10-15

User explicitly authorized retiring the uncertain XML baseline when a trustworthy
identified edition is acquired. This supersedes the prior same-printing hold for
KJV replacement only; differences are not all classified as transcription errors.
Pinned CrossWire KJV3.1 repository revision d490be7e34762deb2c76cb2c1306d4808e27890d
(1769 Oxford-derived curated electronic edition) supplies all66 books /1189
chapters /31102 verse bodies, plus138 canonical Psalm/acrostic headings.
Study notes/Strong's/morphology stay outside verse bodies; exact source XML and
config are archived. This is not a guaranteed facsimile of an original printing.

Production transaction preserves ALL31102 original rows and the complete
translation record privately. Independent public-API read-back matches all31102
expected rows and edition metadata exactly. Stable UUIDs/addresses and personal
annotations remain unchanged. Biblia installs identical text and source metadata;
the prior XML-derived package and all earlier receipts remain recoverable.

Local PostgreSQL18.4 verified full backup, transaction rollback, source drift,
replay, future-edit protection and client backup ACL. Biblia37 Python (system3.9
gzip environment) /46 Node tests pass. The6015-check cache release refreshes
all1189 KJV chapters and retains earlier repair scopes. Deployment and live UI
verification are recorded separately in docs/bible-canonical-sources-20261015.json.
Other translations remain separately reviewed; no all-editions error-free claim.


## Canonical SAE source adoption ·2026-10-15

User authorized trustworthy identified source replacement, not continued repair
of an uncertain XML baseline. Entire SAE publisher electronic corpus (original
1993 translation identity, not SAENEW2001; physical printing unspecified) now
provides66 books /1189 chapters /31102 reader rows. All chapter source bytes and
hashes are archived. The address/outer-span parser preserves canonical text
through malformed font closures; all31082 numbered source rows match prior
publisher-body extraction.2568 heading-bearing verses and26 outside speaker
labels are retained, inline speaker/absence notices follow publisher display.
Six covered markers remain inactive in the operational DB;14 absence markers
are explicit. Existing inactive corrupt1SA14:53 stays inactive; no rows deleted.

Production exact read-back verifies all31103 stored rows, including inactive
records, and the entire translation metadata record. Biblia installs the same
source-derived package. Full temporary new-batch originals remain pending
operational QA/retirement. KJV previous local originals were explicitly retired
and receipts compacted; historical reconstruction fixtures are deliberately
retired, while full current-source conformance remains tested.

Biblia37 Python /46 Node tests pass; PostgreSQL18.4 verified whole replacement
backup/rollback/replay/drift/source metadata/client ACL.7107 cache checks pass.
Cache release refreshes all1189 SAE chapters and preserves earlier source/repair
scopes. Live deployment and reading/search/output verification are separate.
See docs/bible-canonical-sources-20261015.json for source metadata and limits.


## Canonical GAE source adoption ·2026-10-15

Full publisher GAE electronic source now supplies all66 books /1189 chapters.
Exact physical printing unspecified; original translation first published1998.
All31088 numbered publisher rows are parsed without font-tail clipping;2429
heading-bearing reader rows are preserved. Twelve explicit covered UI markers
are derived from source ranges and become inactive in the operational DB; the
ACT24:7 absence notice is explicitly grounded in the source. Existing DEU6:18–19
range and earlier1CH21–22 address correction remain; stable verse IDs and notes
are preserved. All31101 stored rows and the complete translation record match
independent production read-back. No source verse body falls back to old XML.

PostgreSQL18.4 tested whole replacement/source metadata backup, rollback, drift,
replay, future edits and client ACL. New cache scope covers all1189 GAE andSAE
chapters, all1189 KJV chapters, and earlier verified scopes (9481 checks).
Production deploy and operational QA remain separately recorded.

KJV obsolete local originals and both private KJV backup tables were permanently
retired after explicit user cleanup and action-time DB confirmation. Compact
hashes/addresses/source identity remain; old reconstruction is deliberately
unsupported. Current pinned-source conformance stays checked.

## COG supplemental texts ·2026-10-16

User authorized matching additional-book reading/output support and direct DB
application. Production now contains9 supplemental COG catalog items/4389 rows,
with all66 original book records and all other translation fields unchanged.
Exact readback matches the source-derived plan. This is an additive supplement,
not certification/replacement of the still-partial COG66-book baseline. COGNEW
was separately collected and remains uninstalled. Source inventory/version and
empty Sirach preface are explicit; no old XML fallback.

Direct SQL Editor execution resolved its query-size limit using checksum-verified
Unicode LZW transport and reconciled the actual legacy18-column book schema,
including NOT NULL division and unique sort order. Real PostgreSQL18.4 validates
full decode/import/rollback, incomplete/tampered upload, drift, replay and private
ACL. Supabase execution enabled RLS on the private staging/metadata-backup table.
Initial failed attempts rolled back fully; no partial public corpus was installed.

Local UI supports edition-aware taxonomy, Esther/Daniel addition links, literal
chapter labels, original verse labels/order and output payload metadata. Scoped
cache refresh covers151 added chapters. Web deployment remains a separate
checkpoint. See docs/bible-supplements-contract-20261016.md and
bible-supplement-readback-20261016.json.


## Authoritative-only Bible library ·2026-10-16

User authorized retiring the old bundle from active loading and using identified
publisher/electronic witnesses. Production exact readback verifies102031 new
COG/COGNEW/SAENEW source-native segments,8 active editions and8 reversible
retirements. The five previously adopted editions retain their records; no old
verse, note or service rows are rewritten. Biblia exposes only source-derived
packages. Explicit retired service editions never silently fallback. See
`docs/bible-authoritative-library-20261016.md` and readback receipt. Web deployment
and browser checks are recorded separately; CEV remains withheld pending154
HTML/number-position investigations.


## Legacy payload purge ·2026-10-16

User explicitly requested a chat-only account of the old bundle and removal of
its remnants. The original archive, whole legacy JSON/XML-derived corpora,
rollback copies, old whole-body receipts and obsolete replay/import tools are
permanently removed locally. Historical sections above describe past states:
original-corpus reconstruction and old backup dependencies no longer apply.
Compact source/hash receipts and reviewed encyclopedia excerpts retain their
named witness and review scope; they do not certify the current publisher text.
All eight official runtime package hashes are unchanged. Publisher HTML and
the separately authoritative CrossWire OSIS source remain valid source evidence.
No personal notes, bookmarks, service documents or lyrics were modified.

Production retains eight inactive legacy/partial editions,253140 verse rows.
Guarded deletion SQL and synthetic PostgreSQL rollback/replay/drift/FK/trigger
tests pass; production permanent deletion is PENDING action-time confirmation.
Do not report those rows or private production backups as deleted. Mindex
clears only reproducible scripture/catalogue caches once; personal storage stays.
See Biblia/reports/legacy-payload-purge-20261016.json and
Mindex/migrations/2026-10-16-bible-legacy-purge.sql.


## Edition history display ·2026-10-16

User authorized operational deployment of the reviewed edition/year display.
A compact disclosure separates documented publication/revision history, the
installed electronic witness, acquisition date and unconfirmed physical printing.
Current eight Bible bodies/metadata and user/service records are unchanged.
NIV2011 and ESV2025 are requested additions, not installed or falsely selectable.
Official API application/access is pending; never expose provider keys in the
frontend or mirror API corpora without the applicable permission. Mindex target
is10 editions including NIV/ESV; Biblia's verified collection remains uncapped.


## Official ASV addition ·2026-10-16

User requested ASV in Mindex in addition to Biblia. Current active operational
catalogue is9, with288645 stored official rows; no edition was displaced.
ASV1901 eBible electronic source supplies66books/1189chapters/31102 numbered
segments, including16 source-authorized empty bodies with separate footnotes.
All native labels/order/bodies/headings agree across official USFM and USFX
exports using independent extractors. This is two-format consistency of one
electronic witness, not independent print certification. No KJV fallback fills
ASV's empty numbered markers. Source hashes and exact full-row readback receipt
are retained; the previous8 editions and personal/service data are unchanged.

DB: guarded additive transaction applied; independent public API readback matches
all31102 full rows and complete translation metadata. Local PostgreSQL18.4
confirmed compressed transport restoration, rollback, replay, future-edit guard
and exact preservation of257543 pre-existing fixture rows. Private transport
parts remain in mindex_maintenance.asv_transport_20261016 pending disposal; this
is new-source staging, not an old-body backup.

UX: source footnotes render separately from copy/output bodies. One-time renewal
targets only the reproducible translation catalogue cache, preserving current
chapter caches, notes and service records. ASV source/year information is added.
Local read/search/copy and source display pass. Deployment status is recorded in
docs/bible-asv-deployment-20261016.json. WEB is Biblia-only. NIV/ESV API access
remains pending accounts/licensed access; this addition does not activate them.

## Compact runtime/presenter fonts deployed · 2026-10-17

Deployed a conservative generated app runtime and common-glyph presenter faces;
source/full fonts remain intact. See docs/code-organization.md for regeneration
and freshness fallback. Local hash, exact glyph, cache, save, startup recovery,
preview fit and output checks pass locally and on the public deployment; exact
verification is recorded in HANDOFF.md. No production worship data was changed.

### Children version audio - 2026-10-17

User-approved audio_set schema and38-song import committed in production DB.
28 existing versions/lyrics preserved;10 children audio versions added, including
one new song.30 automatic sets and8 disabled review drafts.
All38 Storage files re-downloaded and SHA-256 matched (229,417,423bytes).
Private evidence: original checkout output/elem-audio-refresh/version-linkage/.
Chromium/WebKit rendered38 complete sets and checked cues/fingerprints/four
inactive modes; latest live-output/replay regression passes. Deployment pending
required Linux gate and production-byte verification.


## Controller rhythm and button feedback ·2026-10-17

Shared utility buttons now have transparent rest/visible field hover, with10px
text inset and5px icon gaps. Primary hover retains its intent with an inset ring.
Live scripture removes excess checkbox-row centering space and uses20px heading,
10px spacing and35px field; controller toolbar heights align at35px.
Offline Chromium/WebKit checks cover both themes, narrow composer, button hover,
text contrast and keyboard focus; shared editor surfaces and praise row layouts
are checked separately. Output/print/data are untouched. See design-system.md.


## Worship disclosure feedback ·2026-10-18

Authoring panel and per-item settings summaries now share visible field hover
and2px inset keyboard focus. Settings metadata drops invisible pill backgrounds
and padding, retaining5px text gaps. Offline real-editor smoke covers both themes,
Chromium/WebKit,1440/760/640px, Enter/Space, hover/focus and bounds. No output,
print, persistence or operational-data changes.

## Independent worship photo timing · 2026-10-18

Prepared in an isolated branch: absolute photo cues in worship audioTiming.photos,
separate from stored lyric starts and fingerprints. Projection merges events while
preserving lyric display times, blank/photo-only rendering and manual-sync release.
User assets and production application are pending; local validation is distinct
from Linux CI, deployment, and actual-photo full playback.

Local validation:16 unit +17 smoke entry points passed; additional 21-photo/19-lyric
clock sampling passed. Production deployment and actual-user-photo playback remain pending.


## Fresh output after explicit stop ·2026-10-18

Stop clears prior selection/PPT progress and resets to preparation; newly selected
slides still launch explicitly. Pending start-at-slide requests cannot reopen
a stopped output. No music-policy or operational-data change. Offline popup
smoke covers both engines, actual close/reopen and delayed launch cancellation.


## Output session isolation ·2026-10-18

Native output-window close now uses the explicit stop/reset path. Transient
disconnect preserves the Window and position; reload can reattach. New output
sessions reject old control/heartbeat/disconnect/draft/close messages. See the
worship presenter decision log and smoke_output_session_isolation.py.

## 2026-10-18 — 어린이 제목 P 재생과 예배 입력 정리

- 송출 중 어린이 음원 제목에서 P (한글 배열 KeyP 포함)로 기존 자동 넘김 재생 경로를 호출한다. 컨트롤러와 출력 창 모두 지원하며 오디오는 컨트롤러에서만 재생한다.
- 입력창·대화상자·IME 조합·수정키·키 반복은 제외한다. 이미 재생/준비 중이면 재시작하지 않는다. 출력 창 요청은 현재 예배·슬라이드 인덱스·타이밍 그룹이 일치해야 한다.
- 예배 편집의 어린이 입력 영역은 반복 설명/음원 관리 제목을 없애고 미리 듣기·파일명·P 안내·타이밍 작업을 한 줄에 배치한다. 좁은 화면에서는 줄바꿈한다. 타이밍 편집 대화상자와 DB 저장 계약은 유지한다.

## 2026-10-18 — 자동 넘김 복귀와 박자 맞춤 편집

- 어린이 음원 송출에서 R 또는 음원 위치 아래 `자동 넘김 복귀 · R`로 수동 전환 때문에 해제된 자동 넘김을 복구한다. 현재 음원 시각의 가사/간주로 맞추며 audio.load/play/seek 없이 이어 간다. 전주 중에는 동일 구간의 제목으로 복귀한다.
- 현재 송출 예배·음원·타이밍 그룹만 허용한다. 다른 예배/음원, 정지/준비 중, 안전 빈 화면, 실시간 성경 송출, 입력/대화상자/IME/수정키/키 반복에서는 복귀하지 않는다. 삽입 미디어 경계와 최신 출력 세션 검증을 유지한다.
- 음원·타이밍 편집창에 박자 분석, BPM(40–240)과 기준 박 수동 지정, 새 기록의 박자 맞춤, 각 장 ±0.2초 조정을 제공한다. 직접 입력/미세 조정/기존 저장 시각/사진 별도 시각은 자동으로 박에 붙이지 않는다. 가사 1초 선행 표시는 기존 송출 단계에서 한 번만 적용한다.
- 분석은 사용자가 요청할 때 이 기기에서 오디오를 8kHz로 디코딩하고 Worker에서 10ms 간격의 spectral flux·자기상관·전체 구간의 위상 일관성을 확인한다. 대략 60–190 BPM 후보를 찾으며, 무음·불규칙 박자·템포 변화·확신이 낮은 결과에서는 중단한다. 주기와 위상을 곡 전체에 맞춰 미세 탐색하여 정수 BPM 반올림 누적 오차를 피한다.
- 결과는 음악적 정답/가사 시작 시각이 아닌 편집 보조 후보다. 분석 후에도 맞춤은 꺼져 있으며 사용자가 확인해 켠다. 기준 박은 듣고 수동 조정할 수 있다. 분석은 100MB·10분 이하로 제한한다. 음원 교체/대화상자 닫기/수동 기준 편집 이후의 오래된 분석 응답은 적용하지 않는다.
- 박자 설정은 현재 편집 세션의 보조값이며 저장 버튼으로 기록된 시각만 기존 version audio_set/예배 audioTiming 경로에 저장한다. 운영 38곡을 자동 수정하거나 별도 DB/Notion을 만들지 않는다. 원본 음원·가사·폼·사진과 CAS/atomic 저장 규칙을 유지한다.

## Fullscreen close stabilization · 2026-10-18

Browser output stop now waits for pending fullscreen entry/exit before closing;
duplicate requests coalesce. Timing/data and desktop close remain unchanged.
See presenter decisions and test_output_fullscreen_close.cjs. Local rapid-stop
and session-isolation browser checks pass; deployment is verified separately.


## Department assignee linkage · 2026-10-18

Four calendar prayer fields now share atomic saves with children/youth/young-adult
worship elements. Teacher honorific is 교사. See worship-data-contract.md for
field scope, retry/conflict behavior and duplicate-service restrictions.
Production verification and deployment receipts are recorded separately.

## Praise and bulletin realtime · 2026-10-18

Saved Praise records and bulletin/template revisions now share the existing
cross-device Broadcast transport. Detached reads protect local drafts, playback,
output, printing and input races; the current visible record is reconciled on
wake/reconnect and every minute. See `docs/content-realtime.md` for scope and limits.

## Calendar fields and worship-list realtime · 2026-10-18

All editable calendar fields now update in place. Confirmed worship create/delete
receipts refresh list membership without replacing open editors or aggregates.
See `docs/operations-realtime.md` for guards, retained open deletions and recovery.

## Common settings/reference realtime · 2026-10-18

`docs/content-realtime.md` extends the shared transport to saved service type
settings and reference links. Detached reads preserve drafts, open documents,
playback and scroll. No schema changes or automatic worship rewrites.

## Service summaries and archive realtime · 2026-10-18

See docs/operations-realtime.md. List summaries refresh without replacing open
editors or full documents; archive cards use revision scans and changed-only
reads, retaining leader drafts and rejecting mid-read saves.

## Saved scripture realtime · 2026-10-18

Saved excerpts now share guarded content invalidations and visible-screen
recovery. Bible corpus/chapter caches and existing worship documents stay separate.
See docs/content-realtime.md and tests/smoke_scripture_live.py.


## Realtime scheduling latency · 2026-10-19

Shared scheduler coalesces at80ms and advances deferred reads after focus/media/
dialog exit, retaining all guards and15s failure backoff. No faster recovery polling.
See docs/content-realtime.md and tests/test_live_refresh_scheduler.cjs.


2026-10-22 작업 중: 원격 코드 v3는 숫자 6자리 서버 claim 방식으로 구현. `migrations/2026-10-22-remote-pin.sql` 운영 DB 적용 성공. v3 클라이언트 배포 검증 진행 중. PostgreSQL 18.4 격리 검증(권한/동시 claim/만료/횟수 제한), Chromium/WebKit UI·실제 adapter 검증 통과. 서버 적용 후 전체 GitHub gate 및 배포 검증 필요.


## 2026-10-22 찬송가 새171–190·연결 통일16판본 검증 대기분

36판본 신규 본절 기록, 전체 구간34판본 확인. 새184·통173 후렴 박 경계는 보류(본절8/아멘2 확인). 새175·통162 본절8.25, 새185·통179 본절·후렴15로 인쇄 악보의 길이를 보존. 누적 본절283/전체1203, 전체 구간279·부분4·자유박자3·수치 미확인917·교차 보류6. 후보 표시286. 가사5419단위 해시·블록·근거 검사 및 Chromium/WebKit36카드·재열기·286 metadata PASS. 운영 쓰기0, 후보 주입 검사이며 미배포. 이전151–170 배치와 함께 배포 대기; 다음191–210. 곡 연결·가사·송폼·메들리·타이밍·예배 불변. 상세 docs/hymn-musical-structure.md 및 docs/hymn-measures-171-190-review-20261022.json.


## 2026-10-22 새191–230·연결 통일31판본 검증 / 미배포

71판본 대조: 신규 수치66, 기존 재확인2, 자유박자1(새230), 보류2(새220·통278). 본절 누적349/1203, 전체 구간345·부분4·자유박자4·수치 미확인850·교차 보류8. 후보 표시353. 가사5419단위 해시·블록·근거 검사, 범위외/보호필드 불변 및 Chromium/WebKit71카드·재열기·353 metadata PASS. 운영 쓰기0; 후보 주입 검사이며 배포·저장 검증 아님. 기존 가사·곡 연결·송폼·메들리·음원 타이밍·실제 예배 미수정. push/main통합/배포 보류 유지. 다음 새231–250 및 연결 통일판. 상세 docs/hymn-measures-191-230-review-20261022.json 및 docs/hymn-musical-structure.md. 격리 작업본 /tmp/mindex-hymn-measures.


## 2026-10-22 새231–250·연결 통일14판본 검토 / 미배포

34판본 중18판본 마디 확정,16판본 경계 박/성부 귀속 추가 대조 보류. 이번 범위 전체 완료 아님. 새244 본절11.5·후렴4.5, 새247 본절17·아멘1. 누적 본절367/1203, 전체 구간363·부분4·자유박자4·수치 미확인832·교차 보류24. 후보 표시371. 5419단위 해시/블록/근거 및 보존 검사, Chromium/WebKit34카드·재열기·후보371 일치 PASS. 운영 쓰기0, 후보 주입 검사이며 배포/저장 검증 아님. 가사·곡 연결·송폼·메들리·음원 타이밍·실제 예배 미수정. push/main통합/배포 계속 보류. 다음 순차 새251–270, 남은 보류 별도 추적. 상세 docs/hymn-measures-231-250-review-20261022.json 및 docs/hymn-musical-structure.md. 격리 작업본 /tmp/mindex-hymn-measures.


## 2026-10-22 새231–250 보류 해소 / 미배포

직전 보류8쌍16판본의 마디 기록·검증 완료. 상세 docs/hymn-measures-231-250-deferrals-20261022.json 및 docs/hymn-musical-structure.md의 최신 절. 누적 본절383/1203(전체 구간379·부분4), 자유박자4, 수치 미확인816, 이전 교차 보류8. 후보387. 5419단위 보존 및 Chromium/WebKit16카드·재열기 PASS. 운영 읽기+후보 주입 검사, 배포/저장 검증 아님. 운영 쓰기0, 기존 가사·연결·송폼·메들리·타이밍·예배 불변. push/main통합/배포 보류 유지. 새231–250 보류0이나 전곡 완료 아님. 이전 보류 새160/통150·새162/통151·새184/통173·새220/통278 별도, 순차 범위는 새251장부터.


## 2026-10-22 찬송가 보류8·새251–290 검증 완료 / 배포 보류

이전 보류8판본 해소 및 새251–290/연결 통일36판본 대조, 총84판본 마디 기록. 누적 전체 구간463·자유박자4·미확인736, 부분0·보류0, 후보 표시467. 전곡 완료 아님. 다음 새291부터 연결판 대조. 5419단위 가사 해시·블록/근거 검사 및 보호 필드 불변 PASS. Chromium/WebKit84카드·재열기/467 metadata PASS(운영 읽기+로컬 후보, 쓰기0). 가사·곡 연결·송폼·메들리·음원 타이밍·실제 예배 보존. push/통합/배포 없음, 배포는 모아서 진행. 상세 docs/hymn-measures-251-290-review-20261022.json 및 docs/hymn-musical-structure.md 마지막 절.


## 2026-10-23 찬송가 새291–330·연결판 검증 / 배포 보류

73판본 검토: 확정69(신규67·기존 새312/통341 재확인2), 보류4(새293/통414, 새298/통35; 붙임줄·후렴 경계 음가 추가 대조). 누적 전체 구간530·자유박자4·미확인669(보류4 포함), 후보534. 전곡 완료 아님. 다음 새331부터 연결판 및 별도 보류4. 5419가사 단위 해시/블록/악보 근거, 보호 필드 불변, Chromium/WebKit73카드·재열기/534 metadata PASS. 운영 읽기+로컬 후보이며 쓰기0, 배포/실제 저장 검증 아님. 기존 가사·곡 연결·송폼·메들리·음원 타이밍·예배 불변. push/통합/배포 없이 계속 모음. 상세 docs/hymn-measures-291-330-review-20261023.json 및 docs/hymn-musical-structure.md 마지막 절. 격리 브랜치 /tmp/mindex-hymn-measures.


## 2026-10-23 찬송가 새331–350·연결판 검증 / 배포 보류

36판본 검토, 확정34(신규30·기존 재확인4), 보류2(새349·통387 음가/블록 배분). 새335 확대 대조로 후렴2+4+2 확정. 누적 전체 구간560·자유박자4·미확인639(보류6 포함), 후보564. 다음 새351부터 연결판; 전체 완료 아님. 5419단위 불변/악보 근거·집계, Chromium/WebKit36카드·재열기/564 metadata PASS. 운영 읽기+로컬 후보, 쓰기0. 가사·곡 연결·송폼·메들리·음원 타이밍·실제 예배 보존. 배포는 모음. 상세 docs/hymn-measures-331-350-review-20261023.json 및 docs/hymn-musical-structure.md. 격리 브랜치 /tmp/mindex-hymn-measures.


## 2026-10-23 찬송가 새351–370·연결판 검증 / 배포 보류

39판본 검토, 신규확정35·보류4(새358/통400·새360/통402 성부/경계 음가 추가 대조). 새354/통394 본절11, 새355/통386 본절14, 새361/통480 후렴 시작 위치 차이 보존, 새367 변박 구간 기록. 누적 전체 구간595·자유박자4·미확인604(보류10 포함), 후보599. 다음 새371부터 연결판; 전체 완료 아님. 5419단위 불변/악보 근거·집계, Chromium/WebKit39카드·재열기/599 metadata PASS. 운영 읽기+로컬 후보, 쓰기0. 가사·곡 연결·송폼·메들리·음원 타이밍·실제 예배 보존. 배포는 모음. 상세 docs/hymn-measures-351-370-review-20261023.json 및 docs/hymn-musical-structure.md. 격리 브랜치 /tmp/mindex-hymn-measures.


## 2026-10-23 남은 찬송가 전체 범위 대조 / 미배포

새371–645·연결 통일판·통일 단독판·이전 보류를 포함한610판본을 검토했다. 수치 기록559(신규555·기존4 재확인), 낭송형 신규2(새634/통70), 기존 낭송형2 유지, 수치 보류47. 누적1203판본 = 전체 구간 수치1150 + 낭송형6 + 보류47. 부분 기록0, 후보 runtime1156. **전곡 수치 검증 완료는 아니며 남은47판본의 근거별 재대조가 필요하다.**

보류는 가사 오류가 아니라 변박·못갖춘·겹친 성부와 실제 저장 블록 경계의 마디 배분 미확정이다. 임의4/8마디를 넣지 않았다. 각 판본의 구체적 이유와 악보 경로·해시는 증빙에 있다. Coda만 있는 통551/553/556의 본절0은 본절이 없는 구조를 뜻하며 미확인값을0으로 채운 것이 아니다.

5419단위 가사 해시·블록 수·마디 합·원본 악보 해시, 보호 필드·범위 밖 기록 불변, 두 작업 경로 일치, 집계 검증 PASS. Chromium/WebKit 마디 필드 버전 전환·변경 감지 회귀검사 PASS. 운영 읽기+로컬 후보로 전체610카드·재열기와1156 metadata를 검사했다. 운영 쓰기·실제 예배 변경 없음. 로컬 검증은 배포 인증이 아니다. 기존 요청대로 push·통합·배포를 모아서 진행한다.

상세: docs/hymn-measures-remaining-review-20261023.json. 개인 증거: backups/20261023-hymn-remaining/. 이전 날짜별 집계는 당시 값이며 최신 집계는 이 기록을 따른다.


## 2026-10-23 보류47판본 재대조 / 미배포

기존 보류47판본의 악보를 다시 확인하고27판본의 마디 수를 기록했다.20판본은 수치 보류를 유지하며 경계·음가 또는 절별 종지 차이를 구체적으로 남겼다. 누적1203 = 수치1177 + 낭송형6 + 보류20. 후보runtime1183, 부분0. **전곡 수치 확정 완료 아님.**

새358/통400은 동시 반주를 별도 박으로 더하지 않아 본절8·후렴8. 새379/통429는 본절16을 새8.5+7.5/통4+4.5+7.5로 기록. 새391/통446 후렴10을 새4+6/통4+4+2로 대응. 새413/통470은 본절13.75·후렴8.25의 공유 마디를 나눴다. 새443은4+4+6, 새467은 본절7+7·후렴8·아멘2, 새617은8+8+4, 새633은 본절7.5·아멘1.5. 통22는5+5+5·아멘1, 통33은 본절4+2+4+2·후렴4·아멘2, 통546은2.25+3.75.

보류 새293·349·360·371·472·482·620·622·635·638와 통37·49·63·72·387·402·414·419·530·550. 새620은1·2절/3절의 대체 종지가 있어 단일 후렴 수치로 일괄 확정하지 않는다. 새638/통550은 성부별 아멘과 기존 블록 대응 미확정. 통72 이전 보류 설명의 신실로하시리다는 잘못된 구절 인용이라 십일조바칩니다로 바로잡았다(실제 가사는 수정하지 않음). 나머지 세부 근거는 receipt의 reviewNote.

5419단위 가사 해시·블록 수·수치 합·악보 해시, 이전 보류47 외 기록 불변과 모든 보호 필드 불변, 두 경로 대장 일치, 집계·diff PASS. Chromium/WebKit 각각47카드·재열기·1183 metadata PASS. 운영 읽기+로컬 후보 검증이며 쓰기0; 실제 저장/배포 검증이 아니다. 가사·곡 연결·송폼·메들리·음원 타이밍·실제 예배 그대로. push·통합·배포는 계속 모음.

증빙: docs/hymn-measures-deferrals-recheck-20261023.json. 개인 원본/검사: backups/20261023-hymn-deferrals/. 이전 기록은 해당 시점의 집계이며 최신값은 이 기록을 따른다.


## 2026-10-23 최종20판본 재대조 / 미배포

기존 보류20판본 전체를 다시 대조하여17판본의 마디 기록을 추가했다. 누적1203판본 = 수치1194 + 낭송형6 + 보류3. 후보runtime1200, 부분0. **전체 수치 확정 완료는 아니며, 보류는 아래3판본만 남는다.**

추가 기록: 새293·349·360·371·472·482·622·635 / 통37·49·63·72·387·402·414·419·530. 못갖춘마디와 종지 음가를 분수로 배분했고, 동시 성부 응답을 별도 마디로 중복 합산하지 않았다. 변박은 각 박자 구간의 마디 수이며 재생 시간 환산값이 아니다. 기존 블록은 재분할하지 않았다.

남은 항목과 필요한 해결 방식:
- 새620: 1·2절과3절 후렴 종지가 분기한다. 단일 후렴 수치 대신 절별 대체 종지 정보를 표현할 공통 데이터 규칙을 먼저 정해야 한다. 현재 단일 배열에 임의의 한 종지를 대표값으로 넣지 않았다.
- 새638·통550: 성부별 아멘 진입이 겹치며 현재 가사 블록과 일대일 대응이 확정되지 않는다. 기준 성부/블록 대응을 명시하는 검토가 필요하다. 기존 아멘 횟수·가사·송폼은 그대로 두었다.

5419단위 가사 해시·블록 수·수치 합·악보 해시 PASS. 이번20 외 기록 불변, 모든 보호 필드 불변, 두 경로 대장 일치, 집계·diff PASS. Chromium/WebKit 각각20카드·재열기·1200 metadata PASS. 운영 읽기+로컬 후보 주입 검증이며 쓰기0; 실제 배포 검증이 아니다. 가사·곡 연결·송폼·메들리·음원 타이밍·실제 예배 변경 없음. push·통합·배포는 계속 모아둔다.

증빙: docs/hymn-measures-final20-review-20261023.json. 개인 근거: backups/20261023-hymn-final20/. 이전 기록은 당시 집계이며 최신값은 이 기록을 따른다.


## 2026-10-23 출력 한 장 기준으로 전환 / 적용·배포 대기

사용자 정정: 정밀한 음가 계산을 중단한다. 송폼/독립 아멘 경계를 유지하며 같은 곡의 슬라이드 분량을 대략 맞추고, 연결 새·통일판도 함께 정리한다. 긴 글은 같은 슬라이드 내 두 줄 배치 또는 자연스러운 구절에서 더 짧은 장으로 나눈다.

수정 후보293판본·1123가사 단위. 연결247곡을 함께 확인했고, 같은 가사의 대응 단위524개는 화면 경계를 맞췄다. 긴 한 줄71단위를 두 줄로 배치. 새622 본절3개는 실제 네 줄 넘침을 발견해2줄씩 별도 슬라이드(약5/4마디)로 분리. Coda/Amen·문구·ID·종류·순서 보존. 새/통일 문구 차이를 덮어쓰지 않는다.

Chromium/WebKit 각각293판본·기존 예배참조141개 출력 내용/순서 보존 PASS. 고유 슬라이드3201개×1920/1280/960 너비=각9603회 렌더, 넘침0. 기존9테이블에서 예정한 가사 줄/장 나눔 외 변화 없음. 운영 쓰기0. 마디 표시 코드는 절 총합/소수 대신 슬라이드당 정수 근사치와 독립 아멘 표기로 수정.

**후보를 만든 것이며 운영 DB에는 아직 미적용, 배포도 하지 않았다.** 현재 공개 대장/runtime은 운영 가사 해시와의 연결을 유지하도록 그대로 두었다. 정수·새 경계 대장은 private candidate-ledger.json에 준비. 적용 시 최신 스냅샷 재확인→내용 CAS와 lyric signature 갱신→정확한 readback→대장/집계/runtime 반영→기존 필수 gate/묶음 배포 순서. 운영에 쓰기 전에 가사 동시 변경과 타이밍 재확인 필수. 실제 예배는 수정하지 않는다.

자료: backups/20261023-hymn-slide-balance/{plan,expected,candidate-ledger,visual-preflight}.json 및 read/apply/read_after/finalize_metadata.py. 검증용 개인 자료는 공개 저장소에 올리지 않는다. 공개 요약: docs/hymn-slide-balance-staged-20261023.json.

## 2026-10-23 전곡 슬라이드 분량·새/통일 대응 검증 / 적용·배포 대기

이 기록은 이전293판본·1123단위 후보를 대체한다. 새645+통일558 = 전체1203판본,722곡군(연결 새/통일481곡군)을 대상으로 기존 악보 근거의 근사치와 실제 출력 구절을 비교했다. 최종 수정 후보440판본·1623가사 단위. 동일 가사의 대응 슬라이드 경계 불일치0. 긴 줄은 괄호 구절을 자르지 않고 두 줄로 배치하며, 필요한 부분만 기존 악구에서 슬라이드를 나눈다. 가사 단어·띄어쓰기 경계는 보존하고 줄/빈 줄만 바꾼다.

판본 고유 차이는 강제로 맞추지 않는다: 새125/통125의 추가 아멘, 새163/통160의 도입 할렐루야, 새361/통480의 본절·후렴 구분, 새385/통435의 구절 어순. 새163·166의 첫 절 전용 도입 규칙이 의존하는 줄 경계도 보존했다. Coda592단위와 아멘만 있는602단위(두 집합 중복 포함)는 원문/경계 그대로다. ‘이 세상은 내 집 아니네’의 모든 버전과 사용자 지정 `-의`/빈 줄은 변경하지 않았다.

Chromium/WebKit 각각 전체1203판본과 기존 예배 참조350개의 출력 문구·송폼 순서 검증 PASS. 고유 가사 슬라이드9738개×3해상도(1920×1080,1280×720,960×540), 엔진당29214회 검사에서 화면 넘침0. 검사 중 발견한 새166 도입 반복 및 새645/통558 아멘 분할 후보는 수정 후 전곡 재검사했다. 모든9테이블에서 계획한 unit.text 줄바꿈 외 변경0; ID·종류·순서·곡 연결·송폼·메들리·음원 타이밍·실제 예배는 그대로다. 이는 운영 렌더러를 사용한 메모리 내 후보 검사이며 실제 예배 저장이나 물리 송출 검사가 아니다. 전곡 인쇄 악보를 이번에 새로 육안 대조했다는 뜻도 아니다.

**운영 DB 쓰기0, push/배포 없음.** 공개 대장/runtime은 현재 운영 가사와 맞도록 그대로 둔다. 최신 후보는 `backups/20261023-hymn-slide-final/{plan,expected,candidate-ledger,full-layout,invariants}.json`. 이전 slide-balance 폴더의 적용 스크립트를 그대로 실행하지 말 것. 적용 전에 현재 DB 및 다른 기기의 로컬 타이밍 의존성을 재확인하고, 동시 수정 CAS→signature/readback→대장/runtime 갱신→필수 배포 gate→운영 확인 순서를 따른다. 다른 기기 로컬 타이밍은 이번 snapshot만으로 확인 불가하다. 정밀 마디 수 미확정3판본과 낭송형6판본은 숫자를 억지로 만들지 않았으며 전곡 화면 검사에는 포함했다.

공개 증빙: [전곡 슬라이드 후보 검증](docs/hymn-slide-balance-completion-staged-20261023.json). 전곡 출력 비교와 줄바꿈 후보 준비는 완료; 운영 적용·묶음 배포는 대기다.


## 2026-10-23 독립 아멘 유형 통일 / 묶음 적용 대기

독립 아멘14판본(새640–645, 통551–558)은 Lyrics로 통일한다. 이미 Lyrics인11판본은 그대로, 통551·553·556의 curated_unit_type/curated_unit_label 두 필드만 Coda→Lyrics 후보로 준비했다. 가사·줄바꿈·아멘 횟수·원본 source 필드·ID·순서 변경 없음. 일반 찬송가 끝의 Coda589단위는 그대로다.

유형 변경 단독 및 앞선 슬라이드 분량 후보와 합친 경우 모두 Chromium/WebKit 전체1203판본·기존 예배 참조350개 출력 보존 PASS. 세 변경판본의 기본/Coda/Coda-Coda/Coda-Coda-Coda12경우에서 아멘 횟수·슬라이드·경고 동일. 후보5419단위 metadata 종류/해시 일치. 운영 쓰기0, 실제 예배 변경0, 배포 없음.

최신 묶음 후보443판본·1626단위는 backups/20261023-independent-amen/{bundle-plan,bundle-expected,bundle-candidate-ledger}.json. 최신 읽기 결과에 이전 후보를 CAS 대조하여 반영했으며 별도 예배 변경은 보존했다. 이전 slide-final 후보만 단독 적용하지 말 것. 공개 대장/runtime은 실제 DB 적용·readback 때 함께 갱신한다. Main push/Pages 게시 대기 조율도 준수한다.

증빙: docs/independent-amen-types-staged-20261023.json.


## 2026-10-23 고요한 밤 및 전곡 악구 줄바꿈 재검토 / 미적용

이전의 글자 수 중심 줄바꿈과 한 줄 병합 후보를 재검토했다. 새/통109의 본절은 동일 악구 두 줄을 복원하고 구주/왕의 판본 차이와 반복은 유지했다. 전체1203판본·연결481곡군에서 원래 구절 경계, 같은 가사, 대응 절의 음절/단어 경계를 대조했다. 자동 비교만으로 근거가 안 잡힌35구절군을 따로 읽고 어구 중간 절단과 괄호 응답 분리를 고쳤다. 정밀 악보 전수 재대조를 새로 완료했다는 뜻은 아니다.

이전 후보 대비333판본·1184단위 줄 배치 변경. 최신 묶음445판본·1643단위이며 독립 아멘 유형 변경3단위도 포함한다. 통27의2–4절과 통343의4절은 동일한 반복 악구가 다른 슬라이드에 걸쳐 있어4단위의 페이지 사이 구절 경계도 조정했다. 슬라이드 장수, 가사 단어/어절, 반복·아멘 횟수, 송폼 단위/순서, 곡 연결, 메들리, 음원 타이밍, 예배 테이블은 보존한다.

최종 같은 구절 줄바꿈 불일치0, 절별 대응 페이지 한/두 줄 불일치0, 같은 가사의 새/통일 슬라이드 경계 불일치0. Chromium/WebKit 전체1203판본 및 기존 예배 참조350개의 출력 문구/순서 보존과3해상도 넘침0 확인. 고요한 밤·하나님의 크신 사랑·하나님의 나팔 소리의 실제 비교 UI도 로컬 후보로 캡처했다. 운영 쓰기0, 배포 없음.

최신 적용 후보는 backups/20261023-hymn-line-review/{plan,expected,candidate-ledger}.json. 이전 independent-amen 폴더 후보는 이 기록으로 대체한다. 공개 대장/runtime은 운영 적용/readback 전까지 그대로 유지한다. 배포 조율의 main push 대기는 해제됐지만 이번 턴에는 push/배포하지 않았다. 증빙: docs/hymn-line-consistency-staged-20261023.json.


## Song-form source ownership ·2026-10-24

Prepared on codex/form-origin-ownership. Resolve saved item > explicit service
arrangement > metadata > inference (4 > 2 > 1 > 3). Metadata/inference are light
placeholders; service/item values are editable. Linking no longer copies metadata
as manual input, and clearing no longer removes declared rules. Inferred T scope
stays main praise/special songs; public special hymns declare T explicitly.

User-approved operational restoration:34 metadata song sequences and55 legacy
title-bearing item sequences across26 services now contain actual leading T.
Atomic save and independent readback verified every target, unchanged target
versions/units, and protected manual “주님의 임재 앞에서”. Concurrent unrelated
lyric edits were retained. Private full snapshots/requests/receipts are outside
this repository. Historical source comparisons found no additional proven lost
nonempty stored form; ambiguous old values remain rather than guessed cleanup.

Scoped Chromium/WebKit priority/default/title/children-audio save-retry checks,
special-hymn declarations, metadata-only atomic-save regression and runtime hashes
PASS. Full required combined GitHub gate/publication still pending. No release
queue ticket or branch push held by this component; coordinate next batch after
the already-running release, preserving the primary checkout's unrelated work.


## Keynote HTML playback candidate ·2026-10-25

`codex/keynote-html-playback` preserves the original KEY and attaches a verified
Apple 15.4 HTML playback sidecar through the existing atomic element save.
Opaque output/one-player ownership, canonical build/media recovery, controller
thumbnail/page count and browser audible-playback activation are implemented.
Actual 24-slide source and separate 7-scene media/build fixture pass Chromium
and WebKit; offline protocol/import/unit coverage is separate. Required CI,
Pages and actual operational sidecar attachment remain pending. No native
screen-capture candidate or production data change is included in this commit.


## Keynote per-slide cards ·2026-10-26

`codex/keynote-slide-cards` fixes the earlier single-card controller limitation.
Verified sidecar metadata projects each native slide into the common deck cards
without rewriting the original worship attachment. Explicit jumps select native
scene starts; build acknowledgements move the active card without replaying a
jump. One output iframe/media owner, recovery and the last-build handoff remain.
Scoped offline and actual-export evidence is separate from required CI, Pages
and production readback; these final publication steps are still pending.

## Audio presence and one classification owner · 2026-10-28 candidate

User approved retiring the children song classification. The candidate exposes
an audio-present filter only, preserves stored children_audio worship mode and
manual lyric playback, and writes classification only in content.praise_types.
No lyrics, forms, audio, cue times, IDs or explicit version names are migrated.
The two unrelated Maranatha records were unlinked through existing revision CAS;
independent full-record and worship readback verified preservation.

Classification normalization and its single-owner CHECK remain unapplied. Publish
and verify the compatible app first, then regenerate plans from fresh native
records, CAS-save only classification fields and independently compare complete
records/services/sections/elements/import references before CHECK installation.
Private originals/receipts remain outside Git. Scoped unit and Chromium/WebKit
audio/manual/preservation tests pass; complete local and required shared GitHub
gates, Pages and public readback are separate pending checkpoints.

## Song-level list and variant navigation ·2026-10-28 candidate

Confirmed same_song relations now project into one catalog/search row; native
records remain independent and exact worship IDs are preserved. Variant titles
remain searchable, single-member selectors disappear, and native lyrics show
only the selected variant with optional differing title. Version name/output
editing remains in song information. Worship group expansion requires an explicit
variant choice before the existing save path. No production rows are migrated.
Scoped two-engine grouping/search/selection/draft/audio preservation tests pass;
shared gate/publication is pending. See version-name-preservation.md.

## 2026-11-03 ON FIRE 설교 저장 장애 해결 (운영 적용 완료)

사용자 관리자점검·원인수정·제목저장 승인 후 Supabase로그에서 SQLSTATE57014 context가 mindex_state_write_v1의 id_alias_mapping 생성임을 확인. records1659개payload에서previousIds60개를 매복구본쓰기마다 생성하던 병목. private state_id_alias_cache + records insert/update/delete trigger 및 기존mappingAPI의동일결과캐시를 적용. 원예배/곡데이터직접SQL수정없음, anon/authenticated읽기권한0/기존공개mapping권한0. rollback시험·commit시험에서기존alias결과동일/동기화3종PASS, 1MiBguard17.911ms. 기존UIatomic으로 It's NEW/이태엽목사 revision300저장, 독립RPC+공개화면PASS. ID·순서·가사본문·담당·음원영상URL·song/version/reference연결보존. fullsave의Title→T/slotKey/legacy inputMode/emptyasset/sourceTextcanonical재생성은발생해byte동일저장은아님. 증거root output/sermon-save-20261103/verification.json. privatebefore/after원문은/tmp에만보존. 운영소유권반환, BGV에rev300기준CAS재개통지. DB수정은운영적용완료이나 source migration및75a0dedd/5b11285f UI충돌후속은아직Pages미배포이며 e37ec12f와구분한다.

## 2026-11-03 준비된 후속 공동 배포 후보

Root FIFO 2b44bc1569a24875973aad9553eb12b4, branch codex/ready-followups.
동결 구성: inline 충돌 비교/timeout 안내(75a0dedd,5b11285f), 운영 적용된
ID검사cache 소스·검증(bcb04765), 최신코드/테스트 운영규칙(88f5bcd8),
비상모드(b66dadab+f2014f9e), 제목모핑1초(93e593cc), 파일불러오기 안내
간소화(85f69a31). 이전 글꼴 d5fb8140과 통합 후 양엔진 scoped checks,
새 inline 실제충돌 회귀, font cache72cases, runtime/solid/governance PASS.
final gate 이후 범위 추가 금지. 운영 DB 신규쓰기/실재생/송출/인쇄 없음.
필수4shard·동일SHA main/Pages·공개파일/UI 검증 전 완료 보고 금지.
## 1.0.11 패널·송출·접속·창별 테마 후보 · 2026-11-21

1.0.10 공개 SHA `3ed1223c8` 위에서 좌우 패널·상단 버튼 영역을 동일한 260px로 맞추고,
WebKit 송출 stage를 inset/auto-margin 방식으로 중앙 정렬했다. 접속 환경 표기는
`macOS · Chrome`, `macOS · Mindex App`처럼 단순화하고 구형 접두어만 표시에서 제거한다.
테마는 서버나 브라우저 저장소에 쓰지 않고 시작·새로고침 때 OS 설정을 따르며,
직접 바꾼 선택은 현재 창 메모리에만 유지한다. 운영 자료·설정·미저장 입력 쓰기 없음.
버전 파일은 1.0.11(`20261121-internal-1011`)로 준비하며 exact-SHA gate와 공개 확인 전이다.
## 1.0.20 전역 UX/UI·순서 이동 후보 · 2026-11-25

공개 1.0.19 `db45b9fee` 위에 전역 shell control·알림·도움말 표면 규칙과
예배 좌측 순서 이동 single-pass 계산, 자동 송폼의 변형 코러스 보존을 통합한다. 송출 출력·주보 인쇄·운영
예배 자료는 변경하지 않는다. Chromium/WebKit 다크·라이트 320–1440px,
부팅/업데이트 복구, 미저장 입력과 좌측 편집·IME·음원/송출 상태 보존 검사를
통과한 후보이며, 동일 SHA 전체 web/native gate와 공개 readback 전까지
배포 완료로 보고하지 않는다.
## 1.1.0 Morning 준비 후보 · 2026-11-27

공개 1.0.20 `b4cda35a` 위에 전역 UX/UI 정리 `2c1a370b8`, `43ff4576c`,
`0df5f2255`와 청년부 기본 찬양 변경 `5d984852`를 통합한다. 제품 버전은
`1.1.0`, 웹 build ID는 `20261127-morning-110`이다. 기존 예배·자료·설정·
미저장 입력은 재작성하지 않는다.

2026-11-29 이후 새 청년부 예배는 봉헌 `내게 있는 향유 옥합`, 파송
`주의 진리 위해 십자가 군기`를 기본으로 사용하고 송폼은 비워 둔다. 운영 DB
readback에서 파송곡(찬송가 358장, 두 판본)은 확인했지만 봉헌곡은 정확한 제목으로
등록되지 않았다. 1.1.0은 봉헌 기본 제목만 제시하고 곡·판본·가사·송폼 레코드를
추정 생성하지 않는다. 검토된 곡이 나중에 등록되면 이후 새 예배부터 일반 제목 매칭으로
연결한다. release queue ticket은 `d94b4c0eec314d7e91ac2b3e2f18a0bd`, 준비 journal은
`9a3251bd43f24670b738d43756b7d05d`이며 운영 쓰기는 하지 않았다.

## 컨트롤러·프레젠터 연결 보강 후보 · 2026-11-28

출력 창은 재연결 때 현재 controller state를 즉시 요청하고, 응답이 없을 때만
120ms 뒤 저장 snapshot을 복구한다. controller session이 교체된 뒤 늦게 온 구세션
패킷은 전역 issue clock으로 폐기하며 같은 receipt에는 전체 snapshot을 다시 보내지
않는다. Chromium/WebKit transport·receipt recovery·output latency·freeze/refresh와
runtime/SOLID 검사를 통과했다. 운영 예배·송출·설정 쓰기와 공개 배포는 수행하지 않았다.

## 보수적 Presenter 상태 위계 후보 · 2026-11-28

기존 3단 구조·도구 위치·탭·검색·필터·단축키·atomic save를 유지한다. 썸네일
metadata에 실제 화면은 `송출`, 별도 선택은 `선택`으로 구분하고, 항목 저장 옆의
고정 60px 상태 영역은 `미저장 / 저장 중 / 저장됨 / 저장 실패`를 표시한다. 상태
변경은 입력·저장 버튼 위치를 움직이지 않는다. Chromium/WebKit의 light/dark,
520/1200px 저장 geometry와 basic/focus 390–1440px 상태·초안·음원 보존을 통과했다.
운영 쓰기·실제 송출·공개 배포는 수행하지 않았다.

## 1.1.2 섹션 순서·컨트롤 스트로크 후보 · 2026-11-28

청년부 예배를 포함한 모든 예배의 왼쪽 순서 목록에서 섹션 전체를 위·아래로
옮길 수 있다. 이동은 엘리멘트 내용·가사·송폼·음원 타이밍·현재 선택/송출을
바꾸지 않고 구조 dirty만 기록하며, 기존 atomic worship save로만 확정된다.
첫/마지막 경계 버튼은 자리를 유지한 채 비활성화한다. 섹션 이동과 엘리멘트
편집 버튼은 동일한 30px target, 1px neutral stroke, field surface, 2px accent
focus를 사용한다. 제품 버전은 1.1.2, 웹 build ID는
`20261128-stable-112`이다. 이번 주 청년부 운영 예배의 봉헌 위치 변경은
배포 뒤 별도 atomic save와 independent readback으로 적용하며 공개 소스 배포와
구분한다. 기존 자료·설정·미저장 입력은 재작성하지 않는다.

## 1.1.1 Stable 통합 배포 후보 · 2026-11-28

공개 1.1.0 `7aa682e52` 위에 가사 catalog cache·기도회 음원 명칭/전환·폐기된
`배경 없이` 제거 `a8b2c6835`, controller 재연결 ordering `2134b5db0`, 보수적
상태 위계 `910382f5b`를 통합한다. 제품 버전은 1.1.1, 웹 build ID는
`20261128-stable-111`이다. 운영 자료·설정·미저장 입력은 재작성하지 않는다.
release journal은 `02c6e772cc214e08977382d48125c678`이며 exact-SHA full gate,
3OS 설치 보존, Pages와 공개 readback 전에는 배포 완료로 보고하지 않는다.
## 1.1.3 탭 작업 보존·주보·음원 복구 후보 · 2026-11-28

1.1.2는 동일 SHA web/Pages와 세 플랫폼 설치·업그레이드 보존 검사를 통과했지만
`internal-release.json`이 1.1.1에 남아 마지막 installer publish assertion이
실패했다. 이미 공개된 1.1.2 웹 SHA를 다른 SHA로 바꾸지 않고, 게시 계약을
1.1.3으로 바로잡아 전체 same-SHA gate를 다시 수행한다.

후보는 탭별 미저장 편집값·선택·스크롤·focus/caret 보존, 현재 송폼 토큰만
표시, 구 섹션 팝업 제거와 inline 이동·삭제, 추천 overlay·무선택 bold 보호,
청년부 명시 섹션 순서 재열기 보존을 포함한다. 주보 PDF 파일명과 청소년부
설교노트 한 페이지/공통 양식 visibility·height, 검증된 음원 15장 cue 보존도
같은 배치다. 운영 예배·주보 원문·음원·타이밍 DB는 이 소스 배포에서 쓰지 않는다.
제품 1.1.3 / build `20261128-stable-113`이다.
