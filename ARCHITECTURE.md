# 아키텍처

munjigi 의 구조와 규칙. 선택 이유는 [`docs/adr/`](docs/adr/) 에 있다.

## 1. 구성

| 앱         | 역할                                                                                                               | 포트              | 위치            |
| ---------- | ------------------------------------------------------------------------------------------------------------------ | ----------------- | --------------- |
| 백엔드 API | 관리 API, 인그레스(`POST /in/:sourceSlug`), `/health`, Swagger(`/docs`). 진입점 `src/main.ts`(`AppModule`)         | `PORT`, 기본 3001 | `apps/backend`  |
| 전달 워커  | 전달 큐를 읽어 목적지로 보내고 보존 배치를 돌린다. HTTP 서버 없음. 진입점 `src/main.consumer.ts`(`ConsumerModule`) | 없음              | `apps/backend`  |
| 프론트엔드 | 랜딩과 대시보드(SPA)                                                                                               | 개발 서버 3000    | `apps/frontend` |
| 모바일 앱  | 대시보드·요금 안내를 담는 Android·iOS 앱(Expo, ADR 0009~0012). 결제·플랜 변경은 없다                                | Metro 8081        | `apps/mobile`   |

앱 간 통신

- 프론트엔드는 axios 로 같은 도메인의 `/api` 를 부른다. 개발 서버에서는 Vite 프록시가 `/api` 를 떼어 `VITE_API_TARGET`(없으면 `http://localhost:3001`)으로 넘긴다. 배포 환경에서는 CloudFront 함수 `infra/frontend/functions/api-strip-prefix.js` 가 같은 일을 한다.
- 모바일 앱은 `/api` 를 거치지 않고 API 호스트를 직접 부른다(`EXPO_PUBLIC_API_URL`, 운영 `https://api.munjigi.dev`). 네이티브 앱이라 CORS 가 필요 없다.
- API 와 전달 워커는 직접 통신하지 않는다. API(인그레스·재시도·재전송)가 Valkey 스트림에 넣고 워커가 읽는다.

배포 단위

- 모듈형 모놀리식. 백엔드 이미지 하나(`apps/backend/Dockerfile`)를 API 와 전달 워커 두 진입점으로 띄운다. 프론트엔드는 정적 파일로 배포한다. 모바일 앱은 EAS 클라우드에서 빌드해 Android 는 Play, iOS 는 TestFlight 에 낸다(`deploy-mobile.yml`, 손으로 실행).

데이터 저장소

- PostgreSQL. API 와 전달 워커가 Prisma 로 쓴다(`DATABASE_URL`). 스키마와 마이그레이션은 `apps/backend/prisma/`. 테이블 명세는 [`DATABASE.md`](DATABASE.md).
- Valkey. 인그레스 사용량 카운터, 전달 큐(스트림), 목적지 보호 상태를 둔다(`REDIS_URL`). API 와 전달 워커가 같이 쓴다.

환경변수

- 백엔드: `DATABASE_URL`, `REDIS_URL`, `PORT`, `NODE_ENV`, `LOG_LEVEL`, `JWT_SECRET`, `GOOGLE_CLIENT_ID`, `APP_URL`, `ENCRYPTION_KEY`, `ALLOW_PRIVATE_DESTINATIONS`, `SEED_EMAIL`(시드 전용). 예시는 `apps/backend/.env.example`.
- 프론트엔드: `VITE_INGRESS_URL`, `VITE_GOOGLE_CLIENT_ID`, `VITE_DEV_TOKEN`(개발용 로그인), `VITE_API_TARGET`(개발 서버 프록시 대상). 예시는 `apps/frontend/.env.example`.
- 모바일 앱: `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`(백엔드 `GOOGLE_CLIENT_ID` 와 같은 웹 client), `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID`(iOS 전용, `app.config.ts` 가 URL scheme 으로도 쓴다), `EXPO_PUBLIC_DEV_TOKEN`(개발용 로그인). 로컬 예시는 `apps/mobile/.env.example`, EAS 빌드 값은 `apps/mobile/eas.json` 프로필 `env`.
- 새 환경변수는 해당 앱의 `.env.example` 과 루트 `turbo.json` 의 `globalEnv` 에 같이 넣는다.

## 2. 디렉터리 구조

```
munjigi/
├── apps/
│   ├── backend/                     # NestJS API·전달 워커
│   │   ├── src/
│   │   │   ├── main.ts              # API 진입점 (AppModule, Fastify)
│   │   │   ├── main.consumer.ts     # 전달 워커 진입점 (ConsumerModule, HTTP 없음)
│   │   │   ├── app.module.ts        # API 루트 모듈
│   │   │   ├── consumer.module.ts   # 워커 루트 모듈
│   │   │   ├── common/              # 전역 설정, 데코레이터, 플랜 상한 (port 의존 없음)
│   │   │   │   ├── auth/            # @Public·@Authenticated·@Actor 데코레이터
│   │   │   │   └── http/            # ValidationPipe, 예외 필터, BigInt 직렬화, 페이지네이션, zod, 인그레스 본문
│   │   │   ├── infra/               # 외부 자원 클라이언트
│   │   │   │   ├── prisma/          # PrismaService
│   │   │   │   ├── valkey/          # ValkeyService (ioredis)
│   │   │   │   └── cipher/          # AES-256-GCM 암복호화
│   │   │   └── modules/
│   │   │       └── <기능>/          # 기능 하나 (예: sources). 모듈·컨트롤러·service 파일은 여기에
│   │   │           ├── domain/      # 순수 함수
│   │   │           ├── ports/       # 인터페이스와 주입 토큰
│   │   │           ├── adapters/    # port 구현 (Prisma·Valkey·외부 HTTP)
│   │   │           └── dto/         # 요청·응답 DTO
│   │   ├── test/                    # e2e (*.e2e-spec.ts)
│   │   ├── prisma/                  # schema.prisma, migrations/, seed
│   │   ├── http/                    # IntelliJ HTTP Client 요청 파일 (컨트롤러 prefix 별)
│   │   ├── Dockerfile               # API·워커·마이그레이션 이미지
│   │   └── .env.example
│   ├── frontend/                    # React SPA
│   │   ├── src/
│   │   │   ├── App.tsx              # 라우트 표
│   │   │   ├── main.tsx             # 진입점 (QueryClient, Router)
│   │   │   ├── api/                 # axios 인스턴스와 엔드포인트별 함수
│   │   │   ├── auth/                # 토큰 보관, 로그인 상태, 보호 라우트
│   │   │   ├── components/          # 두 화면 이상이 쓰는 컴포넌트
│   │   │   │   └── ui/              # shadcn/ui 컴포넌트
│   │   │   ├── layout/              # 공개 틀과 대시보드 셸
│   │   │   ├── lib/                 # 유틸리티
│   │   │   ├── pages/
│   │   │   │   └── <화면>/          # 화면 하나 (예: sources). 전용 컴포넌트·테스트 포함
│   │   │   └── test/                # Vitest 셋업, MSW 핸들러, renderApp
│   │   └── .env.example
│   └── mobile/                      # Expo(React Native) Android·iOS 앱
│       ├── src/
│       │   ├── app/                 # expo-router 라우트만 (_layout.tsx 가 QueryClient 제공)
│       │   ├── features/
│       │   │   └── <기능>/          # 기능 하나 (예: deliveries). api.ts, 컴포넌트, 훅, 순수 함수
│       │   └── shared/              # 특정 기능을 모르는 코드
│       │       ├── api/             # axios 인스턴스, QueryClient, 토큰 보관
│       │       ├── ui/              # 공용 컴포넌트
│       │       └── lib/             # 시각 계산 같은 순수 함수
│       ├── __tests__/               # jest-expo 테스트 (src/app 밖이라 라우트로 안 잡힌다)
│       ├── test/                    # 테스트 도우미 (MSW 서버, renderApp)
│       ├── app.json                 # Expo 설정 (패키지·번들 ID dev.munjigi.app)
│       └── app.config.ts            # app.json 에 iOS 구글 로그인 URL scheme 을 더한다
├── packages/
│   ├── eslint-config/               # 공유 ESLint 설정 (base·nestjs·react·react-native·prettier)
│   └── typescript-config/           # 공유 tsconfig (base·nestjs·expo)
├── infra/                           # Terraform
│   ├── bootstrap/                   # 로컬에서 한 번 apply (CI 용 역할·상태 버킷)
│   ├── bootstrap-a/                 # 백엔드 계정 쪽 로컬 1회 apply
│   ├── backend/                     # ECS·ALB·ECR·SSM 파라미터(비밀 값)
│   └── frontend/                    # S3·CloudFront·DNS
│       └── functions/               # CloudFront 함수 (SPA rewrite, /api 접두사 제거)
├── .github/
│   ├── workflows/                   # ci, terraform, deploy-backend, deploy-frontend, deploy-mobile
│   └── scripts/                     # 워크플로 공용 스크립트
├── docs/adr/                        # 결정 기록
├── docker-compose.yml               # 로컬 postgres·valkey
├── turbo.json                       # 작업 그래프와 globalEnv
└── pnpm-workspace.yaml              # 워크스페이스
```

## 3. 백엔드 계층

헥사고날. 모든 기능 모듈이 같은 구조다. 기능에 내용이 없는 계층 폴더는 두지 않는다(예: `health` 는 컨트롤러만).

| 계층                        | 위치                          | 책임                                                              | import 해도 되는 것                                                |
| --------------------------- | ----------------------------- | ----------------------------------------------------------------- | ------------------------------------------------------------------ |
| 컨트롤러                    | `<기능>/<이름>.controller.ts` | DTO 받기 → service 한 번 호출 → 반환. 분기·조회·트랜잭션 없음     | service, `dto/`, `common/`                                         |
| service·worker·runner·guard | `<기능>/*.service.ts` 등      | 유스케이스와 규칙(플랜 상한 등). `ports/` 인터페이스만 주입받는다 | `ports/`, `domain/`, `dto/`, `common/`, Prisma 타입(`import type`) |
| domain                      | `<기능>/domain/`              | 순수 함수. 시각은 `now: Date` 인자                                | 다른 `domain/`, Node 내장 모듈, zod, Prisma 타입(`import type`)    |
| ports                       | `<기능>/ports/`               | 인터페이스와 주입 토큰                                            | Prisma 타입(`import type`), `domain/`                              |
| adapters                    | `<기능>/adapters/`            | port 구현. DB·Valkey·외부 HTTP                                    | `ports/`, `domain/`, `@prisma/client`, `ioredis`, `@/infra/**`     |
| infra                       | `src/infra/`                  | Prisma·Valkey·암호화 클라이언트                                   | 외부 라이브러리                                                    |
| common                      | `src/common/`                 | 전역 파이프·필터·인터셉터·데코레이터·플랜 상한. port 의존 없음    | 외부 라이브러리                                                    |

- `@prisma/client` 런타임 import, `ioredis`, `@/infra/**` 는 `adapters/` 와 `infra/` 에서만 쓴다.
- `domain/` 은 `@nestjs/*` 와 `adapters/` 를 import 하지 않는다.
- 도메인 클래스·매퍼를 만들지 않는다. Prisma 생성 타입을 그대로 쓴다.
- `apps/backend/eslint.config.mjs` 가 이 경계를 검사한다. 걸리면 코드를 옮긴다.
- 경로 별칭은 `@/*` 하나다.

의존 방향

```
controller → service → ports ← adapters → infra
                 ↘ domain
```

기능 간 호출

- 다른 기능의 port 는 그 기능의 Nest 모듈을 import 해서 주입받는다(예: `ingress`·`events`·`deliveries` 가 `DeliveryQueueModule` 을 import 해 전달 큐 port 를 쓴다).
- 다른 기능의 `domain/`·`dto/` 는 직접 import 해서 쓴다. 다른 기능의 service·adapters 를 import 하는 곳은 없다.
- 모듈 연결: `<기능>.module.ts` 가 `{ provide: <PORT 토큰>, useClass: <Adapter> }` 로 port 와 adapter 를 묶는다. API 는 `app.module.ts`, 워커는 `consumer.module.ts` 에 등록한다.

## 4. 요청 흐름

`GET /health`

1. 클라이언트. 프론트엔드에서는 `/api/health` 로 부르고 Vite 프록시(개발) 또는 CloudFront 함수(배포)가 `/api` 를 뗀다.
2. Fastify 어댑터(`main.ts`).
3. 전역 가드 `AuthGuard`(`modules/auth`, `APP_GUARD`). `@Public()` 이라 통과한다. `@Public()`·`@Authenticated()` 가 둘 다 없으면 403.
4. 전역 인터셉터 `BigIntInterceptor`, 전역 `ValidationPipe`(`common/configure-app.ts` 에서 등록).
5. `HealthController.check()`(`modules/health`). service·port 없이 `{ status: 'ok' }` 를 돌려준다.
6. 예외가 나면 전역 `HttpExceptionFilter` 가 `{ code, message }` 형식으로 응답한다.

## 5. 프론트엔드

- 화면: `src/pages/<화면>/`. 화면 전용 컴포넌트와 테스트는 그 안에 둔다. 라우트는 `src/App.tsx` 에 한 줄씩 추가한다.
- 공용 컴포넌트: 두 화면 이상이 쓰게 되면 `src/components/` 로 올린다. 기본 UI 는 `src/components/ui/`(shadcn/ui).
- API 호출: `src/api/` 의 엔드포인트별 함수. 응답 필드 이름은 백엔드 그대로(snake_case), 매퍼 없음.
- 인증: `src/auth/`. 토큰은 localStorage, 401 이면 토큰을 지우고 `/login` 으로.
- 서버 상태: TanStack Query. 그 밖의 상태는 URL 뿐이고 전역 스토어를 두지 않는다.
- 스타일: Tailwind CSS. 색·글꼴 토큰은 `src/index.css` 의 CSS 변수 한 곳.
- 테스트: Vitest + Testing Library, API 는 MSW(`src/test/`).

## 6. 모바일 앱

기능별 구조(ADR 0011). 클린 아키텍처처럼 UseCase·Repository 계층을 두지 않는다. 비즈니스 규칙은 백엔드에 있고 서버 상태 캐시는 TanStack Query 가 맡는다.

| 위치                  | 담는 것                                                              | import 해도 되는 것                        |
| --------------------- | -------------------------------------------------------------------- | ------------------------------------------ |
| `src/app/`            | expo-router 라우트 파일. 화면을 짜고 로그인 가드(`_layout.tsx`)를 둔다 | `features/`, `shared/`, 외부 라이브러리    |
| `src/features/<기능>/` | API 함수·타입(`api.ts`), 컴포넌트, React Query 훅, 표시용 순수 함수 | 다른 `features/`, `shared/`, 외부 라이브러리 |
| `src/shared/`         | 특정 기능을 모르는 코드. `api/`(axios·QueryClient·토큰), `ui/`, `lib/` | 다른 `shared/`, 외부 라이브러리            |

- `shared` 가 `features`·`app` 을, `features` 가 `app` 을 import 하면 `apps/mobile/eslint.config.mjs` 가 막는다. 걸리면 코드를 옮긴다.
- 기능끼리는 서로의 API 함수·훅·컴포넌트를 직접 import 한다(예: connections 가 sources 의 `useSources` 를 쓴다).
- 여러 기능이 쓰게 된 코드는 특정 기능을 모르게 바꿀 수 있으면 `shared/` 로 올린다. 기능을 아는 채로 여러 곳에서 쓰면 그 기능에 둔다(예: 소스 필터를 아는 `events/FilterSheet`).
- 경로 별칭은 `@/*` 하나다(`src/*`). 같은 폴더 안은 `./` 로 import 한다.

의존 방향

```
app → features → shared
         ↺ (기능끼리)
```

그 밖의 규칙

- API 호출: `shared/api/client.ts` 의 axios 인스턴스가 `EXPO_PUBLIC_API_URL` 을 직접 부르고 토큰을 붙인다. 응답 필드 이름은 백엔드 그대로(snake_case), 매퍼 없음.
- 인증: 토큰과 고른 프로젝트 ID 는 `expo-secure-store`(`shared/api/token.ts`). 로그인 상태는 `features/auth/session.ts` 의 모듈 저장소이고, 로그아웃과 401 은 같은 `signOut` 으로 캐시를 비우고 토큰·프로젝트 ID 를 지워 로그인 화면으로 보낸다(`Stack.Protected`).
- 상태: 서버 상태는 TanStack Query(`shared/api/query-client.ts` 하나). 고른 프로젝트는 `features/projects/project.tsx` 의 Context, 화면 사이 값은 라우트 파라미터. 전역 스토어를 두지 않는다.
- 스타일: React Native `StyleSheet`.
- 테스트: jest-expo + Testing Library(`__tests__/`), API 는 MSW(`test/server.ts`), 화면은 `test/render-app.tsx` 로 라우터째 렌더한다.

## 7. 새 기능 추가

백엔드

1. `apps/backend/src/modules/<기능>/` 를 만든다. 필요한 계층 폴더(`domain/`, `ports/`, `adapters/`, `dto/`)만 만든다.
2. `<기능>.module.ts` 에서 port 와 adapter 를 묶고 `app.module.ts`(API) 또는 `consumer.module.ts`(워커)에 등록한다.
3. 라우트마다 `@Public()` 또는 `@Authenticated()` 를 붙인다.
4. 테이블이 필요하면 `prisma/schema.prisma` 를 고치고 `pnpm db:migrate` 로 마이그레이션을 만든다.
5. 엔드포인트를 추가·변경하면 `http/<컨트롤러 prefix>.http` 도 고친다.
6. 유닛 테스트는 파일 옆 `*.spec.ts`, e2e 는 `test/<prefix>.e2e-spec.ts`.

프론트엔드

1. `apps/frontend/src/pages/<화면>/` 에 화면을 만들고 `App.tsx` 에 라우트를 추가한다.
2. API 함수는 `src/api/<리소스>.ts` 에 둔다.
3. 테스트는 화면 폴더 안 `*.test.tsx`, API 는 `src/test/` 의 MSW 핸들러로 흉내 낸다.

모바일 앱 (ADR 0011)

1. 기능 코드는 `apps/mobile/src/features/<기능>/` 에 둔다. API 함수와 타입은 `api.ts`.
2. 화면은 `src/app/` 에 라우트 파일로 추가한다. 라우트 파일은 `features/` 와 `shared/` 를 import 해서 화면을 짠다.
3. 특정 기능을 모르는 코드만 `src/shared/` 에 둔다. `shared` 는 `features`·`app` 을, `features` 는 `app` 을 import 하지 않는다(`eslint.config.mjs` 가 검사).
4. 테스트는 `__tests__/`, API 는 `test/server.ts` 의 MSW 로 흉내 낸다.

공유 타입

- 앱 사이 공유 타입 패키지는 없다. 프론트엔드는 백엔드 응답 필드 이름(snake_case)을 그대로 쓴다. `packages/` 에는 공유 lint·tsconfig 설정만 있다.

결정 변경

- 이 문서의 구성 결정을 바꾸면 기존 ADR 을 고치지 않고 `docs/adr/` 에 다음 번호로 새 ADR 을 추가한다.
