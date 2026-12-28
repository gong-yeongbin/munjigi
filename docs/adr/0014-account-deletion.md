# 0014. 탈퇴는 사용자가 직접 하고 바로 지운다

- 상태: 채택

## 배경

- Google Play는 앱에서 계정을 만들 수 있으면 앱 안에서 계정 삭제를 시작할 수 있어야 하고, 앱 밖에서 삭제를 요청할 웹 주소도 요구한다.
- 지금까지 탈퇴는 운영자 메일로 요청받아 손으로 처리했다(개인정보처리방침 6절).
- `user`를 참조하는 FK(`project`, `user_identity`, `usage_period`, `subscription`)에는 cascade가 없다. `project` 아래(소스·목적지·연결·이벤트·전달·거부 기록)는 cascade다.
- 로그인 토큰은 서버에 상태가 없는 7일 JWT다. 계정을 지워도 다른 기기의 토큰은 서명이 맞는다.
- 서버는 구글 ID 토큰을 검증만 하고 구글 액세스·리프레시 토큰을 갖고 있지 않다.

## 결정

- `DELETE /users/me`(204)로 사용자가 직접 탈퇴한다. 웹·앱의 내 정보 화면에 "계정 삭제"를 둔다. 웹은 이메일을 똑같이 입력해야, 앱은 확인 Alert에서 골라야 지운다.
- 유예 기간 없이 바로 지운다. 한 트랜잭션에서 user 행을 `FOR UPDATE`로 잠근 뒤 `project`(아래는 cascade), `usage_period`, `user_identity`, `user` 순서로 지운다. 스키마에 cascade를 더하지 않는다. 결제 기록을 어떻게 남길지 정하기 전에 user 삭제가 결제 행까지 지우지 않게 하려는 것이다.
- `subscription` 행이 있으면 409 `subscription_conflict`로 거부한다. 결제 기능이 아직 없어 지금은 걸리지 않는다. 결제를 만들 때 해지·결제 기록 보관(전자상거래법 5년)과 함께 다시 정한다.
- 전역 `AuthGuard`가 JWT 주체의 user 행이 있는지 본다. `:projectId` 없는 라우트는 PK 조회 한 번을 더 하고, project 경로는 소유 확인이 실패했을 때만 본다. 없으면 401 `unauthenticated`라 웹·앱이 기존 401 처리로 로그아웃한다.
- 구글 계정 쪽 연결(서드 파티 앱 목록)은 클라이언트가 끊는다. 웹은 GIS `google.accounts.id.revoke`, 앱은 `GoogleSignin.revokeAccess`. 서버 삭제가 끝난 뒤 부르고, 실패는 무시한다.
- 앱 밖의 삭제 요청 주소는 개인정보처리방침의 `/privacy#delete-account`다.

## 결과

- 같은 구글 계정으로 다시 로그인하면 빈 새 계정이 생긴다.
- 인증된 요청(프로젝트 경로 제외)마다 DB 조회가 하나 늘어난다. 인그레스(`/in/:slug`)는 JWT를 쓰지 않아 영향이 없다.
- Valkey 사용량 카운터(`user:{id}:usage:*`)는 지우지 않는다. 100일 TTL로 사라지고 user id는 다시 쓰이지 않는다.
