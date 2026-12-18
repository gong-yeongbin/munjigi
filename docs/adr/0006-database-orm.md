# 0006. DB·ORM: PostgreSQL + Prisma (Valkey 병용)

- 상태: 채택

## 배경

- PostgreSQL: 기능이 풍부하고 표준을 잘 따른다. 단순 용도에는 운영이 무겁다.
- Prisma: 스키마 중심, 타입이 강하다. 클라이언트 생성 단계가 있다.
- Valkey: 인그레스 사용량 카운터와 전달 큐(스트림)를 둔다.

## 결정

영속 데이터는 PostgreSQL 에 두고 Prisma 로 접근한다(`apps/backend/prisma/schema.prisma`, `prisma.config.ts`). 카운터와 전달 큐는 Valkey 를 ioredis 로 쓴다.

## 결과

- 스키마를 바꾸면 `pnpm db:migrate` 로 마이그레이션을 만들고, 배포 전에 `prisma migrate deploy` 를 돌린다.
- `pnpm install` 뒤 `pnpm db:generate` 로 클라이언트를 생성해야 한다.
- 인그레스 경로의 사용량 집계는 Valkey 카운터만 쓴다.
- 로컬 Valkey 태그를 올리면 Terraform 의 엔진 버전도 같이 맞춘다(`docker-compose.yml` 주석).
