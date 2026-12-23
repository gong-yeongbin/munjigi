import type { Plan } from '@/api/users';

// 내부 값은 free, 화면에는 Starter. 사용량·내 정보가 같이 쓴다
export const PLAN_LABEL: Record<Plan, string> = { free: 'Starter', pro: 'Pro', business: 'Business' };
