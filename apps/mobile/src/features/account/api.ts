import { api } from '@/shared/api/client';

// 백엔드 DTO 그대로(snake_case). plan은 상한·보존일의 기준
export type Plan = 'free' | 'pro' | 'business';
export type Me = { id: number; email: string; name: string; avatar_url: string | null; plan: Plan; is_admin: boolean; created_at: string; updated_at: string };

export const getMe = async () => (await api.get<Me>('/users/me')).data;
