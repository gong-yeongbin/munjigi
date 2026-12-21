import type { Prisma, rejected_request, RejectionReason } from '@prisma/client';

// 목록에 주는 거부 기록. headers는 DB에 암호문으로 있다. adapter가 복호화해 채운다
export type RejectedRequestRow = Omit<rejected_request, 'headers'> & { headers: Prisma.JsonValue };

export type RejectedRequestFilter = { source_id?: number; reason?: RejectionReason };

// 기록을 남기는 쪽은 인그레스다(modules/ingress). 여기는 읽기만 한다
export interface RejectedRequestRepository {
	// id 내림차순. cursor가 있으면 그보다 작은 id부터 take개. 그 project의 것만 준다
	list(projectId: number, filter: RejectedRequestFilter, cursor: bigint | null, take: number): Promise<RejectedRequestRow[]>;
	// list와 같은 필터로 그 project의 건수
	count(projectId: number, filter: RejectedRequestFilter): Promise<number>;
}

export const REJECTED_REQUEST_REPOSITORY = Symbol('RejectedRequestRepository');
