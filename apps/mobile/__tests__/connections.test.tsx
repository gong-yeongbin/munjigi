import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { http, HttpResponse } from 'msw';
import { Alert, type AlertButton } from 'react-native';
import { createConnection, deleteConnection, describeRetry, listConnections, pauseConnection, updateConnection } from '@/features/connections/api';
import { getToken } from '@/shared/api/token';
import { signOut } from '@/features/auth/session';
import { draftOf, ruleOf } from '@/features/connections/RetryFields';
import { setupDeliveries } from '../test/deliveries';
import { params, pullToRefresh, record, restoreClock } from '../test/events';
import { renderApp } from '../test/render-app';
import { server, url } from '../test/server';

type Over = Record<string, unknown>;
// 소스 stripe(3) → 목적지 hook-a(7), 2배씩 · 300초 · 9회, 보내는 중
const connection = (id: number, over: Over = {}) => ({ id, source_id: 3, destination_id: 7, retry_strategy: 'exponential', retry_interval_ms: 300000, retry_count: 9, paused_at: null, created_at: '', updated_at: '', ...over });
const list = (data: unknown[]) => HttpResponse.json({ data, next_cursor: null });

beforeEach(setupDeliveries);
afterEach(async () => {
	await signOut();
	restoreClock();
	jest.mocked(Alert.alert).mockRestore?.();
});

// 요청 메서드·경로·본문을 기록하는 쓰기 핸들러
function writes(respond: (method: string) => Response = () => HttpResponse.json(connection(41))) {
	const seen: { method: string; path: string; body: unknown }[] = [];
	server.use(
		http.all(url('/projects/:id/connections/*'), async ({ request }) => {
			const text = await request.text();
			seen.push({ method: request.method, path: new URL(request.url).pathname, body: text ? JSON.parse(text) : undefined });
			return respond(request.method);
		}),
		http.post(url('/projects/:id/connections'), async ({ request }) => {
			seen.push({ method: 'POST', path: new URL(request.url).pathname, body: await request.json() });
			return respond('POST');
		}),
	);
	return seen;
}
const button = (name: string) => screen.getByRole('button', { name });
const alertButtons = () => jest.mocked(Alert.alert).mock.calls.at(-1)![2] as [AlertButton, AlertButton];

describe('연결 API', () => {
	it('백엔드 경로·본문 그대로', async () => {
		const seen = writes();
		const gets = record('/projects/:id/connections', () => list([connection(41)]));
		expect(await listConnections(1)).toEqual([connection(41)]);
		expect(params(gets[0])).toEqual({ limit: '200' });
		const rule = { retry_strategy: 'linear' as const, retry_interval_ms: 1000, retry_count: 0 };
		await createConnection(1, { source_id: 3, destination_id: 7, ...rule });
		await updateConnection(1, 41, rule);
		await pauseConnection(1, 41, true);
		await pauseConnection(1, 41, false);
		await deleteConnection(1, 41);
		expect(seen.map((s) => `${s.method} ${s.path}`)).toEqual([
			'POST /projects/1/connections',
			'PATCH /projects/1/connections/41',
			'POST /projects/1/connections/41/pause',
			'POST /projects/1/connections/41/unpause',
			'DELETE /projects/1/connections/41',
		]);
		expect(seen[0]?.body).toEqual({ source_id: 3, destination_id: 7, ...rule });
		expect(seen[1]?.body).toEqual(rule);
		expect(describeRetry(connection(1) as never)).toBe('2배씩 · 300초 · 9회');
	});

	it('재시도 칸 글자를 규칙으로: 0 이상 정수만', () => {
		expect(draftOf({ retry_strategy: 'exponential', retry_interval_ms: 300000, retry_count: 9 })).toEqual({ retry_strategy: 'exponential', interval: '300', count: '9' });
		expect(ruleOf({ retry_strategy: 'linear', interval: '30', count: '0' })).toEqual({ retry_strategy: 'linear', retry_interval_ms: 30000, retry_count: 0 });
		for (const bad of ['', '1.5', 'abc', '-1']) {
			expect(ruleOf({ retry_strategy: 'linear', interval: bad, count: '1' })).toBeNull();
			expect(ruleOf({ retry_strategy: 'linear', interval: '1', count: bad })).toBeNull();
		}
	});
});

describe('연결 탭 목록', () => {
	it('한 번에 200개, 카드 두 줄, 당기면 다시 읽는다', async () => {
		const calls = record('/projects/:id/connections', () => list([connection(41), connection(42, { source_id: 99, destination_id: 98, retry_strategy: 'linear', retry_interval_ms: 1000, retry_count: 0, paused_at: '2026-03-10T00:00:00Z' })]));
		await renderApp('/connections');
		expect(await screen.findByTestId('connection-line1-41')).toHaveTextContent('stripe → hook-a', { exact: true });
		expect(screen.getByTestId('connection-line2-41')).toHaveTextContent('2배씩 · 300초 · 9회 · 보내는 중 · #41', { exact: true });
		expect(screen.getByTestId('connection-line1-42')).toHaveTextContent('#99 → #98', { exact: true });
		expect(screen.getByTestId('connection-line2-42')).toHaveTextContent('같은 간격 · 1초 · 0회 · 일시 정지 · #42', { exact: true });
		expect(calls.map(params)).toEqual([{ limit: '200' }]);
		expect(screen.getAllByText('연결').length).toBeGreaterThanOrEqual(2);

		await pullToRefresh('connection-list');
		await waitFor(() => expect(calls).toHaveLength(2));
	});

	it('빈 목록·오류 문구', async () => {
		await renderApp('/connections');
		expect(await screen.findByText('연결이 없습니다. 소스와 목적지를 만든 뒤 이어 주세요.')).toBeOnTheScreen();
		expect(button('새 연결')).toBeEnabled();
	});

	it('목록을 읽지 못하면 오류 문구', async () => {
		server.use(http.get(url('/projects/:id/connections'), () => HttpResponse.json({ code: 'x', message: '연결을 읽지 못했습니다.' }, { status: 500 })));
		await renderApp('/connections');
		expect(await screen.findByText('연결을 읽지 못했습니다.')).toBeOnTheScreen();
		expect(await getToken()).toBe('jwt');
	});

	it('프로젝트가 없으면 요청하지 않고 새 연결도 꺼진다', async () => {
		server.use(http.get(url('/projects'), () => list([])));
		const calls = record('/projects/:id/connections', () => list([]));
		await renderApp('/connections');
		expect(await screen.findByText('프로젝트를 먼저 만드세요.')).toBeOnTheScreen();
		expect(button('새 연결')).toBeDisabled();
		expect(calls).toHaveLength(0);
	});
});

describe('연결 상세', () => {
	async function openDetail(over: Over = {}) {
		const calls = record('/projects/:id/connections', () => list([connection(41, over)]));
		const result = await renderApp('/connections');
		await fireEvent.press(await screen.findByText('stripe → hook-a'));
		await waitFor(() => expect(result.getPathname()).toBe('/connections/41'));
		await screen.findByText('재시도');
		return { result, calls };
	}

	it('카드를 누르면 열리고 제목은 소스 → 목적지, 재시도 칸은 그 연결 값', async () => {
		const { result } = await openDetail({ retry_strategy: 'linear', retry_interval_ms: 30000, retry_count: 4 });
		expect(headerTitles()).toContain('stripe → hook-a');
		expect(screen.getByLabelText('간격(초)')).toHaveDisplayValue('30');
		expect(screen.getByLabelText('횟수')).toHaveDisplayValue('4');
		expect(button('같은 간격')).toBeSelected();
		expect(screen.getByText(/^매번 같은 간격입니다\./)).toBeOnTheScreen();
		await act(() => router.back());
		await waitFor(() => expect(result.getPathname()).toBe('/connections'));
	});

	it('없는 연결이면 문구', async () => {
		record('/projects/:id/connections', () => list([]));
		await renderApp('/connections/99');
		expect(await screen.findByText('연결을 찾을 수 없습니다.')).toBeOnTheScreen();
	});

	it('저장: 고친 값을 PATCH, 성공 Alert, 잘못된 칸이면 꺼짐', async () => {
		jest.spyOn(Alert, 'alert');
		const seen = writes();
		await openDetail();
		await fireEvent.press(button('같은 간격'));
		expect(screen.getByText(/^매번 같은 간격입니다\./)).toBeOnTheScreen();
		await fireEvent.changeText(screen.getByLabelText('간격(초)'), '');
		expect(button('저장')).toBeDisabled();
		await fireEvent.changeText(screen.getByLabelText('간격(초)'), '1.5');
		expect(button('저장')).toBeDisabled();
		await fireEvent.changeText(screen.getByLabelText('간격(초)'), '30');
		await fireEvent.changeText(screen.getByLabelText('횟수'), '2');
		await fireEvent.press(button('저장'));
		await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith('재시도 설정을 저장했습니다. 다음 시도부터 적용됩니다.'));
		expect(seen).toEqual([{ method: 'PATCH', path: '/projects/1/connections/41', body: { retry_strategy: 'linear', retry_interval_ms: 30000, retry_count: 2 } }]);
	});

	it('저장 실패는 오류 Alert', async () => {
		jest.spyOn(Alert, 'alert');
		writes(() => HttpResponse.json({ code: 'validation_failed', message: '간격은 24시간 이하입니다.' }, { status: 400 }));
		await openDetail();
		await fireEvent.changeText(screen.getByLabelText('간격(초)'), '999999');
		await fireEvent.press(button('저장'));
		await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith('간격은 24시간 이하입니다.'));
	});

	it('일시 정지: 확인 없이 POST pause, Alert, 다시 읽으면 일시 정지 중', async () => {
		jest.spyOn(Alert, 'alert');
		const seen = writes();
		let paused = false;
		const calls = record('/projects/:id/connections', () => list([connection(41, { paused_at: paused ? '2026-03-10T00:00:00Z' : null })]));
		await renderApp('/connections');
		await fireEvent.press(await screen.findByText('stripe → hook-a'));
		expect(await screen.findByText('보내는 중')).toBeOnTheScreen();
		expect(screen.getByText('일시 정지하면 들어오는 웹훅을 저장만 하고 보내지 않습니다. 재개해도 그동안의 것은 저절로 보내지 않습니다.')).toBeOnTheScreen();
		paused = true;
		await fireEvent.press(button('일시 정지'));
		await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith('일시 정지했습니다. 들어오는 웹훅은 보류됩니다.'));
		expect(seen.map((s) => `${s.method} ${s.path}`)).toEqual(['POST /projects/1/connections/41/pause']);
		expect(await screen.findByText('일시 정지 중')).toBeOnTheScreen();
		expect(screen.getByText('들어오는 웹훅은 저장만 하고 보류해 둡니다. 재개하면 그 뒤에 들어오는 것만 보내고, 보류된 것은 전달 화면에서 직접 다시 보낼 수 있습니다.')).toBeOnTheScreen();
		expect(calls.length).toBeGreaterThanOrEqual(2);
	});

	it('재개: POST unpause, Alert', async () => {
		jest.spyOn(Alert, 'alert');
		const seen = writes();
		await openDetail({ paused_at: '2026-03-10T00:00:00Z' });
		await fireEvent.press(button('재개'));
		await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith('재개했습니다. 지금부터 들어오는 웹훅을 보냅니다. 보류된 전달은 전달 화면에서 직접 다시 보내세요. 보낸 만큼 사용량에 더해집니다.'));
		expect(seen.map((s) => `${s.method} ${s.path}`)).toEqual(['POST /projects/1/connections/41/unpause']);
	});

	it('일시 정지 실패는 오류 Alert', async () => {
		jest.spyOn(Alert, 'alert');
		writes(() => new HttpResponse(null, { status: 500 }));
		await openDetail();
		await fireEvent.press(button('일시 정지'));
		await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith('요청에 실패했습니다.'));
	});

	it('삭제: 확인을 거친다. 그대로 두기면 요청 없음, 지우기면 DELETE 후 목록으로', async () => {
		jest.spyOn(Alert, 'alert');
		const seen = writes(() => new HttpResponse(null, { status: 204 }));
		let gone = false;
		record('/projects/:id/connections', () => list(gone ? [] : [connection(41)]));
		const result = await renderApp('/connections');
		await fireEvent.press(await screen.findByText('stripe → hook-a'));
		await fireEvent.press(await screen.findByRole('button', { name: '연결 삭제' }));
		expect(Alert.alert).toHaveBeenCalledWith('이 연결을 지울까요?', '이 소스로 오는 웹훅은 더 이상 이 목적지로 가지 않습니다. 아직 보내지 않은 전달은 취소됩니다. 소스와 목적지는 남습니다.', [
			expect.objectContaining({ text: '그대로 두기', style: 'cancel' }),
			expect.objectContaining({ text: '지우기', style: 'destructive' }),
		]);
		alertButtons()[0].onPress?.();
		expect(seen).toHaveLength(0);

		gone = true;
		await act(async () => alertButtons()[1].onPress?.());
		await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith('연결을 지웠습니다. 남은 전달은 취소됩니다.'));
		expect(seen.map((s) => `${s.method} ${s.path}`)).toEqual(['DELETE /projects/1/connections/41']);
		await waitFor(() => expect(result.getPathname()).toBe('/connections'));
		expect(await screen.findByText('연결이 없습니다. 소스와 목적지를 만든 뒤 이어 주세요.')).toBeOnTheScreen();
	});

	it('삭제 실패는 오류 Alert, 화면 유지', async () => {
		jest.spyOn(Alert, 'alert');
		writes(() => HttpResponse.json({ code: 'x', message: '지울 수 없습니다.' }, { status: 409 }));
		const { result } = await openDetail();
		await fireEvent.press(button('연결 삭제'));
		await act(async () => alertButtons()[1].onPress?.());
		await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith('지울 수 없습니다.'));
		expect(result.getPathname()).toBe('/connections/41');
	});
});

describe('새 연결', () => {
	async function openNew() {
		const result = await renderApp('/connections');
		await fireEvent.press(await screen.findByRole('button', { name: '새 연결' }));
		await waitFor(() => expect(result.getPathname()).toBe('/connections/new'));
		return result;
	}

	it('소스·목적지를 둘 다 골라야 켜지고, 기본 재시도로 POST, 성공하면 목록으로', async () => {
		jest.spyOn(Alert, 'alert');
		const seen = writes();
		let made = false;
		const calls = record('/projects/:id/connections', () => list(made ? [connection(41)] : []));
		const result = await openNew();
		expect(headerTitles()).toContain('새 연결');
		expect(await screen.findByRole('button', { name: 'stripe' })).toBeOnTheScreen();
		expect(await screen.findByRole('button', { name: 'hook-a' })).toBeOnTheScreen();
		expect(screen.getByLabelText('간격(초)')).toHaveDisplayValue('300');
		expect(screen.getByLabelText('횟수')).toHaveDisplayValue('9');
		expect(button('2배씩')).toBeSelected();
		expect(button('연결하기')).toBeDisabled();
		await fireEvent.press(button('stripe'));
		expect(button('stripe')).toBeSelected();
		expect(button('연결하기')).toBeDisabled();
		await fireEvent.press(button('hook-a'));
		await fireEvent.changeText(screen.getByLabelText('횟수'), 'x');
		expect(button('연결하기')).toBeDisabled();
		await fireEvent.changeText(screen.getByLabelText('횟수'), '9');
		expect(button('연결하기')).toBeEnabled();

		made = true;
		await fireEvent.press(button('연결하기'));
		await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith('연결했습니다. 이제 이 소스로 오는 웹훅이 목적지로 갑니다.'));
		expect(seen).toEqual([{ method: 'POST', path: '/projects/1/connections', body: { source_id: 3, destination_id: 7, retry_strategy: 'exponential', retry_interval_ms: 300000, retry_count: 9 } }]);
		await waitFor(() => expect(result.getPathname()).toBe('/connections'));
		expect(await screen.findByText('stripe → hook-a')).toBeOnTheScreen();
		expect(calls.length).toBeGreaterThanOrEqual(2);
	});

	it('소스·목적지가 없으면 안내', async () => {
		server.use(
			http.get(url('/projects/:id/sources'), () => list([])),
			http.get(url('/projects/:id/destinations'), () => list([])),
		);
		await openNew();
		expect(await screen.findByText('소스가 없습니다. 소스 화면에서 먼저 만드세요.')).toBeOnTheScreen();
		expect(screen.getByText('목적지가 없습니다. 목적지 화면에서 먼저 만드세요.')).toBeOnTheScreen();
		expect(button('연결하기')).toBeDisabled();
	});

	it('만들기 실패는 오류 Alert, 화면 유지', async () => {
		jest.spyOn(Alert, 'alert');
		writes(() => HttpResponse.json({ code: 'connection_exists', message: '이미 이어진 소스와 목적지입니다.' }, { status: 409 }));
		const result = await openNew();
		await fireEvent.press(await screen.findByRole('button', { name: 'stripe' }));
		await fireEvent.press(await screen.findByRole('button', { name: 'hook-a' }));
		await fireEvent.press(button('연결하기'));
		await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith('이미 이어진 소스와 목적지입니다.'));
		expect(result.getPathname()).toBe('/connections/new');
	});
});

// 네이티브 스택 헤더는 jest에서 글자로 그려지지 않는다. 헤더 설정(RNSScreenStackHeaderConfig)의 title을 모은다
type Host = { type: unknown; props: Record<string, unknown>; children: (Host | string)[] };
function headerTitles(): string[] {
	const titles: string[] = [];
	const walk = (node: Host | string) => {
		if (typeof node === 'string') return;
		if (node.type === 'RNSScreenStackHeaderConfig' && typeof node.props.title === 'string') titles.push(node.props.title);
		node.children.forEach(walk);
	};
	walk(screen.root as unknown as Host);
	return titles;
}

describe('연결 화면 바로 열기', () => {
	it('프로젝트가 없으면 상세는 프로젝트 문구', async () => {
		server.use(http.get(url('/projects'), () => list([])));
		await renderApp('/connections/5');
		expect(await screen.findByText('프로젝트를 먼저 만드세요.')).toBeOnTheScreen();
		expect(screen.queryByText('불러오는 중')).toBeNull();
	});

	it('주소로 상세·새 연결을 바로 연다, 재시도 칸은 숫자 키보드', async () => {
		record('/projects/:id/connections', () => list([connection(5)]));
		const result = await renderApp('/connections/5');
		expect(await screen.findByText('재시도')).toBeOnTheScreen();
		expect(result.getPathname()).toBe('/connections/5');
		expect(screen.getByLabelText('간격(초)').props.keyboardType).toBe('number-pad');
		expect(screen.getByLabelText('횟수').props.keyboardType).toBe('number-pad');
		await act(() => router.replace('/connections/new'));
		expect(await screen.findByRole('button', { name: '연결하기' })).toBeOnTheScreen();
	});

	it('상세 목록 요청이 401이면 로그인 화면', async () => {
		server.use(http.get(url('/projects/:id/connections'), () => new HttpResponse(null, { status: 401 })));
		await renderApp('/connections/5');
		expect(await screen.findByText('개발용 로그인')).toBeOnTheScreen();
		expect(await getToken()).toBeNull();
	});
});
