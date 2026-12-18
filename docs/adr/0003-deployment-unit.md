# 0003. 배포 단위: 모듈형 모놀리식

- 상태: 채택

## 배경

- 모듈형 모놀리식: 배포·디버깅이 단순하고 경계는 모듈로 유지한다. 부분 확장과 독립 배포가 안 된다.

## 결정

백엔드는 이미지 하나로 배포한다. 같은 이미지를 API 진입점 `main.ts`(`AppModule`)와 전달 워커 진입점 `main.consumer.ts`(`ConsumerModule`)로 나눠 띄운다.

## 결과

- 기능 경계는 `src/modules/<기능>/` Nest 모듈로 나눈다.
- API 와 워커는 직접 통신하지 않고 Valkey 스트림(전달 큐)과 PostgreSQL 을 공유한다.
- 워커 전용 모듈(`DeliveryWorkerModule`, `RetentionModule`)은 `consumer.module.ts` 만 import 한다.
