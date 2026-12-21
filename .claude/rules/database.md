---
paths:
  - 'apps/backend/prisma/schema.prisma'
  - 'apps/backend/prisma/migrations/**'
---

# 데이터베이스 문서 동기화

루트 `DATABASE.md`는 `schema.prisma`와 마이그레이션 SQL을 손으로 옮긴 테이블 명세다. 생성기가 없으므로 스키마를 바꾸면 같은 변경에서 직접 고친다.

- 모델·컬럼·enum 값을 추가·삭제·이름 변경하면 해당 표의 행을 맞춘다. 타입은 PostgreSQL 타입(`integer`, `varchar(n)`, `timestamptz`, `jsonb`, `bytea`, `serial`/`bigserial`)으로 적는다.
- 관계·`onDelete`가 바뀌면 "1. 관계"의 mermaid와 "삭제 시 동작" 표를 고친다. `onDelete`를 적지 않은 관계는 필수면 RESTRICT, 선택이면 SET NULL이다.
- `@@unique`·`@@index`가 바뀌면 표 아래 목록을 고친다. 마이그레이션 SQL에만 있는 제약(식 인덱스, CHECK, 부분 인덱스)도 적고 "Prisma 스키마에는 없다"고 표시한다.
- 설명 칸은 `schema.prisma` 주석을 근거로 쓴다. 주석에 없는 내용을 추측해 넣지 않는다. 스키마 주석을 고쳤으면 설명도 맞춘다.
- 다 고친 뒤 `schema.prisma`의 모델 목록과 `DATABASE.md`의 `###` 제목 목록이 같은지 확인한다.
