---
paths:
  - 'apps/backend/src/**'
  - 'apps/backend/test/**'
  - 'apps/backend/http/**'
---

# API 테스트 규칙

엔드포인트를 추가·변경할 때 따른다. 작성 규칙은 `api.md`.

## 실행

| 명령                             | 대상                          | 선행                                                                 |
| -------------------------------- | ----------------------------- | -------------------------------------------------------------------- |
| `pnpm test` (루트)               | `src/**/*.spec.ts` + 커버리지 | `pnpm docker:up && pnpm db:deploy` (adapter 통합 테스트가 DB를 쓴다) |
| `pnpm --filter backend test:e2e` | `test/**/*.e2e-spec.ts`       | `pnpm docker:up && pnpm db:deploy`                                   |

- 커버리지는 lines·branches·functions·statements 모두 90% 이상(`vitest.config.mts` `thresholds`). 미만이면 테스트를 더 쓴다. 임계값을 낮추거나 `exclude`에 파일을 넣어 맞추지 않는다.

## 계층별 테스트

파일 옆 `*.spec.ts`. 예시는 `src/modules/sources/`.

| 계층       | 방식                                                                                                                                    | 예                                          |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| domain     | 순수 함수 유닛. mock 없음. 시각은 `now` 인자로 고정                                                                                     | `domain/slug.spec.ts`                       |
| service    | port 인터페이스를 구현한 in-memory fake 클래스를 주입(`class FakeX implements XRepository`). `vi.fn()` 덩어리로 port를 흉내 내지 않는다 | `source.service.spec.ts`                    |
| adapter    | docker postgres 위 통합 테스트. `beforeAll`에서 자기 user·project를 만들고 `afterAll`에서 지운다                                        | `adapters/prisma-source.repository.spec.ts` |
| controller | service를 `vi.fn()` mock으로 두고 경로·쿼리·본문을 service에 그대로 넘기는지, 반환값을 그대로 내는지만 본다                             | `source.controller.spec.ts`                 |

## e2e

`test/<prefix>.e2e-spec.ts`. 예시는 `test/sources.e2e-spec.ts`. 헬퍼는 `test/support.ts`.

| 헬퍼              | 용도                                                                                                                                                                        |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `createTestApp()` | 앱을 띄운다. Fastify `ready()`와 127.0.0.1 listen까지 한다. 모듈 구성을 바꿔야 할 때(테스트 전용 라우트 등, `auth.e2e-spec.ts`)만 직접 만들고 그때도 이 두 가지를 따라 한다 |
| `t.login()`       | 새 user를 만들고 `{ token, user_id }`를 준다(구글 검증은 가짜)                                                                                                              |
| `t.http()`        | supertest 요청. 인증은 `.set({ Authorization: \`Bearer ${token}\` })`                                                                                                       |
| `t.prisma`        | 준비 데이터(plan 변경, project 생성) 넣기                                                                                                                                   |
| `errorOf(res)`    | 오류 본문을 `{ code, message }` 타입으로 읽기                                                                                                                               |
| `t.close()`       | `afterAll`에서 앱 종료                                                                                                                                                      |

| e2e 필수 케이스  | 기대                                                         |
| ---------------- | ------------------------------------------------------------ |
| 표시 없는 라우트 | `@Public`·`@Authenticated` 없으면 403                        |
| 남의 리소스      | 남의 project(project 리소스면 다른 project)의 리소스는 404   |
| 커서 페이징      | 목록을 커서로 두 페이지 순회하면 마지막 `next_cursor`가 null |

## .http

엔드포인트를 추가·변경하면 같은 커밋에 `http/<컨트롤러 prefix>.http`도 고친다. IntelliJ HTTP Client 형식. 예시는 `http/sources.http`.

| 항목      | 규칙                                                                                                                |
| --------- | ------------------------------------------------------------------------------------------------------------------- |
| 제목      | 요청마다 `### 한국어 한 줄`                                                                                         |
| 호스트    | `{{baseUrl}}`                                                                                                       |
| 인증      | `Authorization: Bearer {{token}}`. `token`은 `auth.http`의 로그인 응답 핸들러가 전역 변수로 저장                    |
| 비밀 값   | 구글 `idToken` 등은 `http/http-client.private.env.json`(git 제외)에 `{ "local": { "idToken": "..." } }`             |
| 공개 값   | `http/http-client.env.json`                                                                                         |
| 경로 id   | 같은 파일 첫 요청(목록)의 응답 핸들러가 전역 변수로 저장. env 파일에 고정하지 않는다(autoincrement라 DB마다 다르다) |
| 파일 의존 | 파일 사이 의존은 `token`뿐                                                                                          |

추가·변경한 `.http`는 서버를 띄우고 실제로 실행해 상태 코드·본문을 확인한다.

```sh
docker run --rm -v "$PWD/http:/workdir" jetbrains/intellij-http-client \
  --env-file http-client.env.json --env local \
  -V baseUrl=http://host.docker.internal:3001 -V token=<JWT> -L VERBOSE <파일>
```

구글 로그인 없이 확인할 때는 `.env`의 `JWT_SECRET`으로 시드 유저 JWT(`{ sub: '<user id>' }`)를 만들어 `token`으로 넘긴다.
