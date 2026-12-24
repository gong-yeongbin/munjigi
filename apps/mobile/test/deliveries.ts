import { http, HttpResponse } from 'msw';
import { signIn } from '@/features/auth/session';
import { setupEvents } from './events';
import { server, url } from './server';

// 전달 화면 테스트 공통: 이벤트 화면 공통(setupEvents)에 목적지 hook-a(7)를 더한다
export const delivery = (id: string, over: Record<string, unknown> = {}) => ({
	id,
	event_id: '101',
	destination_id: 7,
	connection_id: 1,
	status: 'failed',
	attempt: 3,
	next_attempt_at: '2026-03-10T03:10:00.000Z', // 12:10 KST
	last_status_code: 503,
	last_error: null,
	created_at: '2026-03-10T02:55:00.000Z', // 5분 전
	updated_at: '2026-03-10T02:55:00.000Z',
	...over,
});

export async function setupDeliveries() {
	await setupEvents();
	// 앞 테스트의 로그아웃 상태가 남아 있으면 로그인 화면을 거쳐 첫 탭('/')으로 간다. 로그인한 채로 띄워 처음 주소를 지킨다
	await signIn('jwt');
	server.use(http.get(url('/projects/:id/destinations'), () => HttpResponse.json({ data: [{ id: 7, project_id: 1, name: 'hook-a' }], next_cursor: null })));
}
