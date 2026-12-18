# 0007. 개발 도구: pnpm, ESLint+Prettier, Vitest, Compose 인프라만

- 상태: 채택

## 배경

- pnpm: 빠르고 디스크를 아낀다. 엄격한 의존성 규칙에 걸리는 패키지가 있다.
- ESLint+Prettier: 표준이고 규칙이 풍부하다. 도구 두 개를 설정해야 한다.
- Vitest: 빠르고 ESM·Vite 와 잘 맞는다. Jest 전용 생태계 일부를 못 쓴다.
- E2E 없음: 설정이 없다. 화면 회귀를 자동으로 못 잡는다.
- git 훅 없음: 커밋이 빠르다. 검사를 사람이 기억해야 한다.
- Compose 인프라만: 로컬 DB·브로커를 바로 띄운다. 앱은 로컬에서 따로 실행한다.

## 결정

- 패키지 매니저는 pnpm(`packageManager`), Node 는 `.nvmrc`·`engines` 로 맞춘다.
- lint·포맷은 ESLint + Prettier. 공유 설정은 `packages/eslint-config`, Prettier 는 루트 `prettier.config.mjs`.
- 테스트는 Vitest. 백엔드는 유닛(`vitest.config.mts`)과 e2e(`vitest.e2e.config.mts`), 프론트엔드는 Testing Library + MSW.
- 웹 E2E 테스트 도구는 쓰지 않기로 함.
- git 훅은 쓰지 않기로 함.
- Docker Compose 는 인프라만(postgres, valkey) 둔다(`docker-compose.yml`, `pnpm docker:up`).

## 결과

- lint 경고는 0 이어야 한다. 커버리지는 앱마다 4지표 90% 이상이며 `pnpm test` 가 강제한다.
- 검사는 git 훅 대신 `.github/workflows/ci.yml` 이 PR 마다 돈다.
- 백엔드 통합·e2e 테스트는 `pnpm docker:up` 뒤에 실행한다.
