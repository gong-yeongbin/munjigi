import { api, type Page } from './client';

// 백엔드 DTO 그대로(snake_case). 웹 apps/frontend/src/api/projects.ts와 같은 모양
export type Project = { id: number; user_id: number; name: string; suspended_at: string | null };

export const listProjects = async () => (await api.get<Page<Project>>('/projects', { params: { limit: 200 } })).data.data;
export const createProject = async (name: string) => (await api.post<Project>('/projects', { name })).data;
