# Cloudflare 찬양 조회 연결

기준은 codex/mindex-cloudflare-adapter의 tools/mindex-edge 커밋 94a7679d3이다. 원격 변경 없이 Miniflare에서 실제 저장 Worker와 D1, 이 폴더의 조회 Worker를 연결해 검증했다.

## 경계

인증을 담당하는 앱 Worker에서 `handlePraiseRequest(request, env.CATALOG, authenticate)`를 호출한다. authenticate는 검증된 사용자에서 {subject, tenantId, scopes}를 만들며 로그인하지 않은 경우 null을 반환한다. 요청의 임의 ID나 권한 헤더를 신뢰하지 않는다. 외부 앱은 [외부 연동 안내](external.md)의 external.mjs를 사용한다. 운영 로그인 제공자와 실제 도메인 연결은 이관 시 확정한다. 조회 Worker 자체의 fetch는 404이며 비공개 service binding의 read만 제공한다.

- CATALOG는 edge/worker.mjs를 가리킨다. STORE는 기존 저장 Worker이며 APP은 그 Worker와 같은 D1이다. 배포 단위마다 교회 하나의 DB와 고정 TENANT_ID가 필요하다. 여러 교회를 한 APP에 섞지 않는다.
- APP의 기존 app.sql에 추가하는 스키마가 catalog.sql이다. 공개용 요약만 색인하고 가사와 내부 메타데이터는 복제하지 않는다.
- catalog.read로 곡 검색·상세·판본 목록·판본 검색·기존 ID 매핑을 읽는다. 판본 상세에는 lyrics.read와 해당 판본의 allowLyrics 승인도 필요하다. 버전 상세와 목록의 공개 필드는 projection.mjs에서 명시한다.
- 곡 ID와 판본 ID는 승인된 영구 매핑에서 공급한다. 이름·정렬 순으로 생성하지 않는다. 내부 찬양 ID는 legacy-records 변환에만 사용한다. 악보 쓰기·예배·음원·로그인 발급 등 다른 작업은 이번 Worker 범위 밖이다.

## Cloudflare 이관 완료 조건

- [ ] 운영 도메인을 확정하고 HTTPS로 앱 Worker의 `/v1/praise/*`에 연결한다. 조회·저장 Worker는 비공개로 유지한다.
- [ ] 외부 앱의 로그인과 토큰 발급·갱신·철회를 연결한다. 앱 Worker가 `Authorization: Bearer <access_token>`을 검증하고 사용자·교회·권한을 확인한다. 배포 앱에 공용 비밀키를 넣지 않는다.
- [ ] 배포 후 외부 클라이언트에서 실제 주소로 곡 검색 → 판본 목록 → 허용된 가사·송폼 조회를 확인한다. 토큰 누락·만료·철회 시 401, 다른 교회나 권한 밖의 데이터 접근 차단, 쓰기 요청 405도 검증한다.
- [ ] 연동 문서에 실제 base URL과 토큰 발급 절차, 필요한 권한, 호출 예시 및 검증 결과를 남긴다. 실제 토큰은 기록하지 않는다.

## 이관 및 재색인

검토를 거친 내부 이관 작업에서만 아래와 같이 호출한다. 첫 단계에서 모든 곡과 판본을 등록한 다음 관련 곡 목록을 추가한다. 새 D1 데이터베이스를 생성하거나 운영 DB에서 이 예제를 실행할 필요는 없다.

```js
await indexSong(env.APP, env.STORE, {
  songId: 's_41', title: '연습곡', revision: 1, relatedSongIds: [],
  versions: [{sourceId: 'demo-piano', versionId: 'v_72', policyRevision: 1, allowLyrics: false}]
});
```

각 호출은 곡 하나와 전달된 판본을 D1 batch로 반영한다. relatedSongIds는 전체 목록이며 판본 생략은 삭제를 뜻하지 않는다. 곡 제목·소속·관계 변경 시 곡 revision을, 가사 권한 변경 시 policyRevision을 올린다. 정책 기본값은 거부다. ID 재배정·통합·삭제는 별도 검토 대상이다. 실패한 batch는 재조회한 후 다시 실행한다.

찬양 원본이 바뀌면 heads와 revision이 다른 판본을 목록에서 제외하고 상세는 503 CATALOG_REFRESH_REQUIRED로 보류한다. 기존 저장 성공 및 권한 변경 후 재색인 호출을 이관 파이프라인에 연결해야 한다. 이 작업이 끝나기 전 검색 결과 누락을 삭제로 판단하지 않는다. 운영 전 전체 매핑 및 판본 수 대조, 권한 철회·합병 처리, 인증 연동, 검색 부하 검증이 필요하다. 이 초안은 자동 재색인이나 운영 전환을 실행하지 않는다.

## 로컬 검사

tools/mindex-api에서 Node 24와 miniflare 5.20261208.1을 사용한다. Miniflare를 임시 설치했다면 NODE_PATH에 설치한 node_modules 경로를 지정한다. 두 폴더가 같은 체크아웃에 없는 경우 아래 마지막 인수에 이관 브랜치의 실제 tools/mindex-edge 경로를 준다.

```sh
node edge/test.mjs ../mindex-edge
python3 check_contract.py ../mindex-edge
```

두 번째 명령은 상위 README의 Python 검사 의존성을 사용한다. 실제 데이터나 Cloudflare 계정은 필요 없다.
