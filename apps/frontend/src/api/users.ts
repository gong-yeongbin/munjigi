import { api } from './client';

// 백엔드 DTO 그대로(snake_case). plan은 상한·보존일의 기준, is_admin은 서비스 관리자 표시(아직 쓰는 화면 없음)
export type Me = { id: number; email: string; name: string; avatar_url: string | null; plan: 'free' | 'pro' | 'business'; is_admin: boolean; created_at: string; updated_at: string };

export const getMe = async () => (await api.get<Me>('/users/me')).data;

// 탈퇴. 계정과 모든 프로젝트·기록을 바로 지운다(204). 구독 중이면 409 subscription_conflict
export const deleteMe = async () => {
	await api.delete('/users/me');
};
