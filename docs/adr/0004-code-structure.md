# 0004. 코드 구조: 헥사고날, 추가 패턴 없음

- 상태: 채택

## 배경

- 헥사고날: 도메인을 프레임워크·DB 에서 분리해 테스트와 교체가 쉽다. 계층과 파일 수가 늘어 작은 기능에도 보일러플레이트가 생긴다.
- 추가 패턴 없음: CQRS·이벤트 드리븐·이벤트 소싱 기반을 두지 않는다.

## 결정

- 백엔드 전 모듈을 헥사고날로 짠다. `domain/`(순수 함수), `ports/`(인터페이스·토큰), `adapters/`(구현), `dto/` 로 나누고 service·worker·guard 는 port 만 주입받는다.
- 추가 패턴은 쓰지 않기로 함. 전달 큐는 큐/워크플로 라이브러리 없이 Valkey 스트림으로 직접 구현한다.

## 결과

- `@prisma/client` 런타임 import, `ioredis`, `@/infra/**` 는 `adapters/`·`infra/` 에서만 쓴다. `apps/backend/eslint.config.mjs` 가 검사한다.
- 도메인 클래스·매퍼를 만들지 않고 Prisma 생성 타입을 그대로 쓴다.
- 계층 규칙은 `ARCHITECTURE.md` "백엔드 계층" 에 있다.
