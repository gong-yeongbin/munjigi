import { api, type Page } from './client';

// 이벤트 화면이 소스 이름을 붙이고 필터에 쓴다. 나머지 필드는 3-4(소스 화면)에서 더한다
export type Source = { id: number; project_id: number; slug: string; name: string };

export const listSources = async (projectId: number) => (await api.get<Page<Source>>(`/projects/${projectId}/sources`, { params: { limit: 200 } })).data.data;
