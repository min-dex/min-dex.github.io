# 청년부 주보

## 어린이부 실주보 대조 · 2026-11-01

환영 문구를 소식 제목 옆 두 줄로 배치하고 10pt/12.5pt와 문구별 강조를
맞춘다. 여섯 외곽 십자가와 검정 메타 정보, 좌우 8.5mm 끝선을 복원했다.
인도자는 이름 12.5pt와 직분 10pt를 구분하며 이달의 주제 첫 줄은 원본의
DNF BitBit v2 15pt를 쓴다. 공식 폰트 바이너리와 라이선스를 수정 없이
동봉하고 미리보기와 인쇄 iframe에서 같은 폰트를 로드한다.

이전 기본 좌표와 완전히 같은 프레임만 새 기본값으로 정규화한다. 수동
프레임과 입력 문구, Markdown 강조, 예배 원본과 저장 snapshot은 유지한다.
빈 항목 채우기는 사용자 승인 아래 현재 주보의 기존 저장 경로로 수행하며
개인 원본 PDF는 공개 저장소에 포함하지 않는다.

`tests/smoke_bulletin_print_reference.py`는 두 브라우저의 preview/print,
폰트 로드, 크기·강조·외곽 표시, 기존/수동 프레임 보존과 청년부 격리를 검증한다.
Linux의 작은 픽셀 글자 폭 반올림 때문에 인쇄 성구가 추가 줄로 분리되지
않도록, 줄바꿈 폭은 1000px em 기준에서 측정한 뒤 원래 크기로 환산한다.
표시 크기·원문·프레임·넘침 차단 기준은 유지하며 정수 폭 재현 검사도 수행한다.

## 청소년부 주보

청소년부 예배는 주보 목록과 예배 컨트롤러에서 열 수 있다. 예배 순서와
교회력의 청소년부 기도자를 읽고, 부서 이름을 표시하는 A4 가로 두 쪽 기본
양식으로 시작한다. 저장·복구·PDF는 기존 주보 경로를 공유한다. 청소년부
공통 문구는 같은 부서의 주보에서만 이어받으며, 청년부 양식·문구·발행 호수는
가져오지 않는다. 청소년부 공통 양식 관리는 별도 범위다.

## 저장 구조

예배 한 건에 주보 한 건을 연결한다. 별도 발행본·템플릿 버전 테이블은 만들지 않는다.

`mindex_bulletins`의 데이터는 두 묶음이다.

- `content`: 주보 문구, 일정·위원표 표시 월, 월별 일정, 공통 내용 재사용 정보, 저장 당시 자동 채움 값, 인쇄용 순서 정리 선택.
- `layout`: 자동 배경 모드 또는 공용 배경 파일명, 프레임별 위치·크기·글자 크기·정렬·표시 여부.

`service_id`로 예배를 참조하고, `revision`과 `updated_at`은 저장 충돌 확인용이다.
예배 순서·찬양·본문·대표기도·교회 일정은 기존 DB에서 읽는다.
주보 저장이 예배나 찬양 원본을 변경하지 않는다.

## 배포 상태와 적용 순서

2026-09-23 사용자가 운영 DB에 테이블 추가 SQL을 적용했다. 필수 열의 REST 읽기와
실제 청년부 예배의 편집창·2쪽 미리보기·공용 배경 목록 연결을 확인했다.

1. [테이블 추가 SQL](../migrations/2026-09-23-bulletin-content-layout.sql)을 운영 DB에 적용한다.
2. 테이블·권한·revision 트리거를 확인한다.
3. 해당 클라이언트를 배포한다. 테이블 없이 배포하면 편집창은 DB 연결 실패를 표시한다.

쓰기 역할은 기존 공유 Worship 클라이언트와 동일한 `anon`, `authenticated`다.
관리자 인증 강화 스크립트 적용 시 다른 관리 테이블과 함께 authenticated 쓰기로 제한한다.
클라이언트는 서비스 키를 사용하지 않는다.

## 저장·복구

- 저장 버튼과 Ctrl/Cmd+S는 내용과 양식을 한 번에 DB에 저장한다.
- 읽은 revision이 현재 DB와 같을 때만 수정한다. 동시 생성·수정 충돌은 덮어쓰지 않는다.
- 입력 중 내용은 브라우저에 복구본으로 남긴다. DB 저장 성공과 구분해서 상태를 표시한다.
- 기존 로컬 초안과 날짜별 공통 문구 설정은 삭제하지 않는다.
- DB에 주보가 없으면 기존 로컬 초안을 가져와 저장할 수 있다.
- DB 주보가 있으면 DB를 먼저 연다. 기존 브라우저 초안은 별도 복구 버튼으로 불러온다.
- 충돌 후 DB 다시 불러오기 전에 현재 수정본을 복구본으로 남긴다.
- 이미지 데이터는 주보 DB에 복제하지 않는다. 기기에서만 등록한 배경은 다른 기기에서도
  같은 이름으로 등록되어 있어야 하며, 없으면 안내하고 출력을 막는다.

## 원본과 사용자 선택

- 배경은 기존 MINDEX 배경 목록의 실제 등록/기본 자산 전체를 사용한다.
  여섯 개만 골라둔 목록·별칭은 제거했다.
- 신규 주보는 날짜·부서에 따른 자동 배경으로 시작한다. Presenter의 기존 배경 선택 함수를 공유하며 절기 배경을 우선한다. 자동 모드는 DB에도 그대로 저장한다.
- 기존 초안에서 직접 선택한 배경과 배경 없음은 보존한다. 양식의 배경에서 자동으로 전환할 수 있다.
- 신규 옵션에서 임의의 흰 바탕·짙은 테두리 테마를 제거했다. 기존 선택값은 복구를 위해 읽을 수 있다.
- 일부 배경에만 적용하던 흰 패널 88% 불투명도 규칙을 제거했다.
- 광고의 명시적인 환영·정기 안내 문단을 나누고, 원문은 별도로 보존한다. 인식하지 못한 문구는 소식에 남긴다.
- 새 주보는 인쇄용 순서 정리를 기본 적용한다. 기존 저장본의 명시적인 선택은 유지한다.
- 날짜별 실주보 공통 문구를 자동 적용한다. 직접 저장한 문구와 의도적인 빈 값은 보존한다.
- 발행 호수는 확인된 과거 날짜만 사용하고 미래 값을 임의 계산하지 않는다.
- 좌표 2.5mm, 글자 크기 2.5pt 단계와 A4 접지선 148.5mm는 수치 정돈 요청에 따라 유지한다.

## 출력·검증

A4 가로 두 페이지를 SVG로 렌더링한다. Safari는 메인 문서에 인쇄용으로
두 장을 배치해 현재 창의 스크롤이나 프레임 면적에 영향을 받지 않는다.
다른 브라우저와 설치 앱은 메모리 내 인쇄 iframe을 사용한다.
인쇄를 마치거나 편집 창을 닫으면 Safari의 임시 인쇄 영역을 제거한다.
주보 편집기가 열려 있으면 사이드바에 포커스가 있어도 ⌘P/Ctrl+P는
주보의 ‘인쇄 / PDF’와 같은 경로를 사용한다.
원본 폰트 Freesentation과 기존 배경 자산을 사용한다. 영역 넘침, 원본/자산 읽기 실패 시
인쇄를 막는다. 출력에는 편집 UI가 들어가지 않는다.

검증 파일:

- `tests/test_bulletin.cjs`: 원문 보존, 순서 정리 선택, 내용/양식 직렬화, 날짜별 참고 문구.
- `tests/test_bulletin_persistence.cjs`: 실제 DB adapter의 revision 조건, 충돌·권한·스키마 오류.
- `tests/smoke_bulletin.cjs`: 편집·저장·충돌·복구·브라우저 초기화 후 DB 복원·공용 배경·2쪽 PDF.

원본 조사 근거는 [72개 주보 조사](young-adult-bulletin-archive-review.md)를 참고한다.
운영 DB에 테스트 데이터를 쓰지는 않았다. 충돌·저장 실패·브라우저 초기화 후 복원은
오프라인 통합 검사로 검증했다.


## 2026-09-24 코드 점검

- 복구본 저장 실패는 DB 저장 오류와 분리한다. 용량 부족/접근 차단 시에도 DB 읽기와 저장을 계속한다.
- DB 다시 불러오기는 메모리에 현재 수정본을 보존한다. 브라우저 저장 실패가 다시 불러오기를 중단하지 않는다.
- 복구본은 허용된 내용/설정/프레임 값만 읽고 DB revision과 예배 ID는 복구본에서 가져오지 않는다.
- 복구본에 기록한 시각으로 최신 초안을 선택한다. 손상된 JSON이나 프레임 구조는 DB 로딩을 막지 않는다.
- 본문형 예배 항목은 제목뿐 아니라 저장된 body를 읽어 원본에 보존한다. 전례문 본문은 순서 간추리기 설정과 무관하게 주보 순서표에 표시하지 않는다.
- 안쪽 교회명도 입력한 교회명 데이터를 사용한다. 별도 고정 문자열을 제거했다.
- 출력에서 숨긴 영역의 넘침은 인쇄를 막지 않는다. 출력할 영역의 가로/세로 넘침과 너무 좁은 열은 차단한다.
- 인쇄는 한 번에 하나만 준비하고, 편집창이 닫히면 인쇄 준비를 취소한다.

브라우저 통합 검사에서 QuotaExceededError와 SecurityError, 손상/오래된 복구본,
DB 저장 실패/충돌, 숨긴 영역, 좁은 열, 중복 인쇄와 인쇄 중 창 닫기를 재현했다.
운영 DB에는 점검용 데이터를 쓰지 않았다. 사용자의 실제 브라우저에서 발생한 저장소 오류 종류는 확인하지 못했다.

## 독립 주보 섹션

왼쪽 주보 메뉴는 예배와 동등한 독립 모듈(`bulletin`)이다. 메뉴·예배 화면의 주보 버튼·날짜 선택은 모두 현재 페이지 탭에서 화면을 전환한다. 주보 진입 과정에서는 새 탭을 만들거나 다른 탭으로 이동하지 않는다. 새 탭은 사용자가 명시적으로 추가할 때만 생성한다.

청년부 주보의 날짜 목록에서 편집기를 열며 탭 제목은 `청년부 주보`로 표시한다. 연결된 예배 ID로 원본을 읽고 주보 문구·양식은 기존 주보 DB에 따로 저장한다. 날짜별 미저장 내용과 실행 취소 기록은 해당 페이지 탭의 문서 메모리에 유지한다. 주보 전용 돌아가기 버튼은 없으며 다른 화면으로 이동할 때 공통 메뉴를 사용한다. 이전 Presenter 주보 주소도 독립 주보 모듈로 연다.

## 2026-09-26: 실주보의 변경 주기에 따른 내용 연결

2026년 실주보 26개의 월간 일정 패널을 다시 추출했고, 같은 월에는 내용이 동일함을 확인했다.
8/2·8/16·8/23과 9/6·9/13·9/20의 소식·위원표를 비교해 월간 목록과 주간 변경을 구분했다.
2025-01-26/02-02의 표어 변경, 11/30/12/07의 임원 변경도 다시 확인했다.
기존 72개 자료 조사와 함께 사용하며, 반복 관찰을 미래 행사 확정으로 간주하지 않는다.

| 변경 주기 | 항목 | 자동 입력 출처 | 사용자가 할 일 |
| --- | --- | --- | --- |
| 장기 | 교회명·웹사이트·주소·예배 시간/장소 | 적용 날짜에 맞는 실주보 문구 → 이전 주보에서 명시적으로 저장한 공통 수정 | 바뀔 때 공통 내용에서 한 번 수정·저장 |
| 장기 | 표어·성구·섬김이·환영·정기 안내 | 같은 공통 내용 규칙. 연초 자동 교체 없음 | 실제 개편/시간 변경 때 수정. 해당 호 안내만 생략하려면 프레임 숨김 |
| 월간 | 교회 일정, 날짜·요일·시간 | 같은 달의 저장된 일정 → 확인된 2026년 실주보 일정 → 교회력 DB | 자료가 없는 달의 금요 월삭 등 주일 교회력에 없는 일정·시간만 월 1회 보완 |
| 월간 목록 + 주간 갱신 | 예배위원표 | `mindex_sunday_calendar.young_adult_prayer` + 예배의 휴회/연합 상태 | 교회력에서 배정 입력/변경. 주보에 재입력하지 않음 |
| 주간 | 날짜·교회력·기념주일 | 예배 날짜 + 교회력 `liturgical`, `note` | 원본 데이터 오류가 있을 때 원본에서 수정 |
| 주간 | 인도자·찬양·대표기도·본문·설교·결단·봉헌·파송·담당자 | 저장된 예배 aggregate + 연결된 찬양/성구 | 예배에서 한 번 입력. 인도자 누락은 주보에서도 보완 가능 |
| 주간 | 청년부 소식 | 해당 예배의 광고 body | 광고에 없는 추가 소식, 주보용 줄임 문구만 편집 |
| 주간·선택 | 설교 요점 | 현재 저장 예배 모델에는 요점 필드가 없음 | 전달받은 요점만 주보에 입력. 없으면 공란 유지 |
| 발행 시 | 호수 | 확인된 과거 발행 파일의 번호 | 새 발행분 번호 확인·입력. 예배 수/달력 주차로 추측하지 않음 |
| 계절·특별 주일 | 배경 | 기존 MINDEX 날짜·부서·절기 배경 선택 | 예외 디자인일 때만 양식에서 변경 |

### 재사용과 보존

월별 공통 일정이 등록된 달은 어린이부·청소년부·청년부 주보가 서버의
`mindex_bulletin_monthly_schedules` 같은 달 값을 읽는다. 주보 편집창의
‘공통 일정 저장’은 일정만 저장하며 부서별 주보 원본이나 예배·교회력을
수정하지 않는다. 기존 부서별 일정은 공통값이 없는 달의 fallback으로
보존한다. 명시적으로 빈 공통 일정도 서버 값이다. 열린 주보는 기존 연결
자료 자동 갱신으로 읽으며 공통 일정 초안과 주간 입력은 유지한다.
교회력에 다시 입력할 필요 없이 주보에서 월별로 관리한다. 일정 한 줄은
`20일 (주일) 3부 예배 이후 | 제56회 사무총회`처럼 입력한다. 출력에서는
`|`로 행사명을 분리하고 요일 뒤 시간만 작게 표시한다.

운영 적용 시 [월별 공통 일정 SQL](../migrations/2026-12-05-bulletin-monthly-schedule.sql)을
먼저 적용하고, 부서별 원본이 다른 달은 확인한 공통 문구를 한 번 저장한다.
마이그레이션은 부서별 기존 값을 임의로 고르거나 복제하지 않는다.

12월 6일 전의 청년부 발행 주보에 저장된 광고 담당 값(공란 포함)은
예배 원본에 직접 입력한 담당자가 없을 때 해당 주보에서 유지한다.

- 별도 테이블/스키마 추가 없이 `content.reuse.common`과 `content.reuse.months[YYYY-MM]`를 사용한다.
  직접 수정한 장기/월간 내용만 공유한다. 매주 소식·인도자·설교 요점·호수는 절대 전주에서 복사하지 않는다.
- 같은 부서의 현재 날짜 이전 저장 주보를 날짜순으로 합친다. 현재 주보 자체와 미래 날짜 주보는 제외한다.
  한 달 안에서도 수정본이 생기면 그 날짜 이후 새 주보에서 최신 수정본을 사용한다.
- 2026년 1~9월의 일정은 각각 해당 월 실주보에 실린 날짜/시각/명칭 그대로 초기 자료로 제공한다.
  미래 월삭·찬양예배를 첫 금요일/셋째 주일 규칙으로 생성하지 않는다.
- 월간 일정은 지난 날짜도 유지한다. 이는 이전의 '오늘 이후만' 규칙을 사용자의 실주보 기준 요청에 따라 대체한다.
- `content.months`는 현재 문서에서 편집한 각 월의 일정을 보관한다. 표시 월을 왕복해도 편집 내용이 남는다.
- `content.inherited`는 저장 당시 자동 연결된 공통/월간 문구를 보관한다. 기존 저장본은 나중 공통 수정으로 몰래 바뀌지 않는다.
  '예배 자료 갱신'은 자동 채움 값을 다시 연결하며 직접 편집한 값은 유지한다. 공통 내용의 '다시 연결'은 직접 편집 값도 해제하며 실행 취소할 수 있다.
- 현재 예배·교회력 연결 자체는 갱신 시 다시 읽는다. 이 변경은 완전한 발행본 보관 기능을 추가한 것은 아니다.
- 2025의 월말 위원표 다음 달 전환, 사진 표지 등은 현행 2026 양식에 자동 이식하지 않는다.

검증: 월 경계, 적용 시작일, 미래 수정 배제, 전주 소식 미복사, 수동 빈 값, 저장본 유지,
부서/날짜별 DB 조회, 월 선택 왕복, 실제 9/20 주보의 자동 채움 및 양면 출력.

## IDML 문자 스타일 반영 (2026-09-26)

9/20 IDML의 CharacterStyleRange를 직접 확인하여 한 프레임 안의 서로 다른 크기/굵기를 SVG tspan으로 출력한다.
줄바꿈 폭 계산도 각 문자 구간의 실제 폰트 크기/굵기를 사용한다.

- 교회명: 교단명 20pt Medium, 교회명 20pt Bold.
- 환영 문구: 첫 줄 10pt, 둘째 줄 12.5pt. '청년부 예배'와 '환영' Bold, '축복' ExtraBold.
- 연·월: 연도 10pt Medium / 월 12.5pt Bold.
- 인도자: 표제 10pt / 이름 12.5pt Bold·직분 Medium. 위원표도 이름만 Bold.
- 일정: 날짜·요일 12.5pt Bold / 시각 10pt Medium.
- 찬양: 찬송가 번호 10pt Medium / 곡명 12.5pt Bold.
- 표어 성구의 출처: 10pt Medium.
- 소식/안내: 번호 칸 5mm + 간격 2.5mm, 본문 내어쓰기. 숫자 번호는 해당 원번호 문자로 출력하며 저장 문구는 바꾸지 않는다.
- 원본과 정확히 같은 소식 문장의 '셀 모임', '셀 구성' 부분 강조를 보존한다. 다른 문구의 중요도를 추측해 자동 강조하지 않는다.
- 정기 기도 모임: '기도 모임' Bold, 괄호 안 시간·장소는 10pt.

실주보에는 찬양 뒤 기도와 설교 요점 등이 있으나 예배 DB에는 일부 없으므로 이 렌더링 변경에서 새 내용을 만들지 않는다.
원본/운영 DB를 수정하지 않고 렌더링 코드와 회귀 검증만 변경한다.


## 10월 리디자인 (2026-10-01)

기존 발행본 재현보다 독자의 정보 탐색, 매주 제작 편의, 지면의 시각적 위계를 우선한다.
A4 가로 양면을 접는 4면 구조는 유지하고 `layout.design: editorial`에 새 배치를 저장한다.

- 표지: 날짜·호수, RIA 청년부, 교회력, 기존 배경 이미지의 가로 띠, 표어·환영·모임 안내.
- 안쪽 왼쪽: 예배 순서와 담당자. 곡명은 자연스러운 자간과 왼쪽 정렬로 읽는다.
- 안쪽 오른쪽: 설교 제목·본문·요점과 넓은 기록 공간.
- 뒷면: 이번 주 소식, 월간 일정, 공통 안내, 기도 위원표. 다음 주 담당은 옅은 녹색으로 강조한다.
- 흰 종이와 짙은 녹색, 일정한 여백과 2.5 단위의 글자 크기를 사용한다. 중앙 접힘선 기준 각 면 여백은 10mm다.
- 2026-10-01 이후 날짜의 저장본·로컬 초안 없는 주보는 새 지면으로 시작한다. 기존 문서에서도 양식의 지면 선택으로 전환할 수 있으며 실행 취소가 가능하다.
- 내용 편집의 첫 화면은 예배에서 연결된 설교·본문과 소식·요점 입력에 집중한다. 담당·발행 정보, 월간 정보, 공통 문구는 접어 둔다.
- 미리보기의 직접 편집 가능한 문구를 클릭하면 해당 입력칸과 접힌 섹션을 연다. DB 원본을 연결하는 항목은 기존 예배에서 수정한다.
- 저장·복구·넘침 검사·인쇄 흐름과 기존 content/layout 저장 구조를 사용한다. 운영 DB 내용·스키마를 변경하지 않는다.

검증: 새 문서 기본값, 두 줄 환영 문구, 영역 넘침, 양식 저장 왕복, 문구 클릭, 저장 후 재열기,
기존 편집 통합 검사와 주차별 출력 회귀 검사. 시안 PDF는 9/20 실제 자료를 넣은 디자인 예시이며 10월 발행 내용이 아니다.


### 리디자인 기능 동등성 보완 (2026-10-04)

새 지면에서도 요약 표제를 출력하고, 별도 지정이 없으면 원본의 요점 열 수를 따른다.
본문을 직접 빈 값으로 저장한 경우 자동 본문으로 되돌리지 않는다. 예배 순서 명칭은
원본 그대로 유지한다(봉헌찬양을 봉헌으로 축약하지 않음).
`test_bulletin_editorial.cjs`에서 이 네 가지를 기존 저장 왕복·넘침 검사와 함께 검증한다.


## 어린이부 주보 (2026-10-06)

어린이부 예배도 같은 주보 모듈에서 별도 서비스 ID로 열고 저장한다. 목록과 탭에 부서를 표시하며,
공통 문구 재사용 조회·예외 주일·기도자는 해당 부서로 제한한다. 청년부 로컬 공통 문구는 어린이부에 적용하지 않는다.

- 표어·성구·모임 장소·섬김이는 2026-10-04 실주보를 기준으로 한다. 현재 어린이부 로고는 사용자가 제공한 2026년 11–12월 원본 `26-F.png`를 사용한다.
  `assets/bulletin/children-mark-2026-11.png`는 OneDrive `어린이부 디자인 소스/로고/26-F.png`의 바이트 그대로이며 1334×773 RGBA의 비율·색·투명도를 유지한다. 기존 SVG contain 배치를 사용하며 기간 선택 UI나 예배·주보 데이터는 바꾸지 않는다.
  원본 SHA256: `7346683668b313fa7c1f5a212a6ab3244d92cdc5b838893e820f5e9132942668`.
- 예배 순서·찬양·설교·주간 광고는 저장된 어린이부 예배를 읽는다. 봉헌기도자는 교회력 `children_prayer`를 우선한다.
- 안쪽 오른쪽은 이달의 주제, 새길 말씀·출처, 잠잠성경 체크표다. 청년부 위원표·말씀 노트·RIA 표기는 사용하지 않는다.
- 이달의 주제는 확인된 2026년 9·10월 자료를 기본 제공하고 같은 달 저장 주보의 수정값을 재사용한다. 다른 달로 복사하지 않는다.
- 새길 말씀은 설교 본문과 동일하다고 가정하지 않는다. 확인된 10/4 말씀만 그 날짜에 제공하며 이후에는 직접 입력한다. 전주 말씀을 재사용하지 않는다.
- 어린이부 새길 말씀 출처를 변경한 뒤 Enter 또는 포커스 이동 시 공용 성구 검증·정규화와 기본 송출 역본으로 본문을 조회한다. 본문은 한 줄로 채우고 직접 편집할 수 있다. 같은 본문의 수동 줄바꿈, 조회 중 수정한 본문, 저장 후 다시 연 내용은 유지한다.
- 잠잠성경은 8/30, 9/6, 9/13, 9/27, 10/4 발행본에서 확인한 잠언 31장 순환을 10/4=16장 기준으로 이어 생성한다.
  다음 주일 교회 일정 또는 주일 본예배가 온세대 찬양예배이면 어린이부 집회 없음 표시와 무관하게 2주치(14일)를 채운다. 다음 주 어린이부 집회가 없으면 그 다음 주까지 이어서 생성하며 사용자가 수정할 수 있다. 2주 분량 출력까지 검증했다. 더 긴 분량은 넘침 검사로 알린다.
- 호수는 확인한 10/4 제29호만 제공하며 이후 주차를 임의 계산하지 않는다.
- 기존 `content.fields`, 발행 시점 source snapshot, `layout.design=children`과 프레임 저장을 사용하며 새 DB 테이블은 필요 없다.

검증: 어린이부 실제 구성, 31→1장 전환, 휴회 주일의 14일 표, 월 경계, 주간 말씀 비복사,
부서별 기도자, DB 재열기, 앱 진입과 탭 이름, 청년부 편집·저장·인쇄 회귀.


## 전체 점검 보완 (2026-10-06)

- 어린이부 자동 채움 항목(이달의 주제, 새길 말씀·출처, 잠잠성경, 확인된 호수)을 발행 시점 source snapshot에 포함한다.
  저장 후 원본이 달라져도 유지하며 '예배 자료 갱신'에서만 다시 연결한다. 이 항목을 저장하지 않았던 과거 snapshot은 기존처럼 현재 자료로 채운다.
- 예배 순서의 `content_state.state`와 `content_state.status` 두 형태 모두 suppressed 항목을 출력에서 제외한다.
- 편집창의 예배 선택으로 부서를 바꾸면 선택 예배 ID뿐 아니라 선택 부서 ID도 함께 변경한다.
- 내용 편집의 담당·월간·공통 영역 펼침 상태는 같은 편집기 내 날짜별로 유지한다. 실행 취소·모드 전환·원본 재조회가 이 상태를 초기화하지 않는다.
- 검증 범위: 저장·충돌·복구·날짜 전환·부서 전환·원본 갱신, 숨김 순서, 주차별 18쪽 출력 회귀,
  어린이부 7/14일 읽기표, 사이드바 상태, 390/768/1024/1440px 편집 도구 너비. 운영 DB를 변경하지 않는 로컬 Chromium 검사다.


## Children print reference alignment (2026-10-07)

The 2026-10-04 issued PDF remains the children's layout reference. Restore its
12.5pt reading text, mixed-size monthly theme and scripture reference, 25pt
single-week reading row pitch, two-line reading footer, 15mm staff row pitch,
logo bounds, and memory-verse positions. Remove added white footer strips.
For fourteen days, retain 7.5mm row pitch and move the compact footer beneath
the reading table. Untouched legacy default frames upgrade on load; customized
frames and source content stay intact. No production rows are rewritten.


## Next-week roster cue (2026-10-07)

The October youth layout prints an explicit `다음 주` label alongside the next
Sunday's date and assignee. Keep the existing light row emphasis, but never
rely on color alone. The calendar-based next-week rule remains unchanged.


## Empty layout and month inputs (2026-10-09)

Clearing a frame coordinate or size restores its previous value on change; an
empty input is not a request to move to zero or shrink to the minimum. Clearing
an events/roster month likewise restores the active month so the selector stays
aligned with the displayed content. Rejected edits do not change history or mark
the document dirty. Explicit numeric zero still follows the existing frame bounds.


## Person/title spacing (2026-10-09)

Print person labels with a space between Korean names and recognized church
titles, including honorifics and 어린이. Preserve that space in worship order
rows instead of distributing the name/title as individual characters. Apply the
same display formatting to leaders, rosters, and staff in all layouts; retain
original stored fields and source snapshots. Group labels such as 다같이 keep
the existing distribution.


## Layout keyboard and frame navigation (2026-10-10)

Arrow-key frame movement is scoped to focus inside the preview canvas. Toolbar
buttons and inspector controls must not move print content. Selecting a frame
from the layout dropdown reveals its outside/inside sheet without changing the
document or its saved content.


## Department news comes from announcements (2026-10-10)

Department news is derived from the selected service's announcement body,
including all-generation monthly worship notices. Historical PDF reference
mode may supply assignees, sermon outlines, and rosters, but must not replace
news or restore news when the current announcement is empty. This supersedes
the older reference-mode news override. Explicit bulletin edits and published
source snapshots remain preserved; use the existing source refresh action to
update a saved snapshot. No production records are rewritten.


## Explicit inline bold (2026-10-10)

Announcement and bulletin news/outline/notice editors support paired `**bold**`
within one line, a B button, and Cmd/Ctrl+B. No HTML or other Markdown is parsed.
Print wrapping measures rendered characters and their weights. Presenter output
shares the same parser and retains announcement parentheses and existing text
highlights. Incomplete markers stay literal. Remove sentence-specific inferred
news emphasis; historical emphasis is applied only from matching issued PDFs.
Stored text retains the markers, and source snapshots preserve them like ordinary
content. Existing explicit manual bulletin content is not replaced by source news.


## Print and editor polish (2026-10-10)

Editorial news and sermon points use dark reading text beneath green headings;
recurring notices use the existing muted ink. Cover welcome text uses styled
runs so explicit emphasis and line breaks survive printing. List markers are
recognized from rendered text, including a whole bold numbered line and leading
spaces; the body keeps its emphasis and hanging indent. Formatting controls sit
beside field labels. Saved content, custom frames, and source records are unchanged.


## Bold boundary corrections (2026-10-10)

Whole-line bold announcement numbering must still separate paragraphs and route
recurring notices correctly. Strip the printed marker from styled runs without
unbalancing their delimiters. Applying bold to a mixed plain/bold selection
normalizes complete inner pairs before wrapping, rather than nesting markers.
These are rendering/editing fixes; stored announcements are not rewritten.


## Youth welcome recognition (2026-10-11)

The explicit welcome paragraph recognizer also accepts 청소년부 예배. Preserve
its inline bold markers and separate it from weekly news, as for 청년부 and
어린이부. This does not add a new department print template or rewrite records.

## Desktop shell print isolation (2026-10-13)
The bulletin print iframe keeps its own A4 landscape dimensions and does not
inherit the desktop shell minimum width. In Safari's native print dialog,
select A4 and Landscape if the printer preset defaults to Portrait. The
2026-10-13 offline fixture produced two pages in the native preview; no physical
print job or production record change was made. Retired service-bulletin styles
remain deleted; print regression coverage targets the current iframe builder.

## 2026-10-16 광고 편집·양식 점검 수정

- 주보 소식 입력도 공용 광고 번호 편집기를 사용한다. Enter는 다음 번호, Shift+Enter는 이어 쓰기, 중간 삭제는 재번호 매김이다. 단순히 열어서 원문을 변경하지 않는다.
- 소식·요점·환영·하단 안내에 굵게 편집을 제공한다. 번호는 굵게 범위에서 제외하며 다시 누르면 정상 해제한다.
- 입력창은 내용과 너비, 접힌 영역 펼치기에 맞춰 높이를 조정한다. 소식 최소 100px, 최대 420px 이후 내부 스크롤을 사용한다.
- 광고·환영·하단 안내가 같은 쪽의 다른 광고/일정/섬김이 영역과 겹치면 경고하고 인쇄를 막는다. 숨긴 영역과 빈 내용은 제외한다.
- 새 기본 양식은 환영 문구를 본문 크기의 독립된 줄로 배치한다. 저장된 사용자 좌표는 보존하며 기본 양식 초기화로 적용할 수 있다.
- 검증: 주보 7개 검사와 공용 번호/굵게/인라인 문자 검사 통과. 과거 9개 호의 18쪽 출력도 넘침 없이 유지된다.


## 청년부 담백한 양식 · 2026-10-16

- 저장된 과거 청년부 양식은 유지한다. 양식을 바꿀 때는 양식 탭의 지면 메뉴에서 선택한다.
- 광고·정기 안내·교회 일정·섬김이는 매 렌더링 시 내용 길이로 배치한다. 파생 좌표는 저장하지 않고 자동 세로 좌표와 높이는 직접 변경하지 않는다.
- 환영·정기 안내는 접힌 공통 문구 편집에 배치하고 기존 공통 저장 범위를 안내한다. 어린이부 기존 편집은 유지한다.
- 인쇄와 미리보기는 같은 SVG 렌더러를 사용한다. 넘침을 감지하면 인쇄를 막는다. 자동 증면은 구현하지 않았으며 2쪽 A4 반접지이다.
- 검증: 주보 관련 8개 검사 통과. 실제 10/11 자료로 오프라인 편집·인쇄 화면 검토. 운영 DB 내용 일괄 변경 없음.


## 2027 청년부 공통 양식 저장

- 공통 양식은 `mindex_bulletin_templates`의 `young-adult-2027` 행에 저장한다. `layout`은 프레임·지면·배경·줄간격·항목 간격·예배 행 여백, `common`은 허용된 공통 문구만 포함한다. 광고·설교·날짜·위원표는 저장하지 않는다.
- 적용 시작일은 2026-11-01. 저장본과 로컬 편집본이 없는 새 청년부 주보가 공통 양식을 복사한다. 해당 주보는 templateKey/templateRevision 및 자기 배치·공통 문구를 동결 저장한다. 공통 양식 변경으로 과거 주보를 다시 그리지 않는다.
- 공통 양식 편집은 주간 문서와 별도 초안이며 상단 저장 버튼도 공통 양식 저장으로 바뀐다. 주간 광고·설교는 예시로만 표시한다. 공통 편집을 종료해도 주간 초안과 저장본은 바뀌지 않는다.
- 이번 주 문구 덮어쓰기는 공통 양식에 재사용하지 않는다. 최신 공통 양식 가져오기는 배치·공통 문구만 명시적으로 바꾸며 그 주의 광고·설교 요점은 유지한다.
- CAS revision 비교로 다른 기기의 변경을 덮어쓰지 않는다. 충돌 후 변경 내용은 유지하고 저장본 다시 불러오기 전에 로컬 recovery를 남긴다.
- SQL migration은 기존 주보 역할 권한을 따르며 예배/주보 원본을 수정하지 않는다. DB 설치 전에는 공통 양식 저장소 오류를 알리고 기존 주보 기능은 유지한다. 운영 적용/초기 양식 저장은 별도 확인한다.
- 검증: 주보 관련 9개 검사 및 공통 양식 DB adapter 검사 통과. 공통 변경/주간 변경 분리, 이후 날짜 상속, 과거 보존, 명시적 갱신, 충돌 시 보존을 실제 편집기로 확인했다.

## 편집 안내 정리 · 2026-10-16

- 상단 상태는 이번 주 편집/공통 양식 편집과 저장 상태를 구분한다. 저장 버튼의 범위도 유지한다.
- 반복 저장 설명과 버전 표시는 제거하고 배치 조작·자동 배치·순서 간추리기 설명은 접힌 편집 도움말로 이동한다. 월간 재사용 및 기존 양식의 공통 문구 재사용 범위는 짧게 남긴다.
- 저장 실패·충돌·인쇄 넘침 경고와 실제 저장/적용 동작은 유지한다. 사용자 명칭은 프레임 대신 편집 영역으로 통일한다.


## 수치·자동 배치 정합성 · 2026-10-18

- 담백한 양식의 일정과 요점은 측정·출력 함수를 공유한다. 실제 세로 위치의 baseline, 날짜/내용 열 너비, 줄간격, 요점 표제와 열 수를 반영한다. 두 열 높이는 가장 긴 열 기준이다.
- 자동 영역은 내용 뒤 2mm, 다음 영역까지 기본 2.5mm(광고 뒤 4mm), 요점 뒤 노트까지 5mm를 유지한다. 기존 10mm 좌우 여백 및 저장된 고정 좌표는 변경하지 않는다. 본문/노트/하단 문구의 기존 경계는 서로 다른 용도로 유지하며 일괄 이동하지 않는다.
- 인쇄 크기 목록에 실제 사용하는 8·9·11·11.5pt를 포함한다. 기존 저장본의 다른 크기도 현재값으로 표시한다. 자동 좌표는 화면에서 소수 둘째 자리까지만 보여 주고 내부 정밀도는 유지한다.
- 2.5mm는 수동 이동의 격자이며 모든 저장 좌표나 자동 높이를 강제로 반올림하는 규칙이 아니다. 기존 양식·공통 양식 DB를 다시 저장하거나 덮어쓰지 않는다.

- 내용/양식 전환 시 현재 화면의 펼침 상태만 병합하며 다른 화면의 펼침 상태를 지우지 않는다.

## 광고·정기 안내 중복 정리 · 2026-10-18

- 원번호와 ◈뿐 아니라 원문에 쓰인 ◇·◆도 문단 구분자로 인식한다. 기도 모임·이단 출입 금지의 명시적인 정기 안내는 부서 소식에서 분리한다.
- 과거 저장 필드와 발행 시점 snapshot도 편집·출력 시 같은 분리를 적용한다. 하단에 해당 안내가 있으면 그 문구와 날짜별 시간을 우선하며, 없으면 광고의 원문과 볼드를 옮겨 표시한다. 관련 없는 광고는 유지한다.
- 예배 원문이나 저장된 주보를 일괄 덮어쓰지 않는다. 사용자가 주보를 저장할 때만 기존 저장 경로를 따른다.

## Saved-edit realtime · 2026-10-18

Cross-device saved bulletin/template updates follow `content-realtime.md`.
Only clean idle workbenches adopt detached snapshots; dirty drafts, active
inputs, drags and print sessions defer updates. Template notifications never
apply a new template to a saved weekly bulletin implicitly.


## Server-state implementation · 2026-10-19 (not deployed)

입력 중 초안과 복구본은 private server state로 보관한다. 아래가 배포되면 앞선
브라우저 저장 실패를 허용하는 정책을 대체한다. 300ms 큐 수락은 저장 완료가
아니며, 서버 확인 전에는 보관 중/실패 상태를 표시한다. 저장본 다시 불러오기와
양식 초기화는 복구본 서버 저장을 기다리고, 그 사이 새 입력이 생기면 중단한다.
기존 브라우저 원본은 이관 입력으로만 사용하며 삭제하지 않는다.
현재 운영 DB 적용과 배포는 보류 중이다. [구현 계약](server-state-current.md).

## 주보 입력 조합 키 보호 · 2026-10-30

주보 편집기 안에서는 한글 조합 중 저장·인쇄·실행 취소 단축키를 실행하지
않는다. isComposing과 keyCode 229 모두 보호하며 조합 완료 뒤의 단축키와
여러 줄 입력·소식 번호·저장 실패 후 초안 보존은 유지한다. 운영 인쇄 검증과는
구분하며 격리 fixture의 저장 spy 및 인쇄 iframe 미생성으로 확인한다.

## 편집 상태의 의미 색상 · 2026-10-30

주보 안내의 영역 넘침·겹침은 warning/경고색, 자료 읽기·저장·인쇄 준비·초안
보관 실패는 error/오류색으로 구분한다. 선택 상태의 accent를 오류 안내에 쓰지
않는다. 상태 문구·저장 재시도·초안·인쇄 차단 조건은 그대로 유지한다.

## 공통 양식 저장 중 입력 유지 · 2026-10-30

공통 양식 저장 응답은 상태 표시만 갱신한다. 편집 속성 패널을 다시 만들지
않아 저장을 기다리는 사이 입력한 문구·포커스·커서 위치를 유지한다. 응답 시
현재 문서가 바뀌었거나 편집기가 닫혔다면 이전 문서의 상태를 화면에 적용하지 않는다.
주간 주보와 공통 양식 모두 저장 중 추가 입력은 미저장 상태로 남겨 다음 저장에 포함한다.
smoke_bulletin_input_e2e.py는 실제 앱 DB 어댑터와 DOM 단축키를 사용하고 wire 응답만
격리한다. Chromium/WebKit에서 여러 줄 입력·담당자, 예배 날짜 선택 후 초안 복귀,
실패 재시도, 주간/공통 양식 저장 중 추가 입력의 node·focus·caret 보존을 확인한다.
운영 쓰기와 인쇄는 실행하지 않는다.

## 초안 보관 응답과 저장 클릭 · 2026-10-30

상태 갱신 때 저장 버튼의 문구가 같으면 기존 글자 노드를 유지한다. 마우스를
누르고 떼는 사이 서버 초안 보관 완료 이벤트가 와도 WebKit에서 저장 클릭이
사라지지 않아야 한다. 실제 문구가 바뀔 때는 갱신하며 실패·저장 중 상태는 유지한다.
smoke_bulletin_input_e2e.py는 실제 mouse down/up 사이 보관 완료 이벤트를 보내고
한 번의 클릭으로 네 번째 저장 요청이 발생하는지 양엔진에서 확인한다. 운영 쓰기·인쇄0.
## 주보 읽기·저장 실패 안내 · 2026-10-30

주보·공통 양식의 읽기/저장 어댑터는 권한·로그인·충돌·응답 불명·기타 실패를
한국어로 안내한다. 서버 코드·주소·원문 오류를 사용자 문구에 연결하지 않으며
원인은 Error.cause로 유지한다. 충돌은 덮어쓰지 않고 실제 버튼명인 ‘저장본 불러오기’로
확인을 안내한다. 저장 실패 시 편집 내용 유지, 상태 error, 커서와 재시도 동작은
그대로다. 읽기 실패에 입력 보존을 무조건 약속하지 않는다. 실제 저장 handler와
거부된 읽기 Promise를 smoke_bulletin_input_e2e.py에서 양엔진으로 검증한다.

## 부서 주보 목록 · 2026-11-07

주보 사이드바에는 2026년 11월 1일 이후(당일 포함) 실제 청년부·어린이부
예배를 최신순으로 표시한다. 검색도 같은 날짜 범위를 사용하며, 주보 저장
여부와 무관하게 표시한다. 이전 날짜의 기존 주보는 예배 화면에서 열 수 있다.
저장 주보 인덱스의 빈 결과·조회 실패·원격 삭제가 예배 기반 목록을 숨기지
않는다. 열린 편집 내용, 기존 저장본, 예배 원문과 저장 경로는 보존한다.
검증: `smoke_saved_bulletin_list.py`의 Chromium/WebKit 미저장 11월 주보,
저장 성공·실패, 원격 갱신, 인덱스 실패, 검색·늦은 초기화와 원문·초안 보존.

## 주보 순서표의 전례문 요약 · 2026-10-31

주보 미리보기와 인쇄의 순서표는 사도신경·신앙고백·주기도문·공동체고백·
예배의 부름과 계약상 묵도/참회기도/사죄의 선언의 순서명·담당만 표시한다.
`compactOrder`를 꺼도 해당 본문은 지면에 넣지 않는다. 다른 예배 항목의
순서 간추리기 선택은 유지한다.

판정은 원래 요소의 slot/section과 실제 element type을 사용한다. 같은 고백
section/표제 아래의 연결된 찬양이나 성경봉독·설교·광고는 전례문 본문으로
취급하지 않는다. 표시 단계에서만 행을 복사해 content를 비우므로 예배/송출
원문·담당·수동 주보 문구·좌표·저장된 발행 snapshot은 수정하지 않는다.
표시용 판정 정보는 현재 source에만 두고 기존 snapshot 스키마는 유지한다.
과거 snapshot을 현재 source에 적용할 때도 이 표시 규칙을 따르며, 타입
정보가 없는 오래된 행은 공백을 정규화한 명확한 전례문 순서명으로 판정한다.

어린이부·청년부 및 기존 자동/담백한/10월 양식 모두 같은 표시 행을 써서
미리보기·인쇄의 줄 수와 높이 측정도 일치한다. 운영 DB bulk rewrite는 없다.
`test_bulletin_liturgy.cjs`와 `smoke_bulletin_liturgy_order.py`에서 두 설정·
네 양식·미리보기/인쇄 iframe과 원본/수동 편집/snapshot 보존을 검증한다.

## 어린이부 · 작은 숲 (2026-11-01)

A4 가로 양면 반접지(각 297×210mm)를 유지한다. 겉면은 소식·일정과 숲 표지,
안쪽은 예배 순서와 이달의 주제·새길 말씀·7일 읽기표다. Freesentation과 기존 어린이부
로고, 자체 SVG 숲 그림을 사용하며 인쇄와 앱 미리보기는 같은 renderer를 쓴다.

새 어린이부 주보의 기본 양식은 `children-forest`다. 기존 저장본은 저장된 양식을 유지한다.
편집창에서 ‘작은 숲 양식 적용’ 단축 버튼은 제공하지 않는다. 문구·월별 내용·원본 snapshot·
예배 기록은 유지한다. 표지 제목은 설교 제목을 기본값으로
읽으며 따로 수정해도 연결 예배를 변경하지 않는다. 명시적인 빈 값도 보존한다.
넘침과 자산 읽기 실패 시 기존 인쇄 차단을 유지한다. 저장은 기존 revision CAS 경로다.

`tests/smoke_bulletin_forest.py`는 Chromium/WebKit에서 양면 렌더링·전례문 생략·
내용 무변경·저장된 양식 보존·CAS 저장/재열기·표지 수정 실행 취소를 검증한다.

## 작은 숲 문구 정리 · 2026-11-01

편집 패널의 양식 소개 카드·색상 설명과 출력의 중복 주제·읽기 안내·하단 교회/부서명을 생략한다.
안쪽 주제, 뒷면 상시 안내와 표지 교회/로고는 유지한다. 원래 문구·프레임은 삭제하지 않으며
주보 내용·예배 원본·revision 저장 경로를 변경하지 않는다. 기존 저장본도 같은 표시 정책을 쓴다.

## 서버 디자인 공통 양식 · 2026-11-02

어린이부는 기존 `mindex_bulletin_templates`의 `children-forest` 행을 사용한다.
청년부 `young-adult-2027` 행과 CAS/revision·권한 경로는 공유하되, 부서 간 적용은 차단한다.
추가 테이블·권한 변경 없이 기존 저장소를 확장한다.

- `layout.frames`: 위치·크기·글자 크기·정렬·허용된 글꼴/굵기. Freesentation과 던파 비트비트만 허용한다.
- `layout.appearance` 버전1: 팔레트 8색, 허용된 고정 제목/안내, 영역별 표시 여부, 로고/표지 그림.
  색상은 6자리 HEX, 문구는 200자 이내, 이미지는 기존 bulletin 자산 또는 PNG/JPEG/WebP data URL만 허용한다.
  이미지 선택은 500KB 이하이며, 손상된 이미지가 있는 공통 양식은 저장 전에 차단한다. 임의 HTML/CSS/JS는 저장/실행하지 않는다.
- 초기 공통 양식은 현재 양면 배치와 공통 문구만 복사한다. 주간 소식·새길 말씀·표지 제목·월별 일정·예배 원본은 가져오지 않는다.
- 공통 편집은 부서별 별도 초안과 실행 취소 기록을 유지한다. 저장 중 추가 입력과 충돌 시 편집 내용을 보존한다.
- 새 주보는 적용 시작일 이후 공통 양식을 복사해 자기 양식과 revision을 동결 저장한다. 기존 주보는 자동 변경하지 않는다.
- 어린이부의 ‘최신 공통 양식 가져오기’는 배치/디자인만 명시적으로 바꾸고, 직접 쓴 주간/공통 문구·빈 값·일정·sourceSnapshot은 유지한다.
- 다른 기기의 공통 양식 저장 알림은 기존 `bulletin-template` 연동으로 받는다. 편집/인쇄 중은 보류하고, 과거 주보를 자동 재작성하지 않는다.

앱 내 공통 양식 저장은 재배포가 필요 없다. 새 renderer 유형, 새 글꼴/편집 기능의 추가는 여전히 앱 배포 대상이다.
`test_bulletin_server_design.cjs`와 `smoke_bulletin_server_design.py`가 부서/스키마 검증, 스타일 직렬화, 이미지 오류,
양엔진 실제 편집/CAS/추가 입력/충돌 보존, 과거 주보 격리와 새 주보 상속을 검사한다.

공통 양식 편집 버튼의 고정 문구는 상태 갱신 때 다시 만들지 않는다.
WebKit에서도 누름/뗌 사이 서버 초안 응답이 와도 클릭을 유지하도록 실제 입력 E2E에서 강제 재현한다.

## All bulletin designs · 2026-11-02

Both supported departments (children and young-adult) share server design editing for all six renderers.
Existing department keys and CAS are retained; cross-department designs are rejected. New common templates
start from the currently selected layout and frames. Existing defaults and records are not redesigned automatically.
All explicit latest-template applications are layout-only: authored/blank/inherited copy, months and sourceSnapshot
remain exact. New issues inherit the server template. No worship rows or unsupported departments are migrated.
The existing image validation and size constraints apply to every renderer.
`smoke_bulletin_server_design.py` covers six layouts in Chromium/WebKit, including save/reopen, content preservation,
explicit apply/reload and new issue inheritance. The youth template regression follows the same layout-only contract.

## Existing editor finishing · 2026-11-02

Design controls keep the existing actions and stored values. Color swatches use a compact
2-column arrangement, numeric geometry uses aligned tabular figures, automatic read-only
geometry is visually quieter, and native file buttons share the editor control rhythm.
Template/save actions stay on readable rows in narrow editor widths. This is scoped editor
CSS only: renderer coordinates, printed typography, authored copy and persistence are unchanged.

## Box content alignment · 2026-11-02

Every frame exposes horizontal alignment and vertical alignment (existing placement/top/middle/bottom).
Only explicit vertical choices store `layout.frames[].verticalAlign`; missing values preserve the original output
byte-for-byte. Common templates and dated issue layouts use the existing revision/CAS, undo and draft paths.
Alignment measures rendered SVG content with loaded fonts, keeps handles and full-frame decoration fixed, and
moves multiline copy/lists/rows as one block. Images use the corresponding aspect-ratio alignment. Overflow
remains an error rather than shrinking or clipping content. Empty frames stay empty. Auto-flow frames align
within their computed height. No authored fields, source snapshots, month content or worship rows are changed.

## 읽기 전용 저장본과 초안 보관 · 2026-11-02

저장본 첫 진입 시 기존 초안이 정규화된 DB 저장본과 같으면 새 복구본을 서버에
기록하지 않는다. 다른 초안은 기존처럼 복구 보관 확인 뒤 저장본을 표시하며 원본을
삭제하지 않는다. 깨끗한 주보·공통 양식에 원격 저장본을 반영하는 동작도 새 초안
보관·기기 간 초안 발행을 만들지 않는다. 실제 입력·명시적 복구·저장 경로와
미저장 입력·조회 중 입력·인쇄 보호는 유지한다. 저장되지 않은 예배에서 새 주보를
여는 경우의 ‘저장 전/수정 중’ 상태는 저장된 주보의 첫 진입과 구분한다.
초안 보관의 확인은 큐에 보낸 내용의 signature와 대조한다. 보관 응답을 기다리는
동안 더 새 저장본을 읽었더라도 이전 요청의 완료를 현재 내용과 혼동하지 않는다.

## 작은 숲 장식 정리 · 2026-11-03

초록 표지·기존 로고·숲 그림과 A4 반접지는 유지한다. 소식의 교차 색상 카드,
월 주제·고백·상시 안내의 배경 박스, 읽기표의 바깥 캡슐 테두리를 덜어낸다.
읽기 체크박스와 순서·일정 구분선은 남긴다. 문구·글꼴·좌표·간격·크기·정렬·
선택 핸들·서버 양식 값은 변경하지 않는다. 편집기의 중복 ‘이번 주 편집’ 제목을
제거하고 저장 상태 표시는 유지한다. 저장본·공통 양식·예배 데이터 자동 쓰기는 없다.

## 토브 청소년부 양식 · 2026-11-07

청소년부 신규 주보는 A4 가로 양면 반접지 토브 양식을 사용한다. 겉면에는
교회 일정, 토브 토킹, 섬김이·임원진과 ‘빛과 길’ 표지를 배치한다. 안쪽은
예배 순서, 예배 포인트, 성경 본문·말씀 이해 두 칸, 받은 은혜 칸으로 구성한다.
예배 순서는 연결된 예배 자료를 사용하고 주간 본문 노트와 기도 담당은 주보에서 편집한다.
이름은 주보의 섬김이 명단 필드로 저장하며 이후 새 청소년부 주보의 공통 문구로 이어진다.

기존 저장본·초안은 열린 양식을 유지한다. 청소년부에서 ‘토브 양식 적용’을
선택하면 배치만 바뀌며 직접 쓴 문구와 원본 snapshot은 보존한다. 저장과 충돌
처리는 기존 주보 revision 경로를 쓰고, 운영 DB 스키마·예배 데이터는 변경하지 않는다.

토브 표지와 주요 섹션 제목은 페이퍼로지 ExtraBold(800), 본문과 예배
순서 및 담당자 표기는 프리젠테이션을 사용한다. 미리보기에서 실제 글꼴로
줄바꿈을 계산하고 인쇄 iframe에도 같은 파일을 로드한다. 기존 프레임에
직접 지정한 글꼴은 우선하며 문구·프레임 좌표·예배 원본을 재저장하지 않는다.

연말 공용 표지는 계절 그림 대신 빛과 길을 기본 삽화로 쓰고, 장식 대신
얇은 구분선과 보라 포인트로 제목을 정리한다. 저장본의 자체 그림과 색상은
유지한다. 지난 참고 이미지의 특정 날짜나 주간 내용은 기본값으로 넣지 않는다.

연말 토브 표지의 기본 삽화 영역을 키우고 제목과 여백을 정리한다. 안쪽은
말씀 노트 표제와 예배 순서 항목을 구분하고, 비어 있는 말씀 이해·받은
은혜 영역에만 필기선을 표시한다. 기존 기본 삽화 좌표만 새 좌표로 읽으며,
직접 선택한 그림과 좌표, 작성한 내용은 유지한다.


## 청소년부 설교 요점 통합 · 2026-11-21

토브 양식의 성경 본문 노트와 설교 요점을 설교 요점 입력 한 칸과 지면 한 영역으로
통합한다. 기존 scriptureNote와 outline이 서로 다르면 노트 다음에 빈 줄을 두고 요점을
이어 붙이며, 같은 내용은 한 번만 남긴다. 저장본·복구본 정규화는 반복해도 중복을
만들지 않는다. 두 열의 기본 프레임은 한 영역으로 넓히고 별도 조정한 프레임은 보존한다.

## 서버 공통 양식 실시간 반영 · 2026-11-21

모든 주보 양식의 예배 순서표는 항목·내용·담당자의 크기가 달라도 같은 행 기준선을
사용한다. 여러 줄인 칸은 줄 묶음의 중앙을 같은 기준선에 맞춘다. 줄 수 계산은
실제 출력 글꼴·굵기·열 너비를 사용하며 미리보기와 인쇄에 동일하게 적용한다.
문구·임원진·프레임 좌표·개별 정렬 설정은 재저장하거나 바꾸지 않는다.

어린이부·청소년부·청년부 공통 양식은 글자·색상·이미지·영역 좌표/크기/정렬/표시,
고정 문구와 입력칸 이름/표시 설정을 서버에 보관한다. 입력칸 설정은 알려진 필드
키별 `layout.editorFields`의 `label`과 `visible`만 허용한다. 이름을 바꾸거나 숨겨도
기존 `content.fields` 키와 작성 값은 유지하며, 다시 표시하면 그대로 나타난다.
새 필드 종류나 렌더러 동작을 추가하는 일은 클라이언트 변경이 필요하다.

공통 양식 저장 알림은 기존 content-committed 경로를 사용한다. 열린 주보는 15초마다,
포커스 복귀/온라인 복귀 때도 공통 양식을 다시 읽는다. 편집 입력, 미저장 변경,
저장·드래그·인쇄·송출 또는 클라이언트 전환 중에는 적용을 미룬다. 조회·이미지 로드
도중 입력이 바뀌어도 적용하지 않는다. 공통 설정을 읽는 일은 주간 저장본을 쓰지 않는다.

글꼴·영역 좌표 등은 이전 공통 양식 기준과 비교하여 사용자가 주보에서 직접 바꾼
속성을 유지하고 나머지 속성을 갱신한다. 마지막 공통 배치는 `templateBaseline`으로
주보 내용 메타데이터에 보관한다. 직접 쓴 문구와 명시적 빈 값은 공통 문구보다
우선한다. 공통 문구만 사용하는 칸은 서버 문구를 따른다. 적용 시작일 전 주보는
현재 출력 상태를 유지한다. 저장·인쇄·복구는 기존 경로를 공유한다.

청소년부 `youth-tov` 공통 양식은 기존 shared app-state RPC의
`mindex.bulletin.template.v1:youth-tov` 키를 사용한다. 기존 양식 테이블의
부서 제약을 바꾸지 않으며, 청년부·어린이부의 기존 테이블 저장 경로를 유지한다.
청소년부도 revision CAS, 응답 유실 시 동일 요청 재시도, 독립 재조회로 저장을 확인한다.

이 동작을 포함한 클라이언트를 한 번 배포·업데이트한 뒤에는 위 설정 변경에 추가
앱 배포가 필요 없다. 이미 실행되지 않은 다른 기기의 실제 반영까지 뜻하지 않는다.


## 부서 공통 그리드 주보 · 2026-11-22

청년부에서 검토한 인쇄 규칙을 `swiss-young-adult`, `swiss-children`,
`swiss-youth` 지면으로 제공한다. 저장본·로컬 초안이 없는 11월 22일 이후
새 주보의 기본값이며, 서버 공통 양식이 있으면 기존 상속 정책이 우선한다.
기존 주보는 ‘공통 그리드 양식 적용’ 또는 지면 선택으로 명시적으로 바꾼다.
양식 변경은 fields/months/sourceSnapshot과 예배 원본을 재작성하지 않는다.
공통 양식 저장은 기존 부서 키와 revision/CAS 경로를 그대로 사용한다.

공통: A4 297×210mm 양면, 패널 148.5×210mm, 좌우 10mm, 바 128.5×1.25mm.
2p 상단·3p 하단 바는 없다. Freesentation 500/700, 표지 40pt, H1 20pt,
H2 15pt, 본문 12.5pt, 보조 10pt. 광고 괄호는 짝이 맞는 경우만 80%로
한 번 축소(10/8pt), 원문과 굵게를 보존한다. 선은 #808080/0.2mm다.
공통 그리드의 좌표·폰트 개별 조정은 잠그고 부서 포인트 색과 로고를 제공한다.
청년부 #24594C, 청소년부 #574579, 어린이부 #B65C24가 기본값이다.
청년부의 새 로고는 확정하지 않았으며 기존 로고를 업로드할 수 있다.

- 교회 일정→부서 소식→담당자 순서. 일정은 1:1 열/우측 행사명 정렬,
  담당자는 2열, 상하단을 맞춘 뒤 남는 공간을 섹션 사이에 배분한다.
- 예배 순서는 linked Praise·성구·예배 담당자를 재사용한다. 전례문 전문은
  생략하고 신앙고백 | 사도신경으로 표시한다. 다 같이 띄어쓰기는 출력만 정돈.
  과거 주보 보충용 가상 찬양 후 기도 행은 새 지면에서 표시하지 않는다.
  청소년부 대표기도는 `youth_prayer`를 읽으며 다른 부서 담당을 사용하지 않는다.
- 청년부: 설교 제목/본문 같은 줄, 대지별 균등 필기 공간, 첫 선/선 간격 10mm.
  한 줄 대지 2/3/4개는 각 3/2/1줄. 위원표는 월 전체+다음 달 첫 주일을
  두 열로 표시하며 다음 달은 회색. 여러 줄 대지는 실제 높이를 빼고 배분한다.
- 어린이부: 기존 로고·표지 제목, 이달의 주제·새길 말씀·잠잠성경을 보존한다.
  잠잠성경은 기존 날짜 기반 연결, 월 주제/암송 말씀은 기존 명시 필드 우선이다.
- 청소년부: 성경 본문 노트·설교 대지·받은 은혜·예배 포인트·다음번 기도를
  보존한다. 다음번 기도는 명시 필드(빈 값 포함)가 없을 때 교회력에서 연결한다.
- 자동 연동 값이 없는 설교 대지·교육 문구를 만들어 채우지 않는다.
  긴 본문/광고/위원표로 공간이 부족하면 기존 인쇄 차단으로 알린다.

검사: `smoke_bulletin_swiss.py`는 Chromium/WebKit에서 부서별 연동, 본문/빈 값
보존, 저장 왕복, 2·3·4개 대지, 두께·색·바·서체와 넘침을 검증한다.
운영 공통 양식 저장과 공개 배포는 소스 구현/로컬 검사와 별도다.

11월 교회 일정과 어린이부 월 주제는 사용자가 제공한 2026-11-08 어린이부
제33호 PDF를 참고한다. 날짜별 새길 말씀은 다른 주에 복사하지 않는다.
같은 달 저장된 명시 일정/월 주제는 참고 기본값보다 우선한다.

어린이부는 2주 잠잠성경(14항목)도 같은 2열 규칙으로 표시하며 주제·새길 말씀의
실제 높이를 측정한 뒤 남는 간격을 배분한다. 청소년부 2·3·4개 대지에도
각 항목 최소 한 줄의 필기 공간과 받은 은혜 영역을 유지한다.


## 1.0.17 연결 자료 갱신과 표지 후속 · 2026-11-22

11월 22일 이후 주보는 저장 당시 sourceSnapshot보다 현재 예배·교회력에서 읽은
연결 자료를 우선한다. 예배 순서, linked Praise 제목, 설교 제목/본문/담당자,
기도 위원과 교회 일정은 원본 변경을 따라간다. 이전 발행일의 snapshot/원본 근거는
보존한다. fields/months의 직접 작성값과 명시적인 빈 값은 그대로 유지하며,
연결 갱신은 주보 revision이나 저장된 본문을 쓰지 않는다.

열린 주보는 15초마다 및 포커스·온라인·표시 복귀 때 연결 자료를 다시 읽는다.
입력·dirty·저장·드래그·인쇄·송출 중에는 적용을 미룬다. 조회 중 입력이나 문서가
바뀌어도 결과를 적용하지 않는다. 실패하면 현재 내용을 유지하고 갱신 실패를
표시하며 다음 조회에서 재시도한다. 자동 갱신이 수동 저장/초안 복구가 되지 않는다.

표지 영역 이름은 표어와 주제 말씀이다. Swiss 주제 말씀은 본문12.5pt 왼쪽,
출처10pt 별도 줄 오른쪽, 사이2.5mm다. 로고 박스 하단과 표어 시작은5mm 간격을
기준으로 한다. RIA는 기존 PDF의 윤곽 SVG를 주황 #B65C24로 사용하며 가로70.3125mm,
어린이부는 기존 로고 가로75mm/포인트 #155436, 토브는 보라 #574579를 유지한다.
어린이부 표지 설교제목은 표시하지 않되 원래 coverTitle 필드와 안쪽 설교는 보존한다.
청소년부 장소는1층 베데스다홀이다. 기존 등록 로고·개별 작성 문구는 유지한다.
서버 공통 양식의 색·로고·문구 변경 및 사용자 앱 업데이트는 배포 후 별도 CAS로
확인하며 시안 파일 생성만으로 실제 적용 완료라 하지 않는다.

### Children monthly theme hierarchy · 2026-11-22 follow-up

Swiss children renders the first monthly-theme line as H2 (15pt/700),
then a 2.5mm gap and remaining lines as body (12.5pt/500, 6.25mm leading).
The authored field stays intact. This follow-up is outside frozen 1.0.17.
November church schedules use the user-approved print monthly field, not the
calendar's mixed department-event list. The 2026-11-08 original supplies the
three November rows; operational saves must preserve concurrent weekly edits.

All Swiss department staff blocks share two 61.75mm columns with a 5mm gutter.
Roles are 10pt/500 in a 20mm box, names 10pt/700 after a 2.5mm gap.
Rows use a 7.5mm minimum pitch (wrapped rows grow together); divider-to-text
gap is 5mm. Prefix and suffix roles are normalized for display only, preserving
the original authored staff value. No roles or people are invented.

For Tov, a leading 주일학교장 occupies the first left cell with an empty right
cell. Remaining staff retain their authored order in subsequent two-column rows.

All Swiss department calendars use 12.5pt dates/event names and 10pt time
qualifiers (including 토 제외). Order labels and assignees use 10pt; the central
content remains 12.5pt. These are shared renderer rules, not PDF-only styling.

### Shared rule geometry

All Swiss rules use #808080 at 0.2mm. Worship separators span 128.5mm
and appear after rows; each row uses 6.25mm line slots plus 1.25mm top/bottom
padding. All cells share an explicit baseline 4.5mm below their line-slot top,
without global baseline snapping; shorter cells are vertically centered.
Sermon writing rules start 10mm below the point text box and repeat every 10mm.
The 2/3/4-point layouts allocate equal writing heights per item.

Youth and young-adult sermon notes share the 50–135mm outline area when no
additional scripture note is authored. Identical 2/3/4-point content must yield
identical writing-rule counts and Y coordinates across both departments.

Cover date/issue and liturgical occasion use 12.5pt in all Swiss designs.
Recurring footer notices are bottom-aligned 10mm above the staff divider;
remaining space is distributed above the notices, with overflow still blocked.

Inside p2 uses the top bar and top-left church label; p3 uses the bottom bar
and bottom-right full department name: RIA 청년부 / TOV 청소년부 / 꿈꾸는 어린이부.
Outside-page bars and labels are unchanged.

Cover date/issue, liturgical occasion, theme-scripture body and citation use
bold 700; existing sizes remain 12.5pt for body/date and 10pt for citation.
Tov logo theme draft uses navy #303C85, lavender #CED2ED, magenta #B466C4;
the draft asset does not replace registered logos until approved.

The user approved the newly generated `assets/bulletin/tov-approved.png` logo.
Use that asset for the Tov common template, with motto 예수님 안에서 함께 성장하는 우리.
Earlier TOV Latin/sprout drafts are unapproved and must not be published.

Cover date and liturgical season remain 12.5pt/700 at y25mm. Issue number is
a separate 10pt/500 line at y32.5mm under the date. Calendar note (commemorative
Sunday) appears only when present, 10pt/500 beneath the season at y32.5mm.
Legacy combined liturgical strings are preserved for old layouts. Approved
2026-11-22 issues: young-adult32, youth36, children34; these are weekly values.

Latest user correction: inside top-left label is the full department name and
bottom-right label is church name; bar positions stay p2 top/p3 bottom.
Swiss youth no longer renders next-prayer or worship-point blocks (stored inputs
remain preserved). Tov staff row1 pairs 주일학교장 with 설교자; explicit student
officer titles include 학생, and 이재희 is displayed as 설교자 이재희 교사.

Swiss sermon titles use a single pair of corner brackets 「…」 in both order
and sermon-note headings, without changing stored source titles. Approved
2026-11-22 youth assignees: 주기도문 다 같이; 광고 허호범 선생님 (weekly content).

Children 공동체고백 displays as order label 나래파송 and content title 공동체고백,
without printing the full liturgical text or modifying its stored source.
2026-11-22 approved assignees: 예배의 부름/광고 인도자; 주기도문 다 같이.

The order heading shows an explicit right-aligned 인도자 label when a leader
value exists; content height is measured before placing the first order row.
Do not invent a leader when canonical/source and authored fields are empty.
Children commissioning response is 다 같이 for the approved 2026-11-22 issue.

### Linked praise and editable worship leaders

Swiss heading combines live service.praise_leader (Operations-owned) with the
editable weekly leader field (label 예배 인도자). Unauthored worship-leader values
use service.worship_leader first, then children 박소영 전도사님 / youth 허호범 선생님 /
young-adult 이재희 청년. An explicit blank remains blank; no source writes occur.
Display praise leader first, worship leader second; normalize whitespace and
known honorifics only for duplicate comparison, preserving display spelling.
Editor help reports the linked praise value and its Operations ownership.

Swiss combined leader heading prefix is `인도: ` (supersedes 인도자 ·).

### Enlarged cover identity · 2026-11-22

All Swiss logo image boxes grow 25% proportionally (height50mm, bottom102.5mm).
Motto starts107.5mm: a shared5mm gap below the logo box. Original assets and
aspect ratios are preserved; theme Scripture stays at150mm.

The complete logo/motto block is vertically centered between37.5mm (metadata
end) and150mm (theme Scripture start). The measured motto height, including
wrapped lines, determines equal free space above and below; the5mm internal gap
is preserved. This supersedes the fixed logo-bottom position above.

Young-adult monthly roster recognizes calendar 청년부 자율 셀 모임 and 연합 셀 모임 alongside 야외예배. Service exceptions remain authoritative; other departments are unchanged. Swiss roster gives the label38.25mm and applies the existing80% parenthesis rule.

Swiss children reading-plan heading shows 잠들기 전, 잠언 읽기! at the right edge,10pt regular, sharing the standard heading metadata alignment.

Cover theme-Scripture citation is10pt/500 Medium, matching other references. The Scripture body remains12.5pt/700 Bold. Swiss general body/motto/meta uses500; headings/date/season and explicit emphasis use700.

Church-event date/time separator is one space in the date run at12.5pt/500 (2.325pt advance), followed by10pt time. Width checks use the same metrics; wrapped times omit the leading space.

Post-1.0.18 follow-up: cover motto uses the resolved department accent (including authored palette override), retaining12.5pt/500. Theme Scripture remains black.

Post-1.0.18 cover citation prefix: em dash followed by one space (— ),10pt/500, right aligned; stored reference text is unchanged.

### Post-1.0.18 fixed logo-height and line-count cover layout
Approved RIA/TOV/children assets render with50mm ink height; width follows their
source aspect ratio after excluding embedded padding through an SVG viewport.
Original asset bytes remain unchanged. Fixed source bounds are pixel/vector
measurements, not page-layout tokens. Unknown custom artwork retains containment.
Motto is12.5pt/500,7.5mm per line,5mm below logo. Total height is50+5+7.5N.
Center the block in37.5–150mm: one line starts62.5mm (25mm free each side),
two lines start58.75mm (21.25mm free each side). Positions lie on1.25mm grid.
This supersedes measured-font-height centering and width-limited logo boxes.

## Swiss 반복 행 기준선 · 2026-11-22

Swiss 세 부서의 글자 기준선은 mm 좌표에 글자 크기(pt→mm)를 더해 고정한다.
공용 구형 pt 격자로 다시 올림하지 않는다. 예배 위원 7.5mm, 잠잠성경 6.25mm,
섬김이 7.5mm의 행 간격과 같은 행 좌우 기준선이 그대로 유지된다. 교회 일정의
날짜·시간 혼합 줄도 동일 기준선을 사용한다. 예배 순서의 기존 4.5mm 기준선과
필기 줄 규칙은 유지한다. 저장 원문·이전 양식은 변경하지 않는다.

## PDF 기본 저장 파일명 · 2026-11-28

세 부서는 인쇄 문서 제목을 `OO부 주보 YYYY-MM-DD (제nn호)`로 통일한다.
부서·날짜는 해당 예배, 호수는 미리보기와 같은 `fieldValue(issue)`를 사용한다.
호수가 비어 있으면 괄호 부분을 생략하며 임의로 다음 호수를 계산하지 않는다.
PDF 확장자는 저장 대화상자가 붙인다. iframe과 상위 문서 제목을 함께 지정하고
인쇄 종료·취소·오류·편집창 해제 시 기존 앱 제목을 복구한다. 이미 내려받은 PDF나
원드라이브 파일, 저장된 주보 내용·양식은 변경하지 않는다.

## 청소년부 설교 노트 한 페이지 · 2026-11-28

현행 `swiss-youth`는 받은 은혜 제목·본문·별도 필기 칸과 편집 입력칸을 표시하지
않는다. 설교 제목·본문 아래 대지 및 필기 영역을 y=50–185mm로 확장한다.
본문 노트가 있으면 그 높이와 5mm 간격 뒤에서 시작하며, 남는 높이를 각 대지에
균등 배분한다. 대지 2·3·4개와 대지 없는 자유 필기 모두 기존 줄 간격·색 규칙을
유지한다. 청년부의 예배 위원 공간과 어린이부 지면, 구형 청소년부 양식은 유지하며
이전 `reflection` 저장값은 삭제하지 않는다.

### 서버 설정 반영 경계

스위스 청소년부에서도 `layout.frames`의 `reflection.hidden`을 읽어 받은 은혜
제목·본문·입력칸을 함께 숨긴다. 숨긴 경우 설교 노트 끝은 `outline.y + outline.h`
(최대185mm)를 따른다. 기존 서버 양식의 reflection이 표시 상태이면 기존 분할 지면을
유지한다. 한 페이지 양식은 reflection.hidden=true, outline.y=50, outline.h=135로
저장한다. 이 설정을 읽지 않는 이전 클라이언트에서는 서버 저장만으로 바뀌지 않는다.

공통 양식 편집에서 받은 은혜 영역의 숨김과 설교 요점 영역의 높이를 직접 조절한다.
나머지 스위스 그리드 좌표·서체 제약은 그대로 유지한다.


## 모든 페이지의 상·하단 바 · 2026-11-28

이 규칙은 앞선 내지 p2 상단/p3 하단만 표시하던 규칙을 대체한다.
세 Swiss 부서 모두 A5 각 페이지에 상단·하단 바를 항상 표시한다.
문구의 존재·빈 값·숨김과 무관하며 문구 위치는 바와 별도로 유지한다.
각 패널 좌우 여백10mm, 폭128.5mm, 두께1.25mm, 상단 y10mm/하단 y198.75mm와
서버 양식의 부서 accent 색을 사용한다. 겉면·안쪽 A4 각각4개, 전체8개다.
미리보기와 인쇄는 같은 규칙을 사용하고 주간 문구·예배 원본·서버 저장값을 수정하지 않는다.


## 예배 순서 가운데 항목의 보조 글자 · 2026-11-28

세 Swiss 부서의 예배 순서 가운데 항목은 제목12.5pt, 괄호 기호를 포함한
괄호 텍스트10pt(80%)를 사용한다. 중첩 괄호는 한 번만 축소한다.
찬양/찬송 순서 및 연결 찬양의 각 줄 앞 찬송가 번호도10pt로 표시한다.
새찬송가는 `123 제목`, 통일찬송가는 `통 123 제목` 형식이며 `통 123`
전체를10pt로 한다. 출력에서만 `통`과 번호 사이를 한 칸 띄운다.
성경 장·절과 번호로 시작하는 일반 문구는 찬송가 번호로 취급하지 않는다.
기존 굵게·작성한 제목·연동 원본·서버 저장값은 유지한다.


## 서버 공통 양식의 인쇄 규칙 · 2026-11-28

바·보조 글자·대지 번호의 정책은 `layout.appearance.rules`에 저장한다.
`allPageBars`는 boolean, `hymnNumberSize`·`orderParenthesisSize`·`outlineNumberSize`는
10 또는12.5pt만 허용한다. 승인값은 각각true/10/10/10이다.
공통 양식 편집의 ‘인쇄 규칙’에서 수정·저장하며 기존 부서별 CAS 경로와
공통 양식 상속을 사용한다. renderer와 인쇄는 서버에서 읽은 같은 값을 사용한다.
대지 번호는 `1.`/`1)`/원문자만 축소하며 문구12.5pt·기준선·필기줄은 유지한다.
이 키를 읽지 못하는 기존 앱에는 최초 호환 업데이트가 필요하지만, 지원 버전부터
이 네 규칙의 변경은 서버 양식 저장/다시 불러오기로 반영하며 코드 배포가 필요 없다.
주간 내용·예배 원본·로고·색상·입력칸 설정은 변경하지 않는다.

## 공통 양식의 자동 적용 · 2026-11-28

같은 부서·같은 design 종류를 쓰는 이전/현재/미래 주보는 서버 공통 양식의
최신 배치·서체·색상·표시 규칙을 조회 시 적용한다. 발행일이 적용 시작일보다
이르더라도 이미 같은 종류인 주보는 변경을 따른다. 다른 종류의 저장본은
자동 전환하지 않는다. 시작일은 새 주보의 최초 종류 선택에 사용한다.
개별 주보의 fields/months, 날짜·호수·광고·설교 자료와 revision은 재작성하지
않으며, 공통 양식을 복제 저장하기 위한 운영 일괄 쓰기를 하지 않는다.
수동 양식 가져오기와 예배 자료 갱신 버튼을 제거한다. 연결 예배 정보는
미저장 글이나 입력 포커스가 있어도 독립적으로 갱신하고 입력 DOM/caret를
유지한다. 양식 적용은 입력 포커스가 빠진 뒤 즉시 다시 확인한다.
저장·인쇄·송출·드래그 중 적용 보류, 조회 실패/다른 문서 이동 보호는 유지한다.

## 예배 원본 자동 연동 · 2026-11-28 후속 후보

11월 22일 이후 주보는 독립 atomic read(`adopt:false`)의 sections/elements를
운영 탭의 공통 예배 순서 projection으로 구성한 뒤 출력한다. sourceText 감사
스냅샷이나 열려 있는 예배의 미저장 초안을 원본으로 사용하지 않는다. 저장된
삭제/suppression과 출력 숨김은 유지하며, 미저장 suppression 캐시는 읽거나 쓰지 않는다.
임시 persistence rows는 읽기 변환에만 쓰고 서버 저장/예배 baseline 갱신은 없다.

설교 제목·본문, 인도자·광고 담당자, 광고 상단/주간 소식/하단은 현재 예배 값이
주보 사본보다 우선한다. 광고는 운영 탭의 announcementRegions를 사용하며
명시적 빈 값도 반영한다. 예배 연동 칸은 읽기 전용으로 표시한다. 기존 fields는
삭제하지 않고 호수·대지·새길 말씀 등 주보 전용 입력은 그대로 유지한다.
공통 양식 편집에서는 문구 편집을 유지한다. 11월 22일 이전 확정본의 기존
sourceSnapshot 보존 계약은 바꾸지 않는다. 정기/저장 알림 갱신 및 인쇄 보호
경계는 기존 자동 갱신 경로를 따른다. 새 원본 조회에 실패하면 오래된 사본으로
성공을 가장하지 않는다.

로컬 합성 회귀는 실제 app adapter의 공통 순서, 변경/삭제 반영, aggregate와
미저장 초안 불변을 두 엔진에서 검사한다. 이 후보는 1.1.5 동결 이후 변경으로
별도 배포 및 공개 실제 자료 출력 대조가 필요하다.

### Hydrated Praise catalog identity in bulletin projection

The read-only bulletin adapter passes stored rows unchanged to
`groupWorshipElements` when `state.singleSongCatalog` is available. The catalog
converts native `praise_record_id` or legacy song/version references to the app
identity; the adapter must not add `song_id` beside `praise_record_id`. Without
a hydrated catalog, its transient display projection moves the native ID into
`song_id` and clears `praise_record_id`. Stored aggregates remain unchanged.
The registered worship-link browser regression covers cold catalog, hydrated
native and hydrated legacy rows, automatic edits/deletions and authored drafts.


## Swiss 주보의 일정·소식 간격 · 2026-12-05

세 부서 Swiss 양식의 미리보기와 인쇄는 검수한 PDF와 동일한 간격을 쓴다.
일정 행 사이 1.25mm, 마지막 일정 뒤 소식 제목까지 3.75mm, 환영 문구 뒤
2.5mm, 소식의 일반/세부 항목 사이 1.25mm를 둔다. 소식·상시 안내와
섬김이 명단 사이 배치 계산에서 기본 여백은 5mm이며 남는 공간은 기존처럼
소식과 상시 안내에 분배한다. 일정이 한 줄이면 행 기준선 간격은 7.5mm다.

기본 배치가 맞지 않을 때만 소식 아래 상시 안내부터 출력에서 생략하고,
그래도 모자라면 소식 위 환영 문구를 생략한다. 두 보조 문구의 편집 원문은
유지한다. 이후에도 공간이 부족하면 겉면 왼쪽의 일정·소식 줄 및 문단
간격을 줄여 소식 제목을 앞당긴다. 이때 본문 줄 간격은 5.6mm,
소식 하위 항목은 4.5mm, 일정과 소식의 행 여백은 0.5mm, 명단 앞
여백은 최소 3mm다. 같은 인쇄 배치를 미리보기에도 적용한다.

글자 크기·문구·일정 시간·양면 크기·표지·예배 순서·명단의 고정 하단은
유지한다. 여전히 맞지 않는 내용은 넘침 경고와 인쇄 차단을 유지하며, 잘라내거나
자동 축소하지 않는다. 서버 주보/양식 저장값은 재작성하지 않는다. 합성 5개 일정,
긴 소식과 명단의 양엔진 미리보기·인쇄 일치 및 과도한 내용 차단을 기존
`smoke_bulletin_swiss.py`에서 검사한다.
## 2026-12-05 목록 정렬

주보 사이드바는 날짜 최신순이며, 같은 날짜는 어린이부 → 청소년부 → 청년부 순서로 표시한다.

## 2026-12-05 입력 항목 삭제·호수 자동 계수

성경 본문 노트(scriptureNote), 다음번 기도(nextPrayer), 예배 포인트(worshipPoint)는 입력·양식·저장 필드에서 제거하고 설교 요점을 유지한다. 원래 성경 본문과 설교는 예배 원본이며 삭제 대상이 아니다. 호수는 같은 부서·같은 해의 확인된 발행 호수를 기준점으로 실제 등록 예배 날짜(집회 없음 제외)를 계수한다. 번호 없는 과거 주보도 뒤의 확인 호수에서 역산한다. 이미 저장된 유효한 호수는 확정 기준점으로 보존한다. 연도 변경 시 같은 해만 계산한다. 호수 입력칸은 자동 계산값을 표시하며 저장 시 숫자 문자열로 확정한다. 운영 전체 주보 적용은 최신 revision CAS와 비공개 원본 보관·독립 readback을 별도 기록한다.

운영 적용(2026-12-05): 당시 저장된 주보 전체 12행의 삭제 대상 필드/프레임을 제거하고 누락 호수를 보정했다. 12/6은 어린이부36·청소년부38·청년부34호다. 세 공통 양식을 확인해 남아 있던 youth-tov 항목도 제거했다. 최신 원본 비공개 백업 후 revision CAS, 별도 새 연결의 전체 content/layout 대조를 완료했다. 예배 aggregate·Praise 연결은 변경하지 않았다. UI 소스 배포와 별도인 운영 결과다.

## 늦은 공통 양식 갱신과 저장 revision · 2026-12-05

공통 양식/주보 원격 갱신은 읽기 시작 시 주보 CAS revision도 고정한다. 이미지 준비 중 저장이 완료돼 revision이 바뀌면, 편집 snapshot이 같아도 이전 갱신 결과를 적용하지 않는다. 저장 완료 revision과 dirty 상태를 이전 값으로 되돌리지 않으며 다음 갱신에서 최신 양식을 읽는다. 버튼 pointerdown→focusout→click 사이 시작된 갱신을 이미지 준비에서 지연해, 저장 완료 후에도 revision/저장됨과 작성값이 보존되는지 양 엔진에서 검사한다.

## 2026-12-05 광고 원문과 무기호 설명 줄

송출의 항목별 분할은 주보 원문에 영향을 주지 않는다. Swiss 세 부서 주보는
번호 아래의 모든 설명 줄을 같은 본문 열에 들여쓴다. `-`가 없어도 일시·장소·
캠프·일반 설명이 같은 항목에 속한다. Shift+Enter의 구조용 전각 공백은 열 위치로
표현하고 추가 작성 공백과 굵게는 보존한다. 공통 목록 renderer도 구조용 공백을
중복 들여쓰지 않고 빈 줄을 보존한다. 인쇄·미리보기 모두 같은 renderer를 사용한다.
원문·서버 자료를 다시 쓰거나 내용을 요약·삭제하지 않는다.

### 주보 연동 자료 증분 조회 · 2026-12-06

주보 화면은 기존 15초·포커스 복귀 갱신 때 예배, 연결 찬양, 성경 주소,
교회력, 예배 목록, 과거 주보, 월별 일정을 범위별 토큰으로 비교한다.
`get_bulletin_source_delta_v1`은 한 DB 요청에서 확인하고, 바뀐 범위의
자료만 보낸다. 그대로인 예배의 canonical aggregate와 과거 주보 본문은
다시 읽지 않는다. 월 일정 삭제는 null로 전달하고, 호수·공통 문구·이전
월별 값 계산에 쓰는 역사 필드는 유지한다. 주보 저장본·공통 양식 갱신,
미저장 초안·편집 포커스 보호는 각각 기존 경로를 유지한다.

읽기 RPC migration은 1.2.8 공개 후 운영에 적용했다. RPC가 없는 서버에서는 기존 읽기로
돌아가며, 그 외 오류나 불완전 응답은 기존 화면을 유지한 채 표시한다.
기존 RLS와 저장 API 권한은 변경하지 않는다.

예배 목록 자동 갱신은 정렬된 ID의 마지막 값을 다음 페이지 커서로 쓴다.
앞 페이지의 행이 삭제돼도 커서 뒤의 기존 예배를 건너뛰지 않는다.
온전한 읽기를 끝낸 경우에만 목록을 갱신하고, 열어 둔 예배와 초안 보호는 유지한다.

로컬 회귀는 `node tests/test_bulletin_source_delta.cjs`, 격리 SQL은
`PGLITE_ROOT=<임시 설치 위치> node tests/test_bulletin_source_delta_sql.mjs`로 실행한다.

### 주보 연결 찬양 리비전 우선 조회 · 2026-12-06 운영 적용

기존 주보 RPC는 `songs` 토큰을 만들기 전에 연결 찬양 본문을 읽었다.
운영에 적용한 `2026-12-06-bulletin-source-praise-revision-first.sql`은 정식 ID·별칭으로 찾은
ID와 리비전만으로 기존 토큰을 계산하고, `songs` 범위가 바뀔 때 그 범위의
본문을 조회한다. 레거시 찬양의 제목·찬송 번호 변경 감지와 RPC 입출력은
유지한다. 같은 토큰으로 운영 적용 전후를 넘나들어도 캐시를 다시 받지 않는다.
로컬 SQL 회귀에서 그대로인 경우 정식 찬양 본문 조회를 차단해도 성공하고,
찬양 변경·별칭 제거·레거시 제목 변경은 `songs`만 반환하는 것을 확인했다.
운영 12월 6일 청년부 주보의 화면 새로고침에서 기존 토큰은 그대로 유지되고,
오래된 찬양 토큰은 `songs` 범위 7곡만 반환했다. 지면 및 저장본 리비전이
일치했으며 기존 RPC 권한·역할·RLS 지문을 독립 재조회했다.

### 주보 연결 찬양 곡별 증분 · 2026-12-06 적용 대기

주보 앱은 보유한 곡별 리비전을 `known.songRevisions`에 실어 기존 읽기 RPC를
한 번 호출한다. `2026-12-06-bulletin-source-song-record-delta.sql`은 변경된
정식 ID의 본문과 현재 연결 리비전 목록을 보낸다. 앱은 캐시에 합치고 연결에서
빠진 곡을 제외한다. 별칭은 기존 리비전 조회 경로에서 먼저 정식 ID로 해석한다.
레거시 찬양의 제목·번호 갱신, 범위 토큰, 초기 로딩과 이전 클라이언트의 전체
곡 묶음 응답은 유지한다. 응답과 리비전이 맞지 않으면 새 캐시를 채택하지 않는다.
앱과 RPC 변경은 로컬 검증 범위이며 운영 배포 전이다.

주보 앱은 받은 찬양의 ID·별칭·제목·찬송 번호만 순서용 catalog에 넣는다.
가사·송폼·음원을 복제하지 않으며, 곡과 연결 ID 순서가 같으면 설교 등 다른
예배 항목만 바뀌어도 찬양 표시 자료와 곡별 리비전 맵을 재사용한다.

## 주보 편집 범위

- **이번 주**에서 설교 요점 등 해당 주보의 문구를 편집한다. 기존에 따로 저장한 공통 문구는 ‘이번 주 별도 문구’에 남겨 두며 ‘부서 기본값 사용’으로 다시 연결할 수 있다.
- **부서 기본값**에서 기본 문구와 양식을 저장한다. 적용 기간에 속하는 같은 부서 주보는 문구를 함께 받고, 배치 변경은 같은 양식을 사용하는 주보에 적용된다. 기존 주간 직접 입력이 우선한다.
- **월별 교회 일정**은 달을 기준으로 세 부서에 반영한다. 같은 달을 보고 있는 편집기는 저장 후 같은 값을 표시하고, 다른 달과 기존 개별 편집 내용은 유지한다.
- 광고·안내, 설교, 성경 본문은 연결된 예배의 해당 입력칸에서 편집한다. 바로가기는 예배 탭을 열거나 재사용하고, 주보 초안이나 현재 송출 슬라이드를 바꾸지 않는다.
- ‘복구’에서 서버 저장본과 보관된 초안에 접근한다. 지면 변경은 양식 편집의 지면 선택 한 곳에서 한다.

### 2026-12-19 · 이번 주 광고

예배 연동 주보에 광고 본문이 한 건이면 주보에서 주간 소식을 편집한다. 광고 저장은 해당 예배 ID와 항목 ID, 편집 전 본문을 확인하고 기존 예배 atomic patch를 사용한다. 주보는 같은 예배 광고를 다시 표시한다. 주보 별도 사본, 월 공통 일정, 부서 기본값, 상하단 문구는 변경하지 않는다. 충돌·저장 실패 시 입력을 남기고 미저장 광고가 있으면 인쇄를 보류한다. 광고가 여러 건이면 예배에서 각 항목을 편집한다.

## 주보 편집기 양식 통일 · 2026-12-20

앱에서 과거 날짜와 저장본, 복구 초안, 부서 기본값도 부서별 현재 Swiss 양식으로 연다.
구형 지면의 좌표와 꾸밈은 적용하지 않는다. 입력한 내용과 월별 일정은 유지하고 열기만으로 서버 저장본을 변경하지 않는다.
기존 발행본의 원본 자료와 구형 저장 형식의 읽기 호환성은 유지한다. 이전의 날짜별 양식 선택 규칙은 앱 편집기에 적용하지 않는다.
월별 교회 일정은 제목과 입력란만 표시하고 접근성 이름은 유지한다. 미리보기에서 두 면이 모두 보일 때는 면 이동 줄을 숨긴다.

### 미리보기 배율
편집 화면에서 지면 폭은 기본 90%, 50~100% 사이에서 10%p씩 조절한다. 숫자를 누르면 너비에 맞춘다. 면 이동은 세로로 넘칠 때만 표시한다. 배율은 미리보기 컨테이너에만 적용하며 저장 데이터와 인쇄 SVG는 유지한다.
