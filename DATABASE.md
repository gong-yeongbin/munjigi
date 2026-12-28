# 데이터베이스

PostgreSQL 테이블 명세. 원본은 [`apps/backend/prisma/schema.prisma`](apps/backend/prisma/schema.prisma)와
[`migrations/`](apps/backend/prisma/migrations/)이고, 이 문서는 그것을 옮겨 적은 것이다. 스키마를 바꾸면 같은 커밋에서 이 문서도 고친다.
DB·ORM 선택 이유는 [`docs/adr/0006-database-orm.md`](docs/adr/0006-database-orm.md).

공통

- 테이블·컬럼 이름은 snake_case 단수. API 응답 필드 이름과 같다.
- 시각은 모두 `timestamptz(3)`. `updated_at`은 Prisma `@updatedAt`이 갱신한다.
- `_enc` 컬럼은 AES-256-GCM 암호문이다. 조회할 때 `select`·`omit`으로 뺀다(예외 `destination.headers_enc`).
- 받은 웹훅 내용(`event`의 `path`·`query`·`source_ip`·`headers`·`body`, `rejected_request.headers`, `delivery_attempt.response_body`)은 이름에 `_enc`가 없지만 AES-256-GCM 암호문 `bytea`(iv 12B + tag 16B + 암호문)다. adapter가 복호화해 같은 이름의 평문 필드로 낸다([`docs/adr/0008-payload-encryption.md`](docs/adr/0008-payload-encryption.md)).
- 끝없이 늘어나는 테이블(`event`, `delivery`, `delivery_attempt`, `rejected_request`)은 id가 `bigint`다. API는 문자열로 낸다.
- enum 값은 소문자. API 응답에도 그대로 나간다.

## 1. 관계

```mermaid
erDiagram
    user ||--o{ user_identity : ""
    user ||--o{ project : ""
    user ||--o| subscription : ""
    user ||--o{ usage_period : ""
    project ||--o{ source : ""
    project ||--o{ destination : ""
    project ||--o{ event : ""
    project ||--o{ rejected_request : ""
    source ||--o{ connection : ""
    destination ||--o{ connection : ""
    source |o--o{ event : ""
    source |o--o{ rejected_request : ""
    event ||--o{ delivery : ""
    destination |o--o{ delivery : ""
    connection |o--o{ delivery : ""
    delivery ||--o{ delivery_attempt : ""
    subscription ||--o{ payment : ""
    usage_period |o--o{ payment : ""
```

삭제 시 동작

| 부모 → 자식                                                                        | ON DELETE                                     |
| ---------------------------------------------------------------------------------- | --------------------------------------------- |
| project → source, destination, event, rejected_request                             | CASCADE                                       |
| source → connection, destination → connection                                      | CASCADE                                       |
| event → delivery, delivery → delivery_attempt                                      | CASCADE                                       |
| source → event, source → rejected_request                                          | SET NULL (기록은 남는다)                      |
| destination → delivery, connection → delivery                                      | SET NULL (대기 중이던 건은 canceled로 닫는다) |
| usage_period → payment                                                             | SET NULL                                      |
| user → user_identity, project, subscription, usage_period / subscription → payment | RESTRICT                                      |

## 2. enum

| enum                 | 값                                                                                                                                               | 설명                                                                                                                                                                                                        |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Plan`               | `free`, `pro`, `business`                                                                                                                        | user의 현재 플랜                                                                                                                                                                                            |
| `SubscriptionPlan`   | `pro`, `business`                                                                                                                                | free가 없다. free user는 subscription 행이 없다                                                                                                                                                             |
| `SubscriptionStatus` | `active`, `past_due`, `canceled`                                                                                                                 |                                                                                                                                                                                                             |
| `IdentityProvider`   | `google`                                                                                                                                         |                                                                                                                                                                                                             |
| `PaymentStatus`      | `pending`, `paid`, `failed`                                                                                                                      |                                                                                                                                                                                                             |
| `DeliveryStatus`     | `pending`, `succeeded`, `failed`, `dead`, `canceled`, `held`                                                                                     | pending: 보낼 차례를 기다림. failed: 실패, 다시 보낼 예정. dead: 최대 시도를 넘겨 포기. canceled: 목적지·연결이 지워졌거나 사용자가 재시도를 취소. held: 연결 일시 정지·project 정지로 보류, 풀리면 pending |
| `RetryStrategy`      | `linear`, `exponential`                                                                                                                          | linear: 매번 같은 간격. exponential: interval × 2^(n-1)                                                                                                                                                     |
| `AttemptTrigger`     | `initial`, `automatic`, `manual`, `bulk_retry`, `unpause`                                                                                        | 시도 이유. initial: 처음 전달. automatic: 자동 재시도. manual·bulk_retry: 사용자가 다시 보냄. unpause: 일시 정지·project 정지가 풀려 이어서 보냄                                                            |
| `RejectionReason`    | `payload_too_large`, `project_suspended`, `no_connection`, `signature_missing`, `signature_mismatch`, `timestamp_out_of_range`, `usage_exceeded` | 인그레스가 거부한 이유. 발신자에게는 서명 세부 없이 401만 주고 세부는 여기에만 남는다                                                                                                                       |

## 3. 계정

### user

조직 없이 user가 project를 직접 소유한다(2026-11-17 조직 제거). plan도 user에 붙는다.

| 컬럼         | 타입           | NULL | 기본값  | 설명                                                                       |
| ------------ | -------------- | ---- | ------- | -------------------------------------------------------------------------- |
| `id`         | `serial`       |      | 자동    | PK                                                                         |
| `email`      | `varchar(255)` |      |         | UNIQUE                                                                     |
| `name`       | `varchar(100)` |      |         |                                                                            |
| `avatar_url` | `text`         | ✓    |         |                                                                            |
| `plan`       | `Plan`         |      | `free`  | 인그레스·가드가 보는 현재 적용 플랜. subscription을 조인하지 않으려고 둔다 |
| `is_admin`   | `boolean`      |      | `false` | 서비스 운영자. 값은 SQL로만 바꾼다                                         |
| `created_at` | `timestamptz`  |      | `now()` |                                                                            |
| `updated_at` | `timestamptz`  |      | `now()` |                                                                            |

### user_identity

| 컬럼               | 타입               | NULL | 기본값  | 설명      |
| ------------------ | ------------------ | ---- | ------- | --------- |
| `id`               | `serial`           |      | 자동    | PK        |
| `user_id`          | `integer`          |      |         | FK → user |
| `provider`         | `IdentityProvider` |      |         |           |
| `provider_user_id` | `varchar(255)`     |      |         |           |
| `created_at`       | `timestamptz`      |      | `now()` |           |

- UNIQUE `(provider, provider_user_id)`
- INDEX `(user_id)`

### project

user 아래 작업 단위. 소스·목적지·이벤트가 여기에 속한다.

| 컬럼                 | 타입           | NULL | 기본값  | 설명                                                                                                                          |
| -------------------- | -------------- | ---- | ------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `id`                 | `serial`       |      | 자동    | PK                                                                                                                            |
| `user_id`            | `integer`      |      |         | FK → user                                                                                                                     |
| `name`               | `varchar(100)` |      |         | 같은 user 안에서 대소문자 무시 유일                                                                                           |
| `suspended_at`       | `timestamptz`  | ✓    |         | 결제 실패로 plan이 내려가 project 수가 상한을 넘었을 때 채운다. 정지 중에는 수신·전달을 멈추고 데이터만 보관                  |
| `signing_secret_enc` | `text`         | ✓    |         | 전달 요청 서명(`X-Munjigi-Signature`) 키. 고객 서버가 알아야 해서 조회·교체가 된다. 예전 project는 NULL이고 처음 쓸 때 만든다 |
| `created_at`         | `timestamptz`  |      | `now()` |                                                                                                                               |
| `updated_at`         | `timestamptz`  |      | `now()` |                                                                                                                               |

- UNIQUE `(user_id, lower(name))` — 마이그레이션 SQL의 식 인덱스 `project_user_id_lower_name_key`. Prisma 스키마에는 없다.
- INDEX `(user_id)`

## 4. 수신·전달 설정

### source

웹훅을 받는 창구. 서명 검증은 선택.

| 컬럼                 | 타입           | NULL | 기본값  | 설명                                                                                          |
| -------------------- | -------------- | ---- | ------- | --------------------------------------------------------------------------------------------- |
| `id`                 | `serial`       |      | 자동    | PK                                                                                            |
| `project_id`         | `integer`      |      |         | FK → project                                                                                  |
| `slug`               | `varchar(20)`  |      |         | UNIQUE. 인그레스 URL `/in/:slug`. 서버가 만든 소문자+숫자 20자. 재발급할 수 있다              |
| `name`               | `varchar(100)` |      |         |                                                                                               |
| `signing_secret_enc` | `text`         | ✓    |         | 업체 서명 시크릿                                                                              |
| `signature_config`   | `jsonb`        | ✓    |         | `{ preset }` 또는 범용 필드. 모양은 zod 스키마가 정한다. 비울 때는 JSON null이 아니라 DB NULL |
| `created_at`         | `timestamptz`  |      | `now()` |                                                                                               |
| `updated_at`         | `timestamptz`  |      | `now()` |                                                                                               |

- CHECK `source_signature_both_or_neither` — `signing_secret_enc`와 `signature_config`는 둘 다 있거나 둘 다 없다. 마이그레이션 SQL에만 있다.
- INDEX `(project_id)`

### destination

웹훅을 전달할 고객 서버. 서킷 상태는 Valkey에 둔다.

| 컬럼          | 타입            | NULL | 기본값  | 설명                                                                                          |
| ------------- | --------------- | ---- | ------- | --------------------------------------------------------------------------------------------- |
| `id`          | `serial`        |      | 자동    | PK                                                                                            |
| `project_id`  | `integer`       |      |         | FK → project                                                                                  |
| `name`        | `varchar(100)`  |      |         |                                                                                               |
| `url`         | `varchar(2048)` |      |         |                                                                                               |
| `headers_enc` | `text`          | ✓    |         | 전달 때 덧붙일 헤더 JSON의 암호문. 없으면 NULL. 응답에는 복호화 후 비밀 키의 값을 가려서 낸다 |
| `timeout_ms`  | `integer`       |      | `5000`  |                                                                                               |
| `concurrency` | `integer`       |      | `10`    |                                                                                               |
| `created_at`  | `timestamptz`   |      | `now()` |                                                                                               |
| `updated_at`  | `timestamptz`   |      | `now()` |                                                                                               |

- INDEX `(project_id)`

### connection

source → destination M:N. 같은 project끼리만 잇는다(adapter에서 검사). 자체 id는 주소(`/connections/:connectionId`)와 커서 페이징을 다른 리소스와 같게 하려고 둔다.

| 컬럼                | 타입            | NULL | 기본값        | 설명                                                    |
| ------------------- | --------------- | ---- | ------------- | ------------------------------------------------------- |
| `id`                | `serial`        |      | 자동          | PK                                                      |
| `source_id`         | `integer`       |      |               | FK → source                                             |
| `destination_id`    | `integer`       |      |               | FK → destination                                        |
| `retry_strategy`    | `RetryStrategy` |      | `exponential` |                                                         |
| `retry_interval_ms` | `integer`       |      | `300000`      | 기본 5분                                                |
| `retry_count`       | `integer`       |      | `9`           | 첫 시도를 뺀 재시도 수. 기본값이면 포기까지 약 1.8일    |
| `paused_at`         | `timestamptz`   | ✓    |               | 일시 정지한 시각. 정지 중에도 받아 저장하고 전달만 held |
| `created_at`        | `timestamptz`   |      | `now()`       |                                                         |
| `updated_at`        | `timestamptz`   |      | `now()`       |                                                         |

- UNIQUE `(source_id, destination_id)`
- INDEX `(destination_id)`

## 5. 수신 기록·전달

### event

받은 웹훅 한 건. 기록이자 전달이 실패했을 때 다시 보내는 원본이다. source를 지워도 남으므로 project를 직접 가진다. 보존일이 지난 것은 지우지 않고 API가 내용 열람·재전송을 막는다.
받은 내용(path·query·source_ip·headers·body)은 다섯 컬럼 모두 암호문이다.

| 컬럼              | 타입           | NULL | 기본값   | 설명                                                                                      |
| ----------------- | -------------- | ---- | -------- | ----------------------------------------------------------------------------------------- |
| `id`              | `bigserial`    |      | 자동     | PK                                                                                        |
| `project_id`      | `integer`      |      |          | FK → project                                                                              |
| `source_id`       | `integer`      | ✓    |          | FK → source. source를 지우면 NULL                                                         |
| `idempotency_key` | `varchar(255)` |      |          | 같은 source에서 같으면 한 건으로 친다                                                     |
| `method`          | `varchar(10)`  |      | `'POST'` | 받은 요청 방식. 전달할 때 그대로 쓴다                                                     |
| `path`            | `bytea`        |      |          | `/in/:slug` 뒤에 붙은 경로(없으면 빈 문자열)의 암호문. 전달할 때 그대로 쓴다              |
| `query`           | `bytea`        |      |          | 쿼리 문자열(`?` 제외)의 암호문. 전달할 때 그대로 쓴다                                     |
| `source_ip`       | `bytea`        | ✓    |          | 보낸 쪽 IP의 암호문. IP가 없으면 NULL. `X-Munjigi-Original-Ip`로 넘긴다                   |
| `verified`        | `boolean`      |      | `false`  | 받을 때 서명을 확인했는가. `X-Munjigi-Verified`로 넘긴다                                  |
| `headers`         | `bytea`        |      |          | 받은 헤더 JSON의 암호문                                                                   |
| `body`            | `bytea`        |      |          | 받은 바이트 그대로의 암호문. UTF-8이 아닌 본문, 목적지의 서명 확인 때문에 바이트로 다룬다 |
| `content_type`    | `varchar(255)` | ✓    |          |                                                                                           |
| `size`            | `integer`      |      |          |                                                                                           |
| `received_at`     | `timestamptz`  |      | `now()`  |                                                                                           |

- UNIQUE `(source_id, idempotency_key)`
- INDEX `(source_id, received_at)`, `(project_id, id)`

### delivery

event 한 건을 destination 한 곳에 보내는 일. 인그레스는 pending으로 만들기만 하고 보내는 것은 전달 워커다.

| 컬럼               | 타입             | NULL | 기본값    | 설명                                                                                                             |
| ------------------ | ---------------- | ---- | --------- | ---------------------------------------------------------------------------------------------------------------- |
| `id`               | `bigserial`      |      | 자동      | PK                                                                                                               |
| `event_id`         | `bigint`         |      |           | FK → event                                                                                                       |
| `destination_id`   | `integer`        | ✓    |           | FK → destination. 지우면 NULL, 대기 건은 canceled                                                                |
| `connection_id`    | `integer`        | ✓    |           | FK → connection. 이 delivery를 만든 연결. 재시도 설정·일시 정지를 여기서 읽는다. 지우면 NULL, 대기 건은 canceled |
| `status`           | `DeliveryStatus` |      | `pending` |                                                                                                                  |
| `attempt`          | `integer`        |      | `0`       |                                                                                                                  |
| `next_attempt_at`  | `timestamptz`    | ✓    |           |                                                                                                                  |
| `last_status_code` | `integer`        | ✓    |           |                                                                                                                  |
| `last_error`       | `text`           | ✓    |           |                                                                                                                  |
| `created_at`       | `timestamptz`    |      | `now()`   |                                                                                                                  |
| `updated_at`       | `timestamptz`    |      | `now()`   |                                                                                                                  |

- INDEX `(event_id)`, `(status, next_attempt_at)`, `(destination_id, status)`, `(connection_id, status)`

### delivery_attempt

목적지로 한 번 보낸 기록. 연결 실패·타임아웃이면 `status_code`가 없고 `error`가 있다. 응답 본문은 암호문으로 넣는다.

| 컬럼            | 타입             | NULL | 기본값  | 설명                                               |
| --------------- | ---------------- | ---- | ------- | -------------------------------------------------- |
| `id`            | `bigserial`      |      | 자동    | PK                                                 |
| `delivery_id`   | `bigint`         |      |         | FK → delivery                                      |
| `attempt_no`    | `integer`        |      |         |                                                    |
| `trigger`       | `AttemptTrigger` |      |         |                                                    |
| `status_code`   | `integer`        | ✓    |         |                                                    |
| `error`         | `text`           | ✓    |         |                                                    |
| `duration_ms`   | `integer`        |      |         |                                                    |
| `response_body` | `bytea`          | ✓    |         | 응답 본문 앞 4KB의 암호문. 응답 본문이 없으면 NULL |
| `attempted_at`  | `timestamptz`    |      | `now()` |                                                    |

- INDEX `(delivery_id)`

### rejected_request

인그레스가 거부한 요청. 사용자가 "왜 안 들어오는지" 확인하는 용도. 본문은 저장하지 않는다. 누구나 만들 수 있는 행이라 소스당 분당 상한 안에서만 저장하고 사용량에 넣지 않는다. 헤더는 암호문으로 넣는다.

| 컬럼          | 타입              | NULL | 기본값  | 설명                              |
| ------------- | ----------------- | ---- | ------- | --------------------------------- |
| `id`          | `bigserial`       |      | 자동    | PK                                |
| `project_id`  | `integer`         |      |         | FK → project                      |
| `source_id`   | `integer`         | ✓    |         | FK → source. source를 지우면 NULL |
| `reason`      | `RejectionReason` |      |         |                                   |
| `headers`     | `bytea`           |      |         | 받은 헤더 JSON의 암호문           |
| `size`        | `integer`         |      |         |                                   |
| `received_at` | `timestamptz`     |      | `now()` |                                   |

- INDEX `(project_id, id)`

## 6. 결제·사용량

### subscription

토스 빌링. free user는 행이 없다.

| 컬럼                   | 타입                 | NULL | 기본값  | 설명              |
| ---------------------- | -------------------- | ---- | ------- | ----------------- |
| `id`                   | `serial`             |      | 자동    | PK                |
| `user_id`              | `integer`            |      |         | FK → user. UNIQUE |
| `plan`                 | `SubscriptionPlan`   |      |         |                   |
| `status`               | `SubscriptionStatus` |      |         |                   |
| `customer_key`         | `varchar(64)`        |      |         | UNIQUE            |
| `billing_key_enc`      | `text`               |      |         | 빌링키 암호문     |
| `card_issuer_code`     | `varchar(10)`        |      |         |                   |
| `card_number_masked`   | `varchar(20)`        |      |         |                   |
| `current_period_start` | `timestamptz`        |      |         |                   |
| `current_period_end`   | `timestamptz`        |      |         |                   |
| `canceled_at`          | `timestamptz`        | ✓    |         |                   |
| `created_at`           | `timestamptz`        |      | `now()` |                   |
| `updated_at`           | `timestamptz`        |      | `now()` |                   |

### usage_period

Valkey 카운터(`user:{id}:usage:{yyyymm}`)의 스냅샷.

| 컬럼           | 타입          | NULL | 기본값  | 설명      |
| -------------- | ------------- | ---- | ------- | --------- |
| `id`           | `serial`      |      | 자동    | PK        |
| `user_id`      | `integer`     |      |         | FK → user |
| `period_start` | `date`        |      |         |           |
| `event_count`  | `integer`     |      | `0`     |           |
| `finalized_at` | `timestamptz` | ✓    |         |           |
| `created_at`   | `timestamptz` |      | `now()` |           |
| `updated_at`   | `timestamptz` |      | `now()` |           |

- UNIQUE `(user_id, period_start)`

### payment

금액은 원 단위 정수. `amount = base_amount + overage_amount`.

| 컬럼              | 타입            | NULL | 기본값    | 설명                                                   |
| ----------------- | --------------- | ---- | --------- | ------------------------------------------------------ |
| `id`              | `serial`        |      | 자동      | PK                                                     |
| `subscription_id` | `integer`       |      |           | FK → subscription                                      |
| `usage_period_id` | `integer`       | ✓    |           | FK → usage_period. 첫 결제는 기본료만이라 없을 수 있다 |
| `order_id`        | `varchar(64)`   |      |           | UNIQUE. 서버 생성. 토스 규칙: 영문·숫자·`-_` 6~64자    |
| `payment_key`     | `varchar(200)`  | ✓    |           |                                                        |
| `base_amount`     | `integer`       |      |           |                                                        |
| `overage_events`  | `integer`       |      | `0`       |                                                        |
| `overage_amount`  | `integer`       |      | `0`       |                                                        |
| `amount`          | `integer`       |      |           |                                                        |
| `status`          | `PaymentStatus` |      | `pending` |                                                        |
| `failure_code`    | `varchar(100)`  | ✓    |           |                                                        |
| `failure_message` | `text`          | ✓    |           |                                                        |
| `paid_at`         | `timestamptz`   | ✓    |           |                                                        |
| `created_at`      | `timestamptz`   |      | `now()`   |                                                        |
| `updated_at`      | `timestamptz`   |      | `now()`   |                                                        |

- INDEX `(subscription_id, created_at)`, `(usage_period_id)`
