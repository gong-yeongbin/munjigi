import type { DeliveryStatus } from '@/api/events';

// 전달 상태 한글 이름. 웹 components/StatusTag.tsx와 같다
export const STATUS_LABEL: Record<DeliveryStatus, string> = {
	pending: '대기',
	succeeded: '성공',
	failed: '재시도 대기',
	dead: '실패',
	canceled: '취소',
	held: '보류',
};
