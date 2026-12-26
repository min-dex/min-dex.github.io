# Mindex API

**곡은 songId로 찾고, 악보와 음원은 versionId에 연결한다.**

1. `GET /v1/praise/songs?q=아침`으로 곡을 찾는다.
2. `GET /v1/praise/songs/{songId}/versions`에서 판본을 고른다.
3. `GET /v1/praise/versions/{versionId}`로 가사와 송폼을 읽는다.

같은 제목의 다른 곡은 ID로 구분한다. 저장 구조가 바뀌어도 연결에 쓰는 ID는 유지한다.

[Cloudflare 찬양 조회 구현](edge/README.md) · 로컬 Worker와 D1에서 검증했다. 원격 배포 전이다.

## 로컬 실행

Node.js 22 이상에서 `node mock.mjs`를 실행한다. 다른 터미널에서 `node example.mjs`로 악보 연결을, `node setlist.mjs`로 콘티 조회를 시험한다. 합성 데이터만 사용하며 운영 DB에는 연결하지 않는다.

[API 명세](openapi.yaml) · [ID와 이관 규칙](identity.md) · [연동 세부 사항](reference.md)
