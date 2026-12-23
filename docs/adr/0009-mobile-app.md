# 0009. 모바일 앱: Expo(React Native)

- 상태: 채택

## 배경

- 웹 대시보드(`apps/frontend`)의 기능을 폰에서도 쓰고 싶다. 이벤트·전달 확인, 재시도, 연결·소스·목적지 설정, 프로젝트 설정, 사용량, 내 정보가 대상이다.
- 웹은 React 19, TanStack Query, axios, TypeScript를 쓴다(0002). 같은 지식과 API 코드를 이어 쓸 수 있는 쪽이 유지하기 쉽다.
- 웹 API 함수와 타입(`apps/frontend/src/api/`)은 `baseURL: '/api'`, localStorage, `window.location`에 묶여 있어 그대로는 앱에서 쓸 수 없다.
- 구글 로그인은 웹 전용 GIS 스크립트로 ID 토큰을 받고, 백엔드는 토큰의 audience를 `GOOGLE_CLIENT_ID`(웹 client ID) 하나로 검증한다(`google-auth-library.verifier.ts`). 이 값은 저장소 변수 하나를 백엔드(ECS 환경 변수)와 웹 배포(`VITE_GOOGLE_CLIENT_ID`)가 같이 쓴다.
- 백엔드는 ALB에 API 전용 호스트(`infra/backend`의 `api.${var.domain}`)가 이미 있다.

## 결정

- 앱은 Expo(React Native)로 만들고 `apps/mobile`에 둔다. 라우팅은 expo-router, 서버 상태는 TanStack Query.
- 범위는 웹 대시보드(`/app/*`)의 기능 전체와 공개 화면 가운데 랜딩·요금이다. 문서(`/docs`)는 넣지 않는다. 푸시 알림은 이번 범위에서 빼고 나중에 따로 정한다.
- 랜딩은 로그인 전 첫 화면이다. 서비스 소개와 주요 기능, 시작하기·로그인 버튼을 둔다.
- 요금은 플랜별 가격과 한도만 보여 준다. 결제, 플랜 변경 버튼, 웹 결제로 가는 링크는 두지 않는다. 앱 안에서 디지털 구독을 팔거나 외부 결제로 안내하면 App Store 심사 지침 3.1에 걸릴 수 있기 때문이다. 랜딩과 더보기에서 들어간다.
- 화면 구성
  - 아래 탭 4개: 이벤트 · 전달 · 연결 · 더보기. 더보기에 소스, 목적지, 프로젝트 설정, 사용량, 내 정보, 요금 안내, 로그아웃을 둔다.
  - 헤더에서 프로젝트를 고른다. 누르면 아래에서 시트가 올라와 프로젝트를 바꾸거나 새로 만든다.
  - 웹의 표는 카드 목록, 오른쪽 상세 시트는 다음 화면으로 넘어가기, 페이지 넘기기는 스크롤하면 다음 쪽 불러오기(cursor 그대로), 필터는 아래에서 올라오는 시트, 탭은 위쪽 분할 버튼으로 바꾼다.
- 앱은 자기 `src/api/`에 필요한 API 타입과 함수를 둔다. 웹과 같이 쓰는 `packages/api-client`로 합치는 일은 나중에 한다. UI 컴포넌트는 공유하지 않는다(DOM과 RN은 기본 요소가 다르다).
- 앱은 CloudFront의 `/api`를 거치지 않고 API 호스트를 직접 부른다(`EXPO_PUBLIC_API_URL`). 네이티브 앱이라 CORS 설정은 필요 없다.
- 로그인은 `@react-native-google-signin`으로 ID 토큰을 받아 기존 `POST /auth/google`에 넘긴다. 라이브러리에 웹 client ID(`webClientId`)를 넣으면 토큰의 audience가 웹 client ID가 되므로 백엔드 검증은 바꾸지 않는다. iOS·Android client ID는 앱 설정에만 넣는다. 토큰은 `expo-secure-store`에 둔다.
- 앱 테스트는 jest-expo + React Native Testing Library로 한다. API는 MSW로 대신한다. 다른 앱과 패키지는 Vitest 4 그대로다.
- 빌드와 스토어 제출은 EAS Build/Submit으로 하고, 워크플로는 `.github/workflows/deploy-mobile.yml`로 둔다.
- Expo SDK는 React 19를 쓰는 버전 가운데 구현 시작 시점의 최신으로 고정한다. SDK를 올리는 일은 메이저 업그레이드로 보고 따로 결정한다.

## 결과

- Vitest 4 단일 스택에 예외가 생긴다. `apps/mobile`의 커버리지 90%(4지표)는 jest `coverageThreshold`로 강제한다.
- `apps/mobile`의 `build` 태스크는 번들 확인(`expo export`)만 한다. 실제 앱 빌드는 EAS에서 돌기 때문에 루트 `pnpm build`에 포함하지 않는다.
- Expo SDK가 React와 React Native 버전을 정한다. 웹과 앱의 React 버전이 같은지는 SDK를 고를 때 확인한다.
- pnpm 모노레포에서 Metro가 의존성을 못 찾으면 `node-linker=hoisted` 같은 설정이 필요할 수 있다. 고른 SDK 버전에서 확인한다.
- 네이티브 구글 로그인은 Expo Go에서 돌지 않는다. 개발할 때도 개발용 빌드(`expo run:ios`·`expo run:android`)를 쓴다.
- 앱 로그인 토큰이 audience 검증에서 거부되면 그때 백엔드를 고친다. 웹과 같이 쓰는 `GOOGLE_CLIENT_ID`는 건드리지 않고 앱용 변수를 따로 둔다.
- 앱 쪽 환경 변수(`EXPO_PUBLIC_*`)가 생긴다. `apps/mobile/.env.example`과 `turbo.json` `globalEnv`에 같이 넣는다.
- JWT는 7일이면 만료되어 앱에서 7일마다 다시 로그인해야 한다. 리프레시 토큰은 이 결정에 포함하지 않았고, 필요해지면 새 ADR로 정한다.
- `packages/api-client`로 합치기 전까지는 앱이 쓰는 API 타입과 함수가 웹 코드와 겹친다. 백엔드 응답이 바뀌면 `apps/frontend/src/api/`와 `apps/mobile/src/api/`를 같이 고친다.
- 랜딩·요금 문구와 가격이 웹(`pages/landing`, `pages/pricing`)과 앱에 따로 있다. 가격이나 한도를 바꾸면 두 곳을 같이 고친다.
- 결제를 앱에 넣으려면 인앱 결제와 지역별 스토어 규정을 따로 검토해야 한다.
- Apple 개발자 계정, Google Play 개발자 계정, Expo 계정이 새 외부 의존이 된다.

## 진행 순서

1. `apps/mobile` 뼈대를 만든다. lint, check-types, build, test를 turbo와 CI에 연결한다.
2. 공통 기반: API 클라이언트, 구글 로그인과 토큰 보관, 탭·헤더 틀과 프로젝트 선택, 공용 컴포넌트.
3. 화면: 이벤트 → 전달 → 연결 → 소스 → 목적지 → 더보기(프로젝트 설정·사용량·내 정보) → 랜딩·요금.
4. EAS 빌드·제출 워크플로를 만든다.
5. (나중에) 푸시 알림, `packages/api-client`로 웹과 앱의 API 코드 합치기, 리프레시 토큰.
