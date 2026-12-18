# 0005. 저장소 구성: 모노레포 (Turborepo)

- 상태: 채택

## 배경

- 모노레포: 공유 코드와 일괄 변경이 쉽다. 저장소가 커지고 빌드 도구가 필요할 수 있다.
- Turborepo: 설정이 적고 빌드 캐시가 있다. 기능이 Nx 보다 적다.

## 결정

저장소 하나에 `apps/backend`, `apps/frontend`, `packages/{eslint-config,typescript-config}`, `infra/` 를 둔다. 워크스페이스는 `pnpm-workspace.yaml`, 작업 실행은 Turborepo(`turbo.json`)로 한다.

## 결과

- 루트에서 `pnpm lint`, `pnpm check-types`, `pnpm build`, `pnpm test` 가 모든 앱을 돈다.
- 환경변수는 앱의 `.env.example` 과 `turbo.json` 의 `globalEnv` 에 같이 넣는다.
- lock 파일과 Prettier 설정은 루트에 하나만 둔다.
