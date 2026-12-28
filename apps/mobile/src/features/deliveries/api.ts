import { api, type CountedPage } from '@/shared/api/client';
import type { Delivery, DeliveryStatus } from '@/features/events/api';

// 백엔드 DTO 그대로(snake_case). BigInt id는 문자열로 온다
export type AttemptTrigger = 'initial' | 'automatic' | 'manual' | 'bulk_retry' | 'unpause';
export type DeliveryAttempt = {
	id: string;
	delivery_id: string;
	attempt_no: number;
	trigger: AttemptTrigger;
	status_code: number | null;
	error: string | null;
	duration_ms: number;
	response_body: string | null;
	attempted_at: string;
};
// 목록 행. 보존 기간이 지났으면 expired이고 상세·재시도는 410
export type DeliveryListItem = Delivery & { expired: boolean };
export type DeliveryDetail = Delivery & { attempts: DeliveryAttempt[] };
export type DeliveryFilter = { status?: DeliveryStatus; destination_id?: number; event_id?: string; cursor?: string };
export type BulkRetryStatus = 'dead' | 'failed' | 'canceled' | 'held';
export type BulkRetryBody = { status: BulkRetryStatus; destination_id?: number; created_after?: string; created_before?: string };

export const TRIGGER_LABEL: Record<AttemptTrigger, string> = {
	initial: '첫 전달',
	automatic: '자동 재시도',
	manual: '수동 재시도',
	bulk_retry: '일괄 재시도',
	// 예전 기록에만 있다. 지금은 재개해도 보류분을 저절로 보내지 않는다
	unpause: '재개',
};

const base = (projectId: number) => `/projects/${projectId}/deliveries`;

export const listDeliveries = async (projectId: number, filter: DeliveryFilter, limit: number) => (await api.get<CountedPage<DeliveryListItem>>(base(projectId), { params: { limit, ...filter } })).data;
export const getDelivery = async (projectId: number, id: string) => (await api.get<DeliveryDetail>(`${base(projectId)}/${id}`)).data;
export const retryDelivery = async (projectId: number, id: string) => (await api.post<Delivery>(`${base(projectId)}/${id}/retry`)).data;
export const cancelDelivery = async (projectId: number, id: string) => (await api.post<Delivery>(`${base(projectId)}/${id}/cancel`)).data;
// 조건에 맞는 것을 한 번에 최대 1,000건 되돌린다. 돌린 수를 준다
export const bulkRetry = async (projectId: number, body: BulkRetryBody) => (await api.post<{ count: number }>(`${base(projectId)}/retry`, body)).data;
