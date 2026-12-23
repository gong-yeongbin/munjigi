import { api, type Page } from './client';

// 전달 화면이 목적지 이름을 붙이고 필터에 쓴다. 나머지 필드는 3-5(목적지 화면)에서 더한다
export type Destination = { id: number; project_id: number; name: string };

export const listDestinations = async (projectId: number) => (await api.get<Page<Destination>>(`/projects/${projectId}/destinations`, { params: { limit: 200 } })).data.data;
