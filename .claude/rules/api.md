---
paths:
  - 'apps/backend/src/**'
---

# API 작성 규칙

RESTful. 리소스는 URL, 행위는 HTTP 메서드. 여기 없는 형식을 새로 만들지 않는다. 근거는 `context-notes.md` "API 형식" 절.

표준 예시: `src/modules/sources/`(`source.controller.ts`, `dto/get-source.dto.ts`, `dto/create-source.dto.ts`). 인그레스는 `src/modules/ingress/`.

## 아키텍처

헥사고날(포트·어댑터). 클린 아키텍처처럼 엔티티 클래스·매퍼·유스케이스 클래스를 따로 두지 않고, CQRS·이벤트 소싱도 쓰지 않는다. service가 유스케이스이고 데이터는 Prisma 생성 타입을 그대로 쓴다. 근거는 `docs/adr/0004-code-structure.md`.

```
controller → service → port ← adapter → infra(Prisma·Valkey)
                 ↘ domain(순수 함수)
```

API 하나를 만들 때 둘 곳 (`src/modules/<기능>/`, 예: `sources`)

| 계층       | 파일 (sources 예)                               | 하는 일                                                            |
| ---------- | ----------------------------------------------- | ------------------------------------------------------------------ |
| dto        | `dto/create-source.dto.ts`, `get-source.dto.ts` | 요청 검증, Swagger 스키마                                          |
| controller | `source.controller.ts`                          | DTO 받기 → service 한 번 호출 → 반환                               |
| service    | `source.service.ts`                             | 유스케이스와 규칙(플랜 상한, 404·400 판단). port만 주입            |
| domain     | `domain/slug.ts`, `domain/signature-config.ts`  | 순수 함수. Nest·DB 모름. 시각은 `now: Date` 인자                   |
| port       | `ports/source.repository.ts`                    | 인터페이스와 주입 토큰                                             |
| adapter    | `adapters/prisma-source.repository.ts`          | port 구현. 여기서만 `@prisma/client` 런타임·`ioredis`·`@/infra/**` |
| module     | `source.module.ts`                              | `{ provide: <PORT 토큰>, useClass: <Adapter> }`로 묶기             |

- 필요한 계층 폴더만 만든다(예: `health`는 컨트롤러만).
- 다른 기능의 port는 그 기능의 Nest 모듈을 import해 주입받는다. 다른 기능의 service·adapter는 import하지 않는다.
- `apps/backend/eslint.config.mjs`가 경계를 검사한다. 걸리면 규칙을 완화하지 말고 코드를 옮긴다.
- 계층별 import 허용 표 전체는 `ARCHITECTURE.md` "3. 백엔드 계층".

## 금지

- PUT
- URL에 동사 (상태를 바꾸는 액션만 예외, 아래 표)
- id만으로 조회 (소유 조건 없이)
- 커스텀 예외 클래스
- `@Exclude`·`ClassSerializerInterceptor`
- 비밀 컬럼을 읽은 뒤 응답에서 빼기 (애초에 `select`·`omit`으로 읽지 않는다)
- class-validator로 JSON 컬럼 중첩 검증
- 컨트롤러 안의 분기·조회·트랜잭션
- 플랜 상한을 가드에서 검사

## URL

| 종류             | 형태                                                                                                                                   |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| project          | `/projects`(내 목록·생성), `/projects/:projectId`                                                                                      |
| project 리소스   | `/projects/:projectId/<복수 명사>` — `sources`, `destinations`, `connections`, `api-keys`, `events`, `deliveries`, `rejected-requests` |
| 상태 바꾸는 액션 | `POST .../:id/<동사>` — `deliveries/:id/retry`, `events/:id/replay`, `subscription/cancel`                                             |
| 예외             | `/in/:sourceSlug`, `/auth/*`, `/users/me`, `/users/me/usage`, `/users/me/subscription`(예정), `/health`                                |

- 여러 단어는 kebab-case.
- 조직 모델은 없다(2026-11-17 제거). user가 project를 직접 소유하고 plan은 user에 붙는다.

| 메서드 | 용도      | 성공 응답                          |
| ------ | --------- | ---------------------------------- |
| GET    | 목록·단건 | 200                                |
| POST   | 생성      | 201 + 행                           |
| POST   | 액션      | 200 + 갱신된 행 (`@HttpCode(200)`) |
| PATCH  | 부분 수정 | 200 + 행                           |
| DELETE | 삭제      | 204 빈 본문                        |

| 이름                                 | 형태            | 예                                         |
| ------------------------------------ | --------------- | ------------------------------------------ |
| 폴더, 컨트롤러 prefix 끝, `@ApiTags` | 같은 단어(복수) | `sources`                                  |
| 클래스·파일                          | 단수            | `SourceController`, `source.controller.ts` |

## 인증·권한

| 항목        | 규칙                                                                                                     |
| ----------- | -------------------------------------------------------------------------------------------------------- |
| 라우트 표시 | 모든 라우트에 `@Public()` 또는 `@Authenticated()`. 둘 다 없으면 전역 가드가 403. `/health`도 `@Public()` |
| 주체        | JWT(user), api_key(project 고정). 핸들러는 `@Actor()`로 받는다                                           |
| 탈퇴한 user | 서명이 맞는 JWT라도 user 행이 없으면 가드가 401 `unauthenticated`. 탈퇴는 `DELETE /users/me`(ADR 0014)    |
| 역할        | 없다. 소유자가 전부 할 수 있다                                                                           |
| 소유 검사   | `:projectId` 가드가 project의 user_id를 JWT user와, api_key면 키의 project_id와 대조                     |
| 조회 조건   | 목록·단건 모두 소유 조건. project는 `user_id`, project 리소스는 `project_id`                             |
| 플랜 상한   | service에서 403 `plan_limit`. 값은 `src/common/plan-limits.ts`                                           |

```ts
type Actor =
	| { kind: 'user'; user_id; project_id } // project_id는 :projectId 없는 라우트(/users/me, /projects)에서 null
	| { kind: 'api_key'; user_id; project_id; api_key_id };
```

- 남의 것·없는 것·숫자 아닌 id는 모두 **404** `project_not_found`. 존재를 노출하지 않으려는 것이다. 403 `forbidden`은 접근 규칙이 없는 라우트에만 남는다.

| 플랜 상한             | free                                                                            | 유료   |
| --------------------- | ------------------------------------------------------------------------------- | ------ |
| project 수            | 1                                                                               | 무제한 |
| source·destination 수 | project당 각 3                                                                  | 무제한 |
| 월 포함량 초과        | 받아서 저장, delivery는 held. `FREE_HOLD_LIMIT`까지 넘으면 429 `usage_exceeded` | —      |

- "세고 → 비교하고 → 만드는" 상한 검사는 소유 user 행을 `FOR UPDATE`로 잠근 트랜잭션 안에서 tx 클라이언트로만 한다. 동시 생성으로 상한을 넘지 않게 하려는 것이다. service가 check 함수를 넘기고 adapter가 잠근 상태로 부른다(`project`·`source`·`destination` adapter).

## 요청

| 항목          | 규칙                                                                                            |
| ------------- | ----------------------------------------------------------------------------------------------- |
| 검증          | 전역 `ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true })`         |
| 본문 DTO      | class-validator + `@ApiProperty`(description·example). 파일 `<module>/dto/<동사>-<명사>.dto.ts` |
| 경로 파라미터 | DTO로 받는다. `<리소스>ParamDto extends ProjectParamDto`, 숫자는 `@Type(() => Number)`          |
| 필드 이름     | 요청·응답 모두 snake_case. DB 컬럼·Prisma 타입과 같아 매퍼가 없다                               |
| JSON 컬럼     | `signature_config`, `headers`는 zod 스키마로 파싱. `@IsZod(schema)`(`common/http/zod.ts`)       |
| 목록 쿼리     | `cursor`(선택), `limit`(기본 50, 최대 200), 모듈별 필터. 정렬은 `id DESC` 고정                  |

## 응답

| 종류      | 형태                                                                                     |
| --------- | ---------------------------------------------------------------------------------------- |
| 단건      | Prisma 행 그대로. 래퍼 없음                                                              |
| 목록      | `{ data: T[], next_cursor: string \| null }`. next_cursor는 마지막 행 id, 더 없으면 null |
| 목록+총계 | 이벤트·거부 기록·전달 목록만 `total: number \| null`을 더한다(`CountedPage`)             |
| BigInt id | event·delivery·attempt id와 커서는 문자열. 전역 직렬화기가 `bigint → string`             |

- `total`은 cursor 없는 첫 쪽에서만 같은 필터로 COUNT한다. cursor가 있으면 세지 않고 null.
- 비밀 컬럼 `signing_secret_enc`, `billing_key_enc`, `key_hash`는 `select`·`omit`으로 뺀다.
- 예외는 `destination.headers_enc`. adapter가 복호화하고 service가 비밀 값을 가려서 낸다.
- 받은 웹훅 내용(`event`의 `path`·`query`·`source_ip`·`headers`·`body`, `rejected_request.headers`, `delivery_attempt.response_body`)도 예외다. 이름에 `_enc`가 없지만 암호문이고, adapter가 복호화해 같은 이름의 평문 필드로 채워 낸다. 근거는 `docs/adr/0008-payload-encryption.md`.
- 플랜 보존 기간(`RETENTION_DAYS`)이 지난 기록은 지우지 않는다. 이벤트·거부 기록·전달 목록은 `expired: true`로 남긴다. 이벤트는 요청 줄(`path`·`query`)만 복호화해 두고 `source_ip`·`headers`는 비워 내고, 거부 기록의 `headers`도 비워 낸다. 이벤트 상세·본문·리플레이와 전달 상세·재시도는 410 `<리소스>_expired`. 기준 시각은 service가 `retentionCutoff(plan, now)`로 정한다. 근거는 `docs/adr/0013-retention-hide-instead-of-delete.md`.
- api_key 원문은 생성 응답에서 한 번만 준다.

## 오류

```ts
throw new NotFoundException({ code: 'source_not_found', message: '소스가 없습니다.' });
// 본문: { code, message }. code는 snake_case 기계용, message는 한국어 사람용
// 검증 실패: { code: 'validation_failed', message, details: [{ field, message }] }
```

- Nest 내장 예외에 객체를 넘긴다. 전역 예외 필터가 그대로 내보내고, 객체 없이 던진 예외는 상태 코드별 기본 code로 바꾼다.

| 상태 | code                                       |
| ---- | ------------------------------------------ |
| 400  | `validation_failed`                        |
| 401  | `unauthenticated` (토큰·키 없음·만료·폐기) |
| 403  | `forbidden`, `plan_limit`                  |
| 404  | `<리소스>_not_found`                       |
| 409  | `<리소스>_conflict` (slug 중복 등)         |
| 410  | `<리소스>_expired` (플랜 보존 기간 지남)   |
| 413  | `payload_too_large`                        |
| 429  | `rate_limited`, `usage_exceeded`           |

인그레스 `/in/:slug` 응답

| 경우                     | 응답                     |
| ------------------------ | ------------------------ |
| POST·PUT·PATCH·DELETE 외 | 405 `method_not_allowed` |
| 서명 실패                | 401 `invalid_signature`  |
| 소스 없음                | 404                      |
| project 정지             | 403 `project_suspended`  |
| 연결 없는 소스           | 409 `no_connection`      |

- 발신자에게 이 이상을 알려주지 않는다. 거부 세부(서명 헤더 없음·불일치·시각 초과)는 거부 기록에만 남긴다.
- 뒤에 붙은 경로와 쿼리는 저장했다가 전달할 때 목적지 주소에 붙인다.

## 컨트롤러

- DTO 받기 → service 한 번 호출 → 반환. 계층은 위 "아키텍처" 절.
- 라우트마다 `@ApiOperation({ summary })` 한국어 한 줄, 오류는 `@ApiResponse` 상태별. Bearer는 Swagger 전역 설정이라 붙이지 않는다.
- 인그레스만 본문을 파싱하지 않은 바이트로 받는다(`common/http/ingress-body.ts`, 10MiB 상한). 컨트롤러는 `readIngressRequest(request)`로 읽어 service를 한 번 부른다.
- 가드는 project 소유자 조회가 필요해 `modules/auth/`에 두고 port만 주입받는다. 전역 설정(ValidationPipe, 예외 필터, BigInt 직렬화, Swagger)은 `common/`에 port 의존 없이 둔다.
