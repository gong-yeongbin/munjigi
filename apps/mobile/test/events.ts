import { act, fireEvent, screen } from '@testing-library/react-native';
import { http, HttpResponse } from 'msw';
import * as clock from '@/shared/lib/clock';
import { setToken } from '@/shared/api/token';
import { project, server, url } from './server';

// 이벤트 화면 테스트 공통: 지금 = 2026-03-10 12:00 KST, 토큰 jwt, 프로젝트 alpha(1)·beta(2), 소스 stripe(3)
export const NOW = new Date(2026, 2, 10, 12, 0, 0);
export const RECEIVED_AT = '2026-03-10T02:55:00.000Z'; // 5분 전

export const event = (id: string, over: Record<string, unknown> = {}) => ({
	id,
	project_id: 1,
	source_id: 3,
	idempotency_key: `idem-${id}`,
	method: 'POST',
	path: '/hooks',
	query: '',
	source_ip: '1.2.3.4',
	verified: true,
	headers: {},
	content_type: 'application/json',
	size: 10,
	received_at: RECEIVED_AT,
	...over,
});

export const rejected = (id: string, over: Record<string, unknown> = {}) => ({ id, project_id: 1, source_id: 3, reason: 'no_connection', headers: {}, size: 0, received_at: '2026-03-10T02:57:00.000Z', ...over });

export const page = (data: unknown[], next_cursor: string | null = null, total: number | null = data.length) => HttpResponse.json({ data, next_cursor, total });

// 요청 쿼리를 기록하는 GET 핸들러
export type Call = { projectId: string; query: URLSearchParams };
export function record(path: string, respond: (call: Call) => Response | Promise<Response>) {
	const calls: Call[] = [];
	server.use(
		http.get(url(path), ({ request, params }) => {
			const call = { projectId: String(params.id), query: new URL(request.url).searchParams };
			calls.push(call);
			return respond(call);
		}),
	);
	return calls;
}

// 쿼리를 키-값 객체로(비교하기 쉽게)
export const params = (call: Call | undefined) => Object.fromEntries(call?.query ?? []);

export async function setupEvents() {
	clockSpy = jest.spyOn(clock, 'now').mockReturnValue(NOW);
	await setToken('jwt');
	server.use(
		http.get(url('/projects'), () => HttpResponse.json({ data: [project(1, 'alpha'), project(2, 'beta')], next_cursor: null })),
		http.get(url('/projects/:id/sources'), () => HttpResponse.json({ data: [{ id: 3, project_id: 1, slug: 's', name: 'stripe' }], next_cursor: null })),
	);
}

// FlatList는 끝 판단에 실제 레이아웃이 필요해, 목록(ScrollView)이 받은 onEndReached를 바로 부른다
export const reachEnd = (listId: string) => fireEvent(screen.getByTestId(listId), 'endReached');
// 당겨서 새로고침: 목록의 RefreshControl onRefresh
export const pullToRefresh = (listId: string) =>
	act(async () => {
		await (screen.getByTestId(listId).props as { refreshControl: { props: { onRefresh: () => Promise<void> } } }).refreshControl.props.onRefresh();
	});

let clockSpy: jest.SpyInstance | undefined;
export const restoreClock = () => clockSpy?.mockRestore();
