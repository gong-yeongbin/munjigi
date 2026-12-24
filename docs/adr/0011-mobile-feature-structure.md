# 0011. 모바일 앱 코드를 기능별로 나누기

- 상태: 채택
- 0009의 "앱은 자기 `src/api/`에 API 타입과 함수를 둔다"에서 위치만 바꾼다. 웹과 코드를 공유하지 않는다는 결정은 0009 그대로다.

## 배경

- 0009대로 만든 앱은 파일을 종류별로 나눴다(`src/api/`, `src/auth/`, `src/components/`). `components/` 안만 기능별 폴더였다.
- 기능 하나(예: 전달)를 고치려면 `api/deliveries.ts`, `components/deliveries/`, `app/(app)/deliveries/`를 오가야 했다. 기능이 늘수록 `api/`와 `components/`가 같이 커진다.
- 클린 아키텍처(domain/data/presentation)도 검토했다. 비즈니스 규칙은 백엔드에 있고, 서버 상태 캐시는 TanStack Query가 맡는다. 앱에 UseCase·Repository 계층을 두면 대부분 한 줄짜리 전달 코드가 되어 넣지 않는다.

## 결정

- `src/app/`에는 expo-router 라우트 파일만 둔다.
- 기능 코드는 `src/features/<기능>/`에 둔다. API 함수와 타입(`api.ts`), 화면이 쓰는 컴포넌트, React Query 훅, 표시용 순수 함수가 한 폴더에 모인다. 기능은 auth, projects, events, deliveries, destinations, sources, connections, account, pricing이다.
- 두 기능 이상이 쓰고 특정 기능을 모르는 코드는 `src/shared/`에 둔다. `api/`(axios 인스턴스, QueryClient, 토큰 보관), `ui/`(공용 컴포넌트), `lib/`(시각 계산 같은 순수 함수).
- import 방향은 `app → features → shared`다. `shared`는 `features`·`app`을, `features`는 `app`을 import하지 않는다. `apps/mobile/eslint.config.mjs`가 검사한다.
- 기능끼리는 서로의 API 함수·훅·컴포넌트를 직접 import한다(예: connections가 sources의 `useSources`를 쓴다).

## 결과

- 기능 하나를 고칠 때 `features/<기능>/`과 그 기능의 라우트만 보면 된다.
- 기능 사이 import를 막지 않으므로 의존이 엉킬 수 있다. 여러 기능이 같이 쓰게 된 코드는 특정 기능을 모르게 바꿀 수 있으면 `shared/`로 옮긴다. `events/FilterSheet`는 소스 필터를 알고 있어 events에 남겼다.
- 오프라인 저장처럼 데이터 출처가 둘이 되는 기능이 생기면, 그 기능 폴더 안에만 계층을 나누는 것을 검토한다.
