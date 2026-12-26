# 외부 앱 조회 연동

## 운영 연결 순서

1. 별도 비공개 D1에 access.sql을 적용한다. 인증 서버와 외부 Worker만 이 ACCESS를 사용한다. 카탈로그 DB에는 토큰을 넣지 않는다.
2. external.example.json을 배포 환경으로 복사한다. API_ORIGIN은 확정된 HTTPS origin 하나, TENANT_ID는 카탈로그와 같은 교회 ID, WEB_ORIGINS는 허용된 웹 앱 HTTPS origin을 공백 없이 쉼표로 구분한 값이다. 끝의 슬래시는 빼고 웹 앱이 없으면 빈 문자열로 둔다. CATALOG는 worker.mjs 서비스에 연결한다. 예시에는 공개 경로가 없다.
3. 운영 로그인 서버에서만 access.mjs를 import한다. 세션, 교회 소속, 등록 앱, 사용자 승인 범위를 서버에서 다시 확인한다. 요청 본문에서 권한이나 subject를 복사하지 않는다. 로그인 서버의 인증과 요청 위조 방지를 거쳐야 한다. 게이트웨이에는 발급용 HTTP 경로가 없다.
4. 승인된 매핑 색인과 저장 후 재색인을 확인한다. 테스트 주소에서 허용 및 거부 검사를 통과한 다음 운영 호스트의 /v1/praise/*만 연결한다. 중단 시 이 경로를 해제하고 권한을 철회한다. 기존 앱의 저장 경로에는 영향이 없다.

## 로그인 서버에서 호출하는 함수

- `issue(env,{subject,client,origin,lyrics})`는 15분짜리 Bearer 토큰을 반환한다. 네이티브 앱은 origin을 생략하고 웹 앱은 등록된 origin을 사용한다. lyrics는 기본 false다. true여도 개별 판본의 가사 허용이 필요하다.
- 반환된 id와 expires는 서버 세션에 보관한다. token과 expires만 인증된 앱에 HTTPS로 전달한다. 응답은 no-store로 설정한다. 토큰을 URL, 로그, 앱 번들에 남기지 않는다.
- `renew(env,{id,subject,client,expires})`는 세션과 기존 권한을 재확인한 뒤 호출한다. expires는 직전 발급값이다. 갱신 즉시 이전 토큰은 무효이며 중복 갱신 또는 철회된 권한은 null을 반환한다. 만료된 Bearer 자체로는 갱신할 수 없다.
- 로그아웃·권한 변경·앱 연결 해제 시 `revoke(env,{subject,client})`로 그 사용자와 앱의 모든 발급분을 철회한다. 교회 탈퇴 시 해당 사용자의 모든 연결 앱에 대해 호출한다. 권한 변경 후에는 새 승인을 거쳐 발급한다.

## 악보 앱에서 사용

아래 apiOrigin은 배포 때 확정한 고정 origin이다. 사용자 입력 URL에 토큰을 보내지 않는다.

```js
async function read(path, token) {
  const res = await fetch(apiOrigin + '/v1/praise/' + path, {
    headers: {Authorization: 'Bearer ' + token},
    redirect: 'error', credentials: 'omit', cache: 'no-store'
  });
  if (!res.ok) throw new Error('Mindex HTTP ' + res.status);
  return res.json();
}
const songs = await read('songs?q=' + encodeURIComponent(query), token);
// 사용자가 고른 songId와 versionId를 사용한다.
const versions = await read('songs/' + encodeURIComponent(songId) + '/versions', token);
const detail = await read('versions/' + encodeURIComponent(versionId), token);
```

401은 로그인 세션 확인 후 한 번만 재발급하고 403은 권한 확인을 요청한다. 503은 재색인 또는 서비스 복구 후 재시도한다. 실제 주소, 로그인 절차, 배포 후 대조 결과는 운영 전환 시 기록한다.
