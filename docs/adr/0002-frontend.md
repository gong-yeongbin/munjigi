# 0002. 프론트엔드: React + Vite

- 상태: 채택

## 배경

- React+Vite: 단순한 SPA 구성과 빠른 개발 서버. 라우팅·SSR 은 따로 정해야 한다.

## 결정

프론트엔드는 React SPA 를 Vite 로 빌드한다(`apps/frontend`). 라우팅은 react-router, 서버 상태는 TanStack Query, 스타일은 Tailwind CSS 와 shadcn/ui 를 쓴다.

## 결과

- SSR 은 없다. 정적 호스팅은 모든 경로를 `index.html` 로 돌려주는 SPA fallback 이 있어야 한다(`infra/frontend/functions/spa-rewrite.js`).
- 백엔드는 같은 도메인의 `/api` 로 부른다. 개발에서는 Vite 프록시, 배포에서는 CloudFront 함수가 접두사를 뗀다.
- 전역 상태 스토어를 두지 않는다.
