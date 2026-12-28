import type { delivery, delivery_attempt, DeliveryStatus, Plan } from '@prisma/client';

// 대시보드·관리 API가 보는 delivery. 워커가 쓰는 port(delivery.repository.ts)와 다르다.
// 시도의 response_body는 DB에 암호문으로 있다. adapter가 복호화해 채운다
export type DeliveryDetail = delivery & { attempts: (Omit<delivery_attempt, 'response_body'> & { response_body: string | null })[] };
export type DeliveryFilter = { status?: DeliveryStatus; destination_id?: number; event_id?: bigint };
// 일괄 재시도 조건. status는 필수다(dead·failed·canceled·held 중 하나)
export type BulkRetryFilter = { status: 'dead' | 'failed' | 'canceled' | 'held'; destination_id?: number; created_after?: Date; created_before?: Date };

export interface DeliveryApiRepository {
	// id 내림차순. cursor가 있으면 그보다 작은 id부터 take개. 그 project의 것만 준다
	list(projectId: number, filter: DeliveryFilter, cursor: bigint | null, take: number): Promise<delivery[]>;
	// list와 같은 필터로 그 project의 건수
	count(projectId: number, filter: DeliveryFilter): Promise<number>;
	find(projectId: number, id: bigint): Promise<DeliveryDetail | null>;
	// 보류(held)된 것을 다시 보낼 때 본다. held가 아니거나 없거나 expiredBefore보다 먼저 만든 것이면 null.
	// paused는 연결이 아직 멈춰 있거나 project가 정지돼 있어 보내도 다시 보류된다는 뜻이다
	findHeld(projectId: number, id: bigint, expiredBefore: Date): Promise<{ paused: boolean } | null>;
	// project 주인. 보존 기간과 보류분을 보낼 때의 사용량을 정한다
	findOwner(projectId: number): Promise<{ user_id: number; plan: Plan }>;
	// pending으로 되돌린다. 처리 중(pending)이면 'pending'. expiredBefore보다 먼저 만든 것이면 'expired'. 없거나 타 project면 'not_found'
	markRetry(projectId: number, id: bigint, expiredBefore: Date): Promise<delivery | 'not_found' | 'pending' | 'expired'>;
	// 조건에 맞는 것을 limit개까지 pending으로 되돌리고 그 id를 준다.
	// held는 지금 보낼 수 있는 것만 고른다(연결이 멈춰 있지 않고 project가 정지돼 있지 않은 것)
	markBulkRetry(projectId: number, filter: BulkRetryFilter, limit: number): Promise<bigint[]>;
	// 예정된 재시도를 멈춘다(pending·failed·held → canceled). 이미 끝났으면 'closed'
	cancel(projectId: number, id: bigint): Promise<delivery | 'not_found' | 'closed'>;
}

export const DELIVERY_API_REPOSITORY = Symbol('DeliveryApiRepository');
