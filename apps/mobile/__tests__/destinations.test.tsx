import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { http, HttpResponse } from 'msw';
import { Alert, type AlertButton } from 'react-native';
import { createDestination, deleteDestination, listDestinations, updateDestination } from '@/features/destinations/api';
import { signOut } from '@/features/auth/session';
import { setupDeliveries } from '../test/deliveries';
import { params, pullToRefresh, record, restoreClock } from '../test/events';
import { renderApp } from '../test/render-app';
import { server, url } from '../test/server';

type Over = Record<string, unknown>;
const destination = (id: number, over: Over = {}) => ({ id, project_id: 1, name: 'hook-a', url: 'https://a.example.com/hook', headers: {}, timeout_ms: 10000, concurrency: 5, created_at: '', updated_at: '', ...over });
const list = (data: unknown[]) => HttpResponse.json({ data, next_cursor: null });

beforeEach(setupDeliveries);
afterEach(async () => {
	await signOut();
	restoreClock();
	jest.mocked(Alert.alert).mockRestore?.();
});

// 쓰기 요청의 메서드·경로·본문 기록
function writes(respond: () => Response = () => HttpResponse.json(destination(7))) {
	const seen: { method: string; path: string; body: unknown }[] = [];
	const handle = async ({ request }: { request: Request }) => {
		const text = await request.text();
		seen.push({ method: request.method, path: new URL(request.url).pathname, body: text ? JSON.parse(text) : undefined });
		return respond();
	};
	server.use(http.all(url('/projects/:id/destinations/*'), handle), http.post(url('/projects/:id/destinations'), handle));
	return seen;
}
const button = (name: string) => screen.getByRole('button', { name });
const input = (label: string) => screen.getByLabelText(label);
const alertButtons = () => jest.mocked(Alert.alert).mock.calls.at(-1)![2] as [AlertButton, AlertButton];

async function openDetail(over: Over = {}) {
	record('/projects/:id/destinations', () => list([destination(7, over)]));
	const result = await renderApp('/destinations');
	await fireEvent.press(await screen.findByText(String(over.name ?? 'hook-a')));
	await waitFor(() => expect(result.getPathname()).toBe('/destinations/7'));
	await screen.findByRole('button', { name: '목적지 삭제' });
	return result;
}

describe('목적지 API', () => {
	it('백엔드 경로·본문 그대로', async () => {
		const seen = writes();
		const gets = record('/projects/:id/destinations', () => list([destination(7)]));
		expect(await listDestinations(1)).toEqual([destination(7)]);
		expect(params(gets[0])).toEqual({ limit: '200' });
		const body = { name: 'a', url: 'https://x', timeout_ms: 10000, concurrency: 5 };
		expect(await createDestination(1, body)).toEqual(destination(7));
		expect(await updateDestination(1, 7, { name: 'b' })).toEqual(destination(7));
		await deleteDestination(1, 7);
		expect(seen).toEqual([
			{ method: 'POST', path: '/projects/1/destinations', body },
			{ method: 'PATCH', path: '/projects/1/destinations/7', body: { name: 'b' } },
			{ method: 'DELETE', path: '/projects/1/destinations/7', body: undefined },
		]);
	});
});

describe('목적지 목록', () => {
	it('더보기 → 목적지, 200개 한 번, 카드 두 줄, 당기면 다시 읽는다', async () => {
		const calls = record('/projects/:id/destinations', () => list([destination(7), destination(8, { name: 'hook-b', url: 'https://b.example.com', concurrency: 20, timeout_ms: 30000 })]));
		const result = await renderApp('/more');
		await fireEvent.press(await screen.findByRole('button', { name: '목적지' }));
		await waitFor(() => expect(result.getPathname()).toBe('/destinations'));
		expect(await screen.findByTestId('destination-line2-7')).toHaveTextContent('https://a.example.com/hook · 동시 5 · 타임아웃 10초 · #7', { exact: true });
		expect(screen.getByTestId('destination-line1-8')).toHaveTextContent('hook-b', { exact: true });
		expect(screen.getByTestId('destination-line2-8')).toHaveTextContent('https://b.example.com · 동시 20 · 타임아웃 30초 · #8', { exact: true });
		expect(headerTitles()).toContain('목적지');
		expect(calls.map(params).at(-1)).toEqual({ limit: '200' });
		const before = calls.length;
		await pullToRefresh('destination-list');
		await waitFor(() => expect(calls.length).toBe(before + 1));
	});

	it('더보기 메뉴 순서는 소스·목적지·로그아웃', async () => {
		await renderApp('/more');
		await screen.findByText('목적지');
		const order = ['소스', '목적지', '로그아웃'].map((name) => screen.getAllByRole('button').findIndex((b) => b === screen.getByRole('button', { name })));
		expect(order).toEqual([...order].sort((a, b) => a - b));
	});

	it('빈 목록 문구, 새 목적지 켜짐', async () => {
		server.use(http.get(url('/projects/:id/destinations'), () => list([])));
		await renderApp('/destinations');
		expect(await screen.findByText('목적지가 없습니다. 웹훅을 받을 고객 서버 주소를 등록하세요.')).toBeOnTheScreen();
		expect(button('새 목적지')).toBeEnabled();
	});

	it('읽지 못하면 목록·상세 모두 오류 문구', async () => {
		server.use(http.get(url('/projects/:id/destinations'), () => HttpResponse.json({ code: 'x', message: '목적지를 읽지 못했습니다.' }, { status: 500 })));
		await renderApp('/destinations');
		expect(await screen.findByText('목적지를 읽지 못했습니다.')).toBeOnTheScreen();
		await act(() => router.push('/destinations/7'));
		await waitFor(() => expect(screen.getAllByText('목적지를 읽지 못했습니다.', { includeHiddenElements: true })).toHaveLength(2));
	});

	it('응답 전에는 목록·상세 모두 불러오는 중', async () => {
		let release = () => {};
		const gate = new Promise<void>((r) => (release = r));
		server.use(
			http.get(url('/projects/:id/destinations'), async () => {
				await gate;
				return list([destination(7)]);
			}),
		);
		await renderApp('/destinations');
		expect(await screen.findByText('불러오는 중')).toBeOnTheScreen();
		await act(() => router.push('/destinations/7'));
		await waitFor(() => expect(screen.getAllByText('불러오는 중', { includeHiddenElements: true })).toHaveLength(2));
		release();
		expect(await screen.findByRole('button', { name: '목적지 삭제' })).toBeOnTheScreen();
	});

	it('프로젝트가 없으면 문구, 새 목적지 꺼짐, 상세도 프로젝트 문구', async () => {
		server.use(http.get(url('/projects'), () => list([])));
		await renderApp('/destinations');
		expect(await screen.findByText('프로젝트를 먼저 만드세요.')).toBeOnTheScreen();
		expect(button('새 목적지')).toBeDisabled();
		await act(() => router.push('/destinations/7'));
		await waitFor(() => expect(screen.getAllByText('프로젝트를 먼저 만드세요.', { includeHiddenElements: true })).toHaveLength(2));
	});

	it('연결 탭 빈 목록의 목적지 링크', async () => {
		const result = await renderApp('/connections');
		await fireEvent.press(await screen.findByRole('link', { name: '목적지' }));
		await waitFor(() => expect(result.getPathname()).toBe('/destinations'));
	});

	it('연결을 읽지 못하면 목적지 링크도 없다', async () => {
		server.use(http.get(url('/projects/:id/connections'), () => HttpResponse.json({ code: 'x', message: '연결을 읽지 못했습니다.' }, { status: 500 })));
		await renderApp('/connections');
		expect(await screen.findByText('연결을 읽지 못했습니다.')).toBeOnTheScreen();
		expect(screen.queryByRole('link', { name: '목적지' })).toBeNull();
	});
});

describe('목적지 상세', () => {
	it('없는 목적지면 문구', async () => {
		await renderApp('/destinations/99');
		expect(await screen.findByText('목적지를 찾을 수 없습니다.')).toBeOnTheScreen();
	});

	it('제목은 이름, 초기값, 헤더를 안 건드리면 headers 없이 저장', async () => {
		jest.spyOn(Alert, 'alert');
		const seen = writes();
		await openDetail({ headers: { Authorization: 'Bearer ****', 'X-Team': 'pay' } });
		expect(headerTitles()).toContain('hook-a');
		expect(input('이름')).toHaveDisplayValue('hook-a');
		expect(input('주소')).toHaveDisplayValue('https://a.example.com/hook');
		expect(input('헤더 값 1')).toHaveDisplayValue('Bearer ****');
		expect(input('타임아웃(초)')).toHaveDisplayValue('10');
		expect(input('동시 요청 수')).toHaveDisplayValue('5');
		expect(input('타임아웃(초)').props.keyboardType).toBe('number-pad');
		expect(screen.queryByText('가려진 값(****)은 다시 넣어야 저장됩니다.')).toBeNull();
		await fireEvent.changeText(input('이름'), ' 주문 서버 ');
		await fireEvent.press(button('저장'));
		await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith('저장했습니다. 다음 전달부터 적용됩니다.'));
		expect(seen).toEqual([{ method: 'PATCH', path: '/projects/1/destinations/7', body: { name: '주문 서버', url: 'https://a.example.com/hook', timeout_ms: 10000, concurrency: 5 } }]);
	});

	it('헤더를 건드리면 가려진 값이 남은 동안 저장 꺼짐, 다시 넣으면 전체 headers', async () => {
		jest.spyOn(Alert, 'alert');
		const seen = writes();
		await openDetail({ headers: { Authorization: 'Bearer ****' } });
		await fireEvent.press(button('헤더 추가'));
		expect(screen.getByText('가려진 값(****)은 다시 넣어야 저장됩니다.')).toBeOnTheScreen();
		expect(button('저장')).toBeDisabled();
		await fireEvent.changeText(input('헤더 값 1'), 'Bearer new-token');
		await fireEvent.changeText(input('헤더 이름 2'), 'X-Team');
		expect(button('저장')).toBeDisabled();
		await fireEvent.changeText(input('헤더 값 2'), ' pay ');
		await fireEvent.press(button('저장'));
		await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith('저장했습니다. 다음 전달부터 적용됩니다.'));
		expect(seen[0]?.body).toEqual({ name: 'hook-a', url: 'https://a.example.com/hook', headers: { Authorization: 'Bearer new-token', 'X-Team': 'pay' }, timeout_ms: 10000, concurrency: 5 });
	});

	it('헤더를 바꿨다 되돌리면 안 바꾼 것, 이름 없는 빈 줄은 가려진 값 검사에서 빠진다', async () => {
		jest.spyOn(Alert, 'alert');
		const seen = writes();
		await openDetail({ headers: { Authorization: 'Bearer ****' } });
		await fireEvent.changeText(input('헤더 값 1'), 'Bearer x');
		await fireEvent.changeText(input('헤더 값 1'), 'Bearer ****');
		expect(screen.queryByText('가려진 값(****)은 다시 넣어야 저장됩니다.')).toBeNull();
		await fireEvent.press(button('저장'));
		await waitFor(() => expect(seen).toHaveLength(1));
		expect(seen[0]?.body).not.toHaveProperty('headers');
		await fireEvent.changeText(input('헤더 이름 1'), '');
		expect(screen.queryByText('가려진 값(****)은 다시 넣어야 저장됩니다.')).toBeNull();
		expect(button('저장')).toBeEnabled();
	});

	it('헤더를 모두 지우면 headers null', async () => {
		jest.spyOn(Alert, 'alert');
		const seen = writes();
		await openDetail({ headers: { Authorization: 'Bearer ****' } });
		await fireEvent.press(button('헤더 1 지우기'));
		await fireEvent.press(button('저장'));
		await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith('저장했습니다. 다음 전달부터 적용됩니다.'));
		expect(seen[0]?.body).toEqual({ name: 'hook-a', url: 'https://a.example.com/hook', headers: null, timeout_ms: 10000, concurrency: 5 });
	});

	it('저장 중에는 저장이 꺼져 한 번만 보내고, 끝나면 목록을 다시 읽는다', async () => {
		jest.spyOn(Alert, 'alert');
		let release = () => {};
		const gate = new Promise<void>((r) => (release = r));
		const seen = writes();
		server.use(
			http.patch(url('/projects/:id/destinations/:did'), async ({ request }) => {
				seen.push({ method: 'PATCH', path: new URL(request.url).pathname, body: await request.json() });
				await gate;
				return HttpResponse.json(destination(7));
			}),
		);
		await openDetail();
		const gets = record('/projects/:id/destinations', () => list([destination(7)]));
		await fireEvent.press(button('저장'));
		await waitFor(() => expect(button('저장')).toBeDisabled());
		await fireEvent.press(button('저장'));
		release();
		await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith('저장했습니다. 다음 전달부터 적용됩니다.'));
		expect(seen).toHaveLength(1);
		await waitFor(() => expect(gets.length).toBeGreaterThanOrEqual(1));
		await waitFor(() => expect(button('저장')).toBeEnabled());
	});

	it('저장 실패는 오류 Alert', async () => {
		jest.spyOn(Alert, 'alert');
		writes(() => HttpResponse.json({ code: 'x', message: '내부망 주소는 쓸 수 없습니다.' }, { status: 400 }));
		await openDetail();
		await fireEvent.press(button('저장'));
		await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith('내부망 주소는 쓸 수 없습니다.'));
	});

	it('삭제: 확인을 거치고, 지우면 목록으로', async () => {
		jest.spyOn(Alert, 'alert');
		const seen = writes(() => new HttpResponse(null, { status: 204 }));
		let gone = false;
		record('/projects/:id/destinations', () => list(gone ? [] : [destination(7)]));
		const result = await renderApp('/destinations');
		await fireEvent.press(await screen.findByText('hook-a'));
		await fireEvent.press(await screen.findByRole('button', { name: '목적지 삭제' }));
		expect(Alert.alert).toHaveBeenCalledWith('이 목적지를 지울까요?', '이어진 연결이 같이 지워지고, 아직 보내지 않은 전달은 취소됩니다. 받은 이벤트는 남습니다.', [
			expect.objectContaining({ text: '그대로 두기', style: 'cancel' }),
			expect.objectContaining({ text: '지우기', style: 'destructive' }),
		]);
		alertButtons()[0].onPress?.();
		expect(seen).toHaveLength(0);
		gone = true;
		await act(async () => alertButtons()[1].onPress?.());
		await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith('목적지를 지웠습니다. 남은 전달은 취소됩니다.'));
		expect(seen.map((s) => `${s.method} ${s.path}`)).toEqual(['DELETE /projects/1/destinations/7']);
		await waitFor(() => expect(result.getPathname()).toBe('/destinations'));
		expect(await screen.findByText('목적지가 없습니다. 웹훅을 받을 고객 서버 주소를 등록하세요.')).toBeOnTheScreen();
	});

	it('삭제 실패는 오류 Alert, 화면 유지', async () => {
		jest.spyOn(Alert, 'alert');
		writes(() => HttpResponse.json({ code: 'x', message: '지울 수 없습니다.' }, { status: 409 }));
		const result = await openDetail();
		await fireEvent.press(button('목적지 삭제'));
		await act(async () => alertButtons()[1].onPress?.());
		await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith('지울 수 없습니다.'));
		expect(result.getPathname()).toBe('/destinations/7');
	});
});

describe('새 목적지', () => {
	it('폼 조건을 채우면 만들고, Alert 후 목록으로', async () => {
		jest.spyOn(Alert, 'alert');
		const seen = writes();
		let made = false;
		record('/projects/:id/destinations', () => list(made ? [destination(7, { name: '주문 서버' })] : []));
		const result = await renderApp('/destinations');
		await fireEvent.press(await screen.findByRole('button', { name: '새 목적지' }));
		await waitFor(() => expect(result.getPathname()).toBe('/destinations/new'));
		expect(headerTitles()).toContain('새 목적지');
		expect(input('타임아웃(초)')).toHaveDisplayValue('10');
		expect(input('동시 요청 수')).toHaveDisplayValue('5');
		expect(button('만들기')).toBeDisabled();
		await fireEvent.changeText(input('이름'), '주문 서버');
		await fireEvent.changeText(input('주소'), 'ftp://x');
		expect(button('만들기')).toBeDisabled();
		await fireEvent.changeText(input('주소'), ' https://order.example.com/hook ');
		expect(button('만들기')).toBeEnabled();
		for (const [label, bad, good] of [['타임아웃(초)', ['0', '31', '1.5', ''], '30'], ['동시 요청 수', ['0', '101', 'abc'], '1']] as const) {
			for (const value of bad) {
				await fireEvent.changeText(input(label), value);
				expect(button('만들기')).toBeDisabled();
			}
			await fireEvent.changeText(input(label), good);
			expect(button('만들기')).toBeEnabled();
		}
		await fireEvent.press(button('헤더 추가'));
		await fireEvent.changeText(input('헤더 이름 1'), 'Authorization');
		expect(button('만들기')).toBeDisabled();
		await fireEvent.changeText(input('헤더 값 1'), 'Bearer t');
		await fireEvent.press(button('헤더 추가'));
		made = true;
		await fireEvent.press(button('만들기'));
		await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith('목적지를 만들었습니다. 연결 화면에서 소스와 이어 주세요.'));
		expect(seen).toEqual([{ method: 'POST', path: '/projects/1/destinations', body: { name: '주문 서버', url: 'https://order.example.com/hook', headers: { Authorization: 'Bearer t' }, timeout_ms: 30000, concurrency: 1 } }]);
		await waitFor(() => expect(result.getPathname()).toBe('/destinations'));
		expect(await screen.findByText('주문 서버')).toBeOnTheScreen();
	});

	it('헤더 없이 기본값으로 만들면 headers null, 10000·5', async () => {
		jest.spyOn(Alert, 'alert');
		const seen = writes();
		await renderApp('/destinations/new');
		await fireEvent.changeText(await screen.findByLabelText('이름'), 'a');
		await fireEvent.changeText(input('주소'), 'http://a.example.com');
		await fireEvent.press(button('만들기'));
		await waitFor(() => expect(seen).toHaveLength(1));
		expect(seen[0]?.body).toEqual({ name: 'a', url: 'http://a.example.com', headers: null, timeout_ms: 10000, concurrency: 5 });
	});

	it('칸의 안내·placeholder·길이·키보드는 웹과 같다', async () => {
		await renderApp('/destinations/new');
		expect(await screen.findByLabelText('이름')).toHaveProp('placeholder', '예: 주문 서버');
		expect(input('이름')).toHaveProp('maxLength', 100);
		expect(input('주소')).toHaveProp('placeholder', 'https://api.example.com/webhooks');
		expect(input('주소')).toHaveProp('maxLength', 2048);
		for (const text of [
			'받은 요청의 방식·경로·쿼리·헤더·본문을 그대로 이 주소로 보냅니다. 내부망 주소는 막힙니다.',
			'고객 서버 인증 토큰 등. 암호화해 저장하고, 조회하면 값이 가려집니다.',
			'타임아웃을 넘기면 실패로 보고 재시도합니다. 동시 요청 수를 넘는 전달은 자리가 날 때까지 1~5초 미룹니다. 이와 별개로 목적지 한 곳으로는 초당 5건까지만 보냅니다.',
		])
			expect(screen.getByText(text)).toBeOnTheScreen();
		for (const label of ['타임아웃(초)', '동시 요청 수']) expect(input(label)).toHaveProp('keyboardType', 'number-pad');
		await fireEvent.press(button('헤더 추가'));
		expect(input('헤더 이름 1')).toHaveProp('placeholder', 'Authorization');
		expect(input('헤더 값 1')).toHaveProp('placeholder', 'Bearer …');
	});

	it('헤더는 20개까지', async () => {
		await renderApp('/destinations/new');
		await screen.findByLabelText('이름');
		for (let i = 0; i < 20; i++) await fireEvent.press(button('헤더 추가'));
		expect(screen.getByLabelText('헤더 이름 20')).toBeOnTheScreen();
		expect(screen.queryByRole('button', { name: '헤더 추가' })).toBeNull();
	});

	it('만들기 실패는 오류 Alert, 화면 유지', async () => {
		jest.spyOn(Alert, 'alert');
		writes(() => HttpResponse.json({ code: 'x', message: '만들 수 없습니다.' }, { status: 400 }));
		const result = await renderApp('/destinations/new');
		await fireEvent.changeText(await screen.findByLabelText('이름'), 'a');
		await fireEvent.changeText(input('주소'), 'https://a');
		await fireEvent.press(button('만들기'));
		await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith('만들 수 없습니다.'));
		expect(result.getPathname()).toBe('/destinations/new');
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
