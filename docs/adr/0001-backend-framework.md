# 0001. 백엔드 프레임워크: NestJS (Fastify 어댑터)

- 상태: 채택

## 배경

- NestJS: 모듈·DI·데코레이터로 구조가 정해져 있고 생태계가 넓다. 추상화가 많아 작은 서비스에는 무겁다.
- Fastify(어댑터): 빠르고 스키마 기반 검증이 내장돼 있다. 플러그인 방식에 익숙해져야 한다.

## 결정

백엔드는 NestJS 에 `@nestjs/platform-fastify` 어댑터를 붙여 쓴다(`apps/backend`).

## 결과

- Express 전용 API 를 쓰지 않는다.
- e2e 에서는 `app.getHttpAdapter().getInstance().ready()` 를 기다려야 라우트가 뜬다.
- 같은 앱에서 API(`main.ts`)와 HTTP 서버 없는 전달 워커(`main.consumer.ts`)를 띄운다.
