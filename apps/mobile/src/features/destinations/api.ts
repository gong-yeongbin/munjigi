import { api, type Page } from '@/shared/api/client';

// 백엔드 DTO 그대로(snake_case). 응답의 헤더 값은 비밀로 보이는 이름이면 가려져 온다(Bearer ****)
export type Destination = { id: number; project_id: number; name: string; url: string; headers: Record<string, string>; timeout_ms: number; concurrency: number; created_at: string; updated_at: string };
export type DestinationBody = { name: string; url: string; headers?: Record<string, string> | null; timeout_ms: number; concurrency: number };

const base = (projectId: number) => `/projects/${projectId}/destinations`;

export const listDestinations = async (projectId: number) => (await api.get<Page<Destination>>(base(projectId), { params: { limit: 200 } })).data.data;
export const createDestination = async (projectId: number, body: DestinationBody) => (await api.post<Destination>(base(projectId), body)).data;
// 수정은 보낸 필드만 바뀐다. headers를 빼면 저장된 헤더가 그대로 남는다
export const updateDestination = async (projectId: number, id: number, body: Partial<DestinationBody>) => (await api.patch<Destination>(`${base(projectId)}/${id}`, body)).data;
export const deleteDestination = async (projectId: number, id: number) => {
	await api.delete(`${base(projectId)}/${id}`);
};
