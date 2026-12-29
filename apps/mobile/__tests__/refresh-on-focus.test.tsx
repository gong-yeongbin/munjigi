import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { http, HttpResponse } from 'msw';
import { AppState, type AppStateStatus } from 'react-native';
import { signOut } from '@/features/auth/session';
import { queryClient } from '@/shared/api/query-client';
import { delivery, setupDeliveries } from '../test/deliveries';
import { event, page, params, pullToRefresh, reachEnd, record, rejected, restoreClock } from '../test/events';
import { renderApp } from '../test/render-app';
import { server, url } from '../test/server';

// 시간은 Date.now만 앞당긴다. React Query의 dataUpdatedAt이 Date.now 기준이라 같은 시계를 써야 한다
const realNow = Date.now.bind(Date);
let offset = 0;
const later = (seconds: number) => {
	offset += seconds * 1000;
};

// AppState 'change' 구독을 잡아 두고 테스트가 'active' 등을 보낸다
const appState = new Set<(state: AppStateStatus) => void>();
const removed = jest.fn();
const spies: jest.SpyInstance[] = [];
const sendAppState = (state: AppStateStatus) =>
	act(async () => {
		for (const handler of appState) handler(state);
		await settle();
	});

// 요청이 나갔다면 응답까지 끝날 만큼 기다린다(요청이 "없음"을 확인할 때)
const settle = () => new Promise((resolve) => setTimeout(resolve, 50));
const wait = () => act(settle);
// 하단 탭은 아이콘으로 찾는다(이름 "이벤트"는 다른 버튼에도 들어 있고, 탭 막대는 아이콘을 두 벌 그린다)
const ICONS: Record<string, string> = { 이벤트: 'pulse-outline', 전달: 'paper-plane-outline', 연결: 'git-network-outline' };
const tab = (title: string) => fireEvent.press(screen.getAllByTestId(`tab-icon-${ICONS[title]}`)[0]!);
const segment = (name: string) => fireEvent.press(screen.getByRole('button', { name }));
const list = (data: unknown[]) => HttpResponse.json({ data, next_cursor: null });
const connection = (id: number) => ({ id, source_id: 3, destination_id: 7, retry_strategy: 'exponential', retry_interval_ms: 300000, retry_count: 9, paused_at: null, created_at: '', updated_at: '' });
const refreshing = (listId: string) => (screen.getByTestId(listId).props as { refreshControl: { props: { refreshing: boolean; onRefresh: () => Promise<void> } } }).refreshControl.props;

// 당기기를 시작만 하고(응답은 붙잡힌 채) 끝날 약속을 돌려준다. async 함수가 약속을 그대로 돌려주면 그 약속을 기다리게 되므로 감싼다
async function startPull(listId: string) {
	let done: Promise<void> = Promise.resolve();
	await act(async () => {
		done = refreshing(listId).onRefresh();
		await settle();
	});
	return { done };
}

// 응답을 테스트가 풀어 줄 때까지 붙잡는다
function gate() {
	let open: () => void = () => undefined;
	const promise = new Promise<void>((resolve) => (open = resolve));
	return { promise, open: () => act(async () => open()) };
}

beforeEach(async () => {
	offset = 0;
	spies.push(jest.spyOn(Date, 'now').mockImplementation(() => realNow() + offset));
	appState.clear();
	removed.mockClear();
	const listen = jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, handler) => {
		appState.add(handler as (state: AppStateStatus) => void);
		return {
			remove: () => {
				removed();
				appState.delete(handler as (state: AppStateStatus) => void);
			},
		};
	});
	spies.push(listen);
	await setupDeliveries();
	// 탭을 옮겨 다닐 때 다른 목록도 응답하게 기본값을 둔다(테스트마다 record로 덮어 센다)
	server.use(
		http.get(url('/projects/:id/events'), () => page([event('140')])),
		http.get(url('/projects/:id/rejected-requests'), () => page([rejected('r1')])),
		http.get(url('/projects/:id/deliveries'), () => page([delivery('9001')])),
		http.get(url('/projects/:id/connections'), () => list([connection(41)])),
	);
});
afterEach(async () => {
	await signOut();
	restoreClock();
	// restoreAllMocks는 jest.setup의 보안 저장소 모의까지 지워 다음 테스트가 깨진다. 여기서 건 것만 되돌린다
	for (const spy of spies.splice(0)) spy.mockRestore();
});

// 이벤트 탭에서 거부된 요청을 한 번 골라 두 목록을 모두 띄운 뒤 받은 요청으로 돌아온다
async function bothMounted() {
	const events = record('/projects/:id/events', () => page([event('140')]));
	const rejects = record('/projects/:id/rejected-requests', () => page([rejected('r1')]));
	const result = await renderApp();
	await screen.findByText(/#140$/);
	await segment('거부된 요청');
	await waitFor(() => expect(rejects).toHaveLength(1));
	await segment('받은 요청');
	await wait();
	return { events, rejects, result };
}

describe('탭으로 돌아올 때', () => {
	it('T1 이벤트 탭: 30초가 지났으면 받은 요청 1회, 30초 안이면 없음', async () => {
		const events = record('/projects/:id/events', () => page([event('140')]));
		await renderApp();
		await screen.findByText(/#140$/);
		expect(events).toHaveLength(1);

		await tab('전달');
		later(31);
		await tab('이벤트');
		await waitFor(() => expect(events).toHaveLength(2));
		expect(params(events[1]).cursor).toBeUndefined();

		await tab('전달');
		later(29);
		await tab('이벤트');
		await wait();
		expect(events).toHaveLength(2);
	});

	it('T2 전달 탭: 30초가 지났으면 전달 목록 1회', async () => {
		const deliveries = record('/projects/:id/deliveries', () => page([delivery('9001')]));
		await renderApp('/deliveries');
		await screen.findByText(/#9001$/);
		expect(deliveries).toHaveLength(1);
		await tab('연결');
		later(31);
		await tab('전달');
		await waitFor(() => expect(deliveries).toHaveLength(2));
	});

	it('T3 연결 탭: 30초가 지났으면 연결 목록 1회', async () => {
		const connections = record('/projects/:id/connections', () => list([connection(41)]));
		await renderApp('/connections');
		await screen.findByTestId('connection-line1-41');
		expect(connections).toHaveLength(1);
		await tab('전달');
		later(31);
		await tab('연결');
		await waitFor(() => expect(connections).toHaveLength(2));
		expect(params(connections[1])).toEqual({ limit: '200' });
	});

	it('T4 탭을 처음 열 때는 최초 불러오기만', async () => {
		const events = record('/projects/:id/events', () => page([event('140')]));
		const deliveries = record('/projects/:id/deliveries', () => page([delivery('9001')]));
		const connections = record('/projects/:id/connections', () => list([connection(41)]));
		await renderApp();
		await screen.findByText(/#140$/);
		later(31);
		await tab('전달');
		await screen.findByText(/#9001$/);
		await wait();
		await tab('연결');
		await screen.findByTestId('connection-line1-41');
		await wait();
		expect(deliveries).toHaveLength(1);
		expect(connections).toHaveLength(1);
		expect(events).toHaveLength(1);
	});
});

describe('앱으로 돌아올 때', () => {
	it('T5 포커스된 탭의 목록만 1회', async () => {
		const events = record('/projects/:id/events', () => page([event('140')]));
		const deliveries = record('/projects/:id/deliveries', () => page([delivery('9001')]));
		const connections = record('/projects/:id/connections', () => list([connection(41)]));
		await renderApp();
		await screen.findByText(/#140$/);
		await tab('전달');
		await screen.findByText(/#9001$/);
		await tab('연결');
		await screen.findByTestId('connection-line1-41');
		later(31);
		await sendAppState('active');
		await waitFor(() => expect(connections).toHaveLength(2));
		expect(events).toHaveLength(1);
		expect(deliveries).toHaveLength(1);
	});

	it('T6 상세가 위에 열려 있으면 없음, background·inactive도 없음', async () => {
		const events = record('/projects/:id/events', () => page([event('101')]));
		server.use(http.get(url('/projects/:id/events/101'), () => HttpResponse.json({ ...event('101'), deliveries: [] })), http.get(url('/projects/:id/events/101/body'), () => new HttpResponse('{}')));
		const result = await renderApp();
		await fireEvent.press(await screen.findByText(/#101$/));
		await waitFor(() => expect(result.getPathname()).toBe('/events/101'));
		later(31);
		await sendAppState('active');
		await sendAppState('background');
		await sendAppState('inactive');
		expect(events).toHaveLength(1);
	});
});

describe('30초 규칙', () => {
	it('T7 30초 안이면 탭 복귀·앱 복귀 모두 없음', async () => {
		const events = record('/projects/:id/events', () => page([event('140')]));
		await renderApp();
		await screen.findByText(/#140$/);
		await tab('전달');
		later(29);
		await tab('이벤트');
		await sendAppState('active');
		expect(events).toHaveLength(1);
	});

	it('T8 30초 안이면 분할 전환·상세 복귀도 없음', async () => {
		const { events, rejects } = await bothMounted();
		server.use(http.get(url('/projects/:id/events/140'), () => HttpResponse.json({ ...event('140'), deliveries: [] })), http.get(url('/projects/:id/events/140/body'), () => new HttpResponse('{}')));
		later(29);
		await segment('거부된 요청');
		await segment('받은 요청');
		await act(() => router.push('/events/140'));
		await wait();
		await act(() => router.back());
		await wait();
		expect(events).toHaveLength(1);
		expect(rejects).toHaveLength(1);
	});
});

describe('이벤트 탭은 보이는 쪽만', () => {
	it('T9(가) 앱 복귀: 받은 요청이 보이면 그쪽만', async () => {
		const { events, rejects } = await bothMounted();
		later(31);
		await sendAppState('active');
		await waitFor(() => expect(events).toHaveLength(2));
		expect(rejects).toHaveLength(1);
	});

	it('T9(나) 앱 복귀: 거부된 요청이 보이면 그쪽만', async () => {
		const { events, rejects } = await bothMounted();
		await segment('거부된 요청');
		await wait();
		later(31);
		await sendAppState('active');
		await waitFor(() => expect(rejects).toHaveLength(2));
		expect(events).toHaveLength(1);
	});

	it('T10 숨어 있던 쪽이 다시 보이면 30초가 지났을 때 그쪽 1회, 처음 고를 때는 최초 불러오기만', async () => {
		const { events, rejects } = await bothMounted();
		expect(rejects).toHaveLength(1);
		expect(events).toHaveLength(1);
		later(31);
		await segment('거부된 요청');
		await waitFor(() => expect(rejects).toHaveLength(2));
		expect(events).toHaveLength(1);
	});

	it('T28(가)(나) 탭 복귀: 보이는 쪽만', async () => {
		const { events, rejects } = await bothMounted();
		await tab('전달');
		later(31);
		await tab('이벤트');
		await waitFor(() => expect(events).toHaveLength(2));
		expect(rejects).toHaveLength(1);

		await segment('거부된 요청'); // 거부 목록은 31초가 지나 여기서 1회
		await waitFor(() => expect(rejects).toHaveLength(2));
		await tab('전달');
		later(31);
		await tab('이벤트');
		await waitFor(() => expect(rejects).toHaveLength(3));
		expect(events).toHaveLength(2);
	});

	it('T28(다) 상세 복귀: 보이는 쪽만', async () => {
		const { events, rejects, result } = await bothMounted();
		server.use(http.get(url('/projects/:id/events/140'), () => HttpResponse.json({ ...event('140'), deliveries: [] })), http.get(url('/projects/:id/events/140/body'), () => new HttpResponse('{}')));
		await fireEvent.press(screen.getByText(/#140$/));
		await waitFor(() => expect(result.getPathname()).toBe('/events/140'));
		await wait();
		later(31);
		await act(() => router.back());
		await waitFor(() => expect(events).toHaveLength(2));
		expect(rejects).toHaveLength(1);
		expect(result.getPathname()).toBe('/');
	});
});

describe('상세에서 뒤로 왔을 때', () => {
	it('T11(가) 이벤트 목록 +1', async () => {
		const events = record('/projects/:id/events', () => page([event('101')]));
		server.use(http.get(url('/projects/:id/events/101'), () => HttpResponse.json({ ...event('101'), deliveries: [] })), http.get(url('/projects/:id/events/101/body'), () => new HttpResponse('{}')));
		const result = await renderApp();
		await fireEvent.press(await screen.findByText(/#101$/));
		await waitFor(() => expect(result.getPathname()).toBe('/events/101'));
		await wait();
		const before = events.length;
		later(31);
		await act(() => router.back());
		await waitFor(() => expect(events).toHaveLength(before + 1));
		expect(result.getPathname()).toBe('/');
	});

	it('T11(나) 전달 목록 +1', async () => {
		const deliveries = record('/projects/:id/deliveries', () => page([delivery('9001')]));
		server.use(http.get(url('/projects/:id/deliveries/9001'), () => HttpResponse.json({ ...delivery('9001'), attempts: [] })));
		const result = await renderApp('/deliveries');
		await fireEvent.press(await screen.findByText(/#9001$/));
		await waitFor(() => expect(result.getPathname()).toBe('/deliveries/9001'));
		await wait();
		const before = deliveries.length;
		later(31);
		await act(() => router.back());
		await waitFor(() => expect(deliveries).toHaveLength(before + 1));
		expect(result.getPathname()).toBe('/deliveries');
	});

	it('T11(다) 연결 목록 +1', async () => {
		const connections = record('/projects/:id/connections', () => list([connection(41)]));
		const result = await renderApp('/connections');
		await fireEvent.press(await screen.findByTestId('connection-line1-41'));
		await waitFor(() => expect(result.getPathname()).toBe('/connections/41'));
		await wait();
		const before = connections.length;
		later(31);
		await act(() => router.back());
		await waitFor(() => expect(connections).toHaveLength(before + 1));
		expect(result.getPathname()).toBe('/connections');
	});
});

describe('스크롤 위치와 당겨서 새로고침', () => {
	function threePages() {
		return record('/projects/:id/events', ({ query }) => {
			const cursor = query.get('cursor');
			if (cursor === 'c1') return page([event('137'), event('136')], 'c2', null);
			if (cursor === 'c2') return page([event('135'), event('134')], null, null);
			return page([event('140'), event('139'), event('138')], 'c1', 7);
		});
	}
	async function loadThree() {
		const events = threePages();
		await renderApp();
		await screen.findByText(/#140$/);
		reachEnd('received-list');
		await screen.findByText(/#136$/);
		reachEnd('received-list');
		await screen.findByText(/#134$/);
		return events;
	}

	it('T12 자동 새로고침은 받아 둔 쪽을 모두 다시 받는다', async () => {
		const events = await loadThree();
		const before = events.length;
		await tab('전달');
		later(31);
		await tab('이벤트');
		await waitFor(() => expect(events).toHaveLength(before + 3));
		expect(events.slice(before).map((c) => c.query.get('cursor'))).toEqual([null, 'c1', 'c2']);
		expect(screen.getAllByTestId(/^event-line2-/)).toHaveLength(7);
		expect(screen.getByText(/#134$/)).toBeOnTheScreen();
	});

	it('T13 당겨서 새로고침은 지금처럼 첫 쪽만', async () => {
		const events = await loadThree();
		const before = events.length;
		await pullToRefresh('received-list');
		expect(events.slice(before).map((c) => c.query.get('cursor'))).toEqual([null]);
		await waitFor(() => expect(screen.queryByText(/#134$/)).toBeNull());
	});
});

describe('새로고침 표시', () => {
	it('T14(가)·T15(가) 받은 요청: 자동은 표시 없음, 당기면 표시', async () => {
		let hold: ReturnType<typeof gate> | undefined;
		record('/projects/:id/events', async () => {
			if (hold) await hold.promise;
			return page([event('140')]);
		});
		await renderApp();
		await screen.findByText(/#140$/);

		hold = gate();
		await tab('전달');
		later(31);
		await tab('이벤트');
		await wait();
		expect(refreshing('received-list').refreshing).toBe(false);
		await hold.open();
		await wait();
		expect(refreshing('received-list').refreshing).toBe(false);

		hold = gate();
		const { done: pulled } = await startPull('received-list');
		expect(refreshing('received-list').refreshing).toBe(true);
		await hold.open();
		await wait();
		await act(() => pulled);
		await waitFor(() => expect(refreshing('received-list').refreshing).toBe(false));
	});

	it('T14(나)·T15(나) 연결: 자동은 표시 없음, 당기면 표시', async () => {
		let hold: ReturnType<typeof gate> | undefined;
		record('/projects/:id/connections', async () => {
			if (hold) await hold.promise;
			return list([connection(41)]);
		});
		await renderApp('/connections');
		await screen.findByTestId('connection-line1-41');

		hold = gate();
		later(31);
		await sendAppState('active');
		expect(refreshing('connection-list').refreshing).toBe(false);
		await hold.open();
		await wait();
		expect(refreshing('connection-list').refreshing).toBe(false);

		hold = gate();
		const { done: pulled } = await startPull('connection-list');
		expect(refreshing('connection-list').refreshing).toBe(true);
		await hold.open();
		await act(() => pulled);
		await waitFor(() => expect(refreshing('connection-list').refreshing).toBe(false));
	});

	it('T16 이미 불러오는 중이면 자동 새로고침을 보내지 않는다', async () => {
		let hold: ReturnType<typeof gate> | undefined;
		const events = record('/projects/:id/events', async () => {
			if (hold) await hold.promise;
			return page([event('140')]);
		});
		await renderApp();
		await screen.findByText(/#140$/);
		later(31);
		hold = gate();
		const { done: pulled } = await startPull('received-list');
		await sendAppState('active');
		await tab('전달');
		await tab('이벤트');
		await wait();
		expect(events).toHaveLength(2);
		await hold.open();
		await act(() => pulled);
		expect(events).toHaveLength(2);
	});
});

describe('자동 새로고침이 실패하면 조용히', () => {
	const fail = (message: string) => HttpResponse.json({ code: 'x', message }, { status: 500 });

	it('T17(가) 받은 요청: 목록이 남고 오류 문구 없음', async () => {
		const events = record('/projects/:id/events', () => (events.length === 1 ? page([event('140')]) : fail('이벤트를 읽지 못했습니다.')));
		await renderApp();
		await screen.findByText(/#140$/);
		later(31);
		await sendAppState('active');
		await waitFor(() => expect(events).toHaveLength(2));
		await wait();
		expect(screen.getByText(/#140$/)).toBeOnTheScreen();
		expect(screen.queryByText('이벤트를 읽지 못했습니다.')).toBeNull();
		expect(screen.queryByText('다시 시도')).toBeNull();
	});

	it('T17(나) 연결: 목록이 남고 오류 문구 없음', async () => {
		const connections = record('/projects/:id/connections', () => (connections.length === 1 ? list([connection(41)]) : fail('연결을 읽지 못했습니다.')));
		await renderApp('/connections');
		await screen.findByTestId('connection-line1-41');
		later(31);
		await sendAppState('active');
		await waitFor(() => expect(connections).toHaveLength(2));
		await wait();
		expect(screen.getByTestId('connection-line1-41')).toBeOnTheScreen();
		expect(screen.queryByText('연결을 읽지 못했습니다.')).toBeNull();
	});

	it('T18(가) 빈 받은 요청: 빈 목록 문구 그대로, 당겨서 실패하면 오류 문구', async () => {
		const events = record('/projects/:id/events', () => (events.length === 1 ? page([]) : fail('이벤트를 읽지 못했습니다.')));
		await renderApp();
		await screen.findByText('받은 이벤트가 없습니다. 소스 주소로 웹훅을 보내 보세요.');
		later(31);
		await sendAppState('active');
		await waitFor(() => expect(events).toHaveLength(2));
		await wait();
		expect(screen.getByText('받은 이벤트가 없습니다. 소스 주소로 웹훅을 보내 보세요.')).toBeOnTheScreen();
		expect(screen.queryByText('이벤트를 읽지 못했습니다.')).toBeNull();

		await pullToRefresh('received-list');
		expect(await screen.findByText('이벤트를 읽지 못했습니다.')).toBeOnTheScreen();
	});

	it('T18(나) 빈 연결: 빈 목록 문구 그대로, 당겨서 실패하면 오류 문구', async () => {
		const connections = record('/projects/:id/connections', () => (connections.length === 1 ? list([]) : fail('연결을 읽지 못했습니다.')));
		await renderApp('/connections');
		await screen.findByText('연결이 없습니다. 소스와 목적지를 만든 뒤 이어 주세요.');
		later(31);
		await sendAppState('active');
		await waitFor(() => expect(connections).toHaveLength(2));
		await wait();
		expect(screen.getByText('연결이 없습니다. 소스와 목적지를 만든 뒤 이어 주세요.')).toBeOnTheScreen();
		expect(screen.queryByText('연결을 읽지 못했습니다.')).toBeNull();

		await pullToRefresh('connection-list');
		expect(await screen.findByText('연결을 읽지 못했습니다.')).toBeOnTheScreen();
	});

	// 당기기 실패 → 자동 성공 → 자동 실패: 마지막 실패는 자동이라 오류 문구가 다시 뜨지 않는다
	it.each([
		['received-list', '/', '/projects/:id/events', '받은 이벤트가 없습니다. 소스 주소로 웹훅을 보내 보세요.', '이벤트를 읽지 못했습니다.'],
		['connection-list', '/connections', '/projects/:id/connections', '연결이 없습니다. 소스와 목적지를 만든 뒤 이어 주세요.', '연결을 읽지 못했습니다.'],
	])('T18(다) %s: 당기기 실패 뒤 자동 새로고침이 다시 실패해도 오류 문구 없음', async (listId, path, api, empty, error) => {
		// 1 성공(빈 목록) → 2 당기기 실패 → 3 자동 성공 → 4 자동 실패
		const calls = record(api, () => (calls.length === 1 || calls.length === 3 ? (api.endsWith('events') ? page([]) : list([])) : fail(error)));
		await renderApp(path);
		await screen.findByText(empty);
		later(1);
		await pullToRefresh(listId);
		expect(await screen.findByText(error)).toBeOnTheScreen();
		later(31);
		await sendAppState('active');
		await waitFor(() => expect(calls).toHaveLength(3));
		expect(await screen.findByText(empty)).toBeOnTheScreen();
		later(31);
		await sendAppState('active');
		await waitFor(() => expect(calls).toHaveLength(4));
		await wait();
		expect(screen.getByText(empty)).toBeOnTheScreen();
		expect(screen.queryByText(error)).toBeNull();
	});
});

it('T19 연결 탭은 소스·목적지 이름 목록도 같은 30초 규칙으로', async () => {
	const connections = record('/projects/:id/connections', () => list([connection(41)]));
	const sources = record('/projects/:id/sources', () => list([{ id: 3, project_id: 1, slug: 's', name: sources.length === 1 ? 'stripe' : 'stripe2' }]));
	const destinations = record('/projects/:id/destinations', () => list([{ id: 7, project_id: 1, name: 'hook-a' }]));
	await renderApp('/connections');
	expect(await screen.findByTestId('connection-line1-41')).toHaveTextContent('stripe → hook-a', { exact: true });
	const counts = () => [connections.length, sources.length, destinations.length];
	expect(counts()).toEqual([1, 1, 1]);

	later(29);
	await sendAppState('active');
	expect(counts()).toEqual([1, 1, 1]);

	later(2);
	await sendAppState('active');
	await waitFor(() => expect(counts()).toEqual([2, 2, 2]));
	await waitFor(() => expect(screen.getByTestId('connection-line1-41')).toHaveTextContent('stripe2 → hook-a', { exact: true }));
});

describe('회귀', () => {
	it('T21 프로젝트가 없으면 탭·앱 복귀에도 목록 요청 없음', async () => {
		server.use(http.get(url('/projects'), () => HttpResponse.json({ data: [], next_cursor: null })));
		const calls = ['events', 'deliveries', 'connections', 'sources', 'destinations'].map((name) => record(`/projects/:id/${name}`, () => list([])));
		await renderApp();
		expect(await screen.findByText('프로젝트를 먼저 만드세요.')).toBeOnTheScreen();
		await tab('전달');
		await tab('연결');
		later(31);
		for (const title of ['이벤트', '전달', '연결']) {
			await tab(title);
			await sendAppState('active');
		}
		expect(calls.map((c) => c.length)).toEqual([0, 0, 0, 0, 0]);
		expect(screen.getAllByText('프로젝트를 먼저 만드세요.').length).toBeGreaterThanOrEqual(1);
	});

	it('T22 상세에서 작업(invalidate)한 뒤 돌아와도 목록 요청이 겹치지 않는다', async () => {
		const events = record('/projects/:id/events', () => page([event('101')]));
		server.use(
			http.get(url('/projects/:id/events/101'), () => HttpResponse.json({ ...event('101'), deliveries: [] })),
			http.get(url('/projects/:id/events/101/body'), () => new HttpResponse('{}')),
		);
		const result = await renderApp();
		await screen.findByText(/#101$/);
		later(31);
		await fireEvent.press(screen.getByText(/#101$/));
		await waitFor(() => expect(result.getPathname()).toBe('/events/101'));
		// 상세의 작업이 끝나면 하는 일과 같다(event-detail 테스트가 다시 보내기 흐름을 본다)
		await act(async () => {
			await queryClient.invalidateQueries({ queryKey: ['events'] });
		});
		await waitFor(() => expect(events).toHaveLength(2));
		await act(() => router.back());
		await wait();
		expect(events).toHaveLength(2);
	});

	it('T23 더보기의 소스·목적지 목록 화면은 자동 새로고침하지 않는다', async () => {
		const sources = record('/projects/:id/sources', () => list([]));
		const destinations = record('/projects/:id/destinations', () => list([]));
		const result = await renderApp('/sources');
		await waitFor(() => expect(sources.length).toBeGreaterThanOrEqual(1));
		await wait();
		const before = sources.length;
		later(31);
		await sendAppState('active');
		expect(sources).toHaveLength(before);

		await act(() => router.push('/destinations'));
		await waitFor(() => expect(result.getPathname()).toBe('/destinations'));
		await wait();
		const dBefore = destinations.length;
		later(31);
		await sendAppState('active');
		expect(destinations).toHaveLength(dBefore);
	});

	it('T24 연결 상세·새 연결 화면은 자동 새로고침하지 않는다', async () => {
		const connections = record('/projects/:id/connections', () => list([connection(41)]));
		const sources = record('/projects/:id/sources', () => list([{ id: 3, project_id: 1, slug: 's', name: 'stripe' }]));
		const destinations = record('/projects/:id/destinations', () => list([{ id: 7, project_id: 1, name: 'hook-a' }]));
		const result = await renderApp('/connections/41');
		await waitFor(() => expect(result.getPathname()).toBe('/connections/41'));
		await waitFor(() => expect(connections.length).toBeGreaterThanOrEqual(1));
		await wait();
		const counts = () => [connections.length, sources.length, destinations.length];
		const before = counts();
		later(31);
		await sendAppState('active');
		expect(counts()).toEqual(before);

		await act(() => router.push('/connections/new'));
		await waitFor(() => expect(result.getPathname()).toBe('/connections/new'));
		await wait();
		const beforeNew = counts();
		later(31);
		await sendAppState('active');
		expect(counts()).toEqual(beforeNew);
	});

	it('T25 로그아웃 뒤에는 앱 복귀에도 요청이 없다(구독 해제)', async () => {
		const events = record('/projects/:id/events', () => page([event('140')]));
		await renderApp();
		await screen.findByText(/#140$/);
		const subscribed = appState.size;
		expect(subscribed).toBeGreaterThan(0);
		await act(() => signOut());
		await screen.findByText('개발용 로그인');
		expect(removed).toHaveBeenCalledTimes(subscribed);
		expect(appState.size).toBe(0);
		later(31);
		await sendAppState('active');
		expect(events).toHaveLength(1);
	});
});
