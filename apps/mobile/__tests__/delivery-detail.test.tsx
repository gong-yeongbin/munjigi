import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { http, HttpResponse } from 'msw';
import { Alert, type AlertButton } from 'react-native';
import { getToken } from '@/shared/api/token';
import { signOut } from '@/features/auth/session';
import { delivery, setupDeliveries } from '../test/deliveries';
import { event, page, record, restoreClock } from '../test/events';
import { renderApp } from '../test/render-app';
import { server, url } from '../test/server';

type Detail = Record<string, unknown>;

beforeEach(setupDeliveries);
afterEach(async () => {
	await signOut();
	restoreClock();
	jest.mocked(Alert.alert).mockRestore?.();
});

// 목록에 카드 하나(#9001)와 그 상세. 목록·상세 요청을 센다
function serve(detail: Detail = {}, respond?: () => Response | Promise<Response>) {
	const list = record('/projects/:id/deliveries', () => page([delivery('9001')]));
	const gets: string[] = [];
	server.use(
		http.get(url('/projects/:id/deliveries/9001'), () => {
			gets.push('9001');
			return respond ? respond() : HttpResponse.json({ ...delivery('9001'), attempts: [], ...detail });
		}),
	);
	return { list, gets };
}

async function openDetail() {
	const result = await renderApp('/deliveries');
	await fireEvent.press(await screen.findByText(/#9001$/));
	return result;
}

const attempt = (id: string, over: Detail = {}) => ({ id, delivery_id: '9001', attempt_no: Number(id), trigger: 'initial', status_code: 503, error: null, duration_ms: 1234, response_body: null, attempted_at: '2026-03-10T02:55:00.000Z', ...over });
const button = (name: string) => screen.getByRole('button', { name });

describe('전달 상세 화면', () => {
	it('카드를 누르면 탭 위로 열리고 제목은 전달 #id, 뒤로가기로 목록에 돌아온다', async () => {
		const { gets } = serve();
		const result = await openDetail();
		await waitFor(() => expect(result.getPathname()).toBe('/deliveries/9001'));
		expect(await screen.findByText('시도 기록 0')).toBeOnTheScreen();
		expect(gets).toHaveLength(1);
		expect(headerTitles()).toContain('전달 #9001');
		expect(screen.queryByTestId('tab-icon-paper-plane-outline')).toBeNull();

		await act(() => router.back());
		await waitFor(() => expect(result.getPathname()).toBe('/deliveries'));
		expect(await screen.findByText(/#9001$/)).toBeOnTheScreen();
	});

	it('정보 7항목', async () => {
		serve();
		await openDetail();
		expect(await screen.findByText('2026-03-10 11:55:00')).toBeOnTheScreen();
		for (const text of ['hook-a', '#101', '재시도 대기', '3회', '2026-03-10 12:10:00', '503']) expect(screen.getByText(text)).toBeOnTheScreen();
	});

	it('비어 있는 값은 삭제된 목적지·0회·-', async () => {
		serve({ destination_id: null, next_attempt_at: null, last_status_code: null, last_error: null, attempt: 0 });
		await openDetail();
		expect(await screen.findByText('삭제된 목적지')).toBeOnTheScreen();
		expect(screen.getByText('0회')).toBeOnTheScreen();
		expect(screen.getAllByText('-')).toHaveLength(2);
	});

	it('이벤트 #N을 누르면 이벤트 상세', async () => {
		serve();
		const e = event('101');
		const eventGets: string[] = [];
		server.use(
			http.get(url('/projects/:id/events/101'), () => {
				eventGets.push('101');
				return HttpResponse.json({ ...e, deliveries: [] });
			}),
			http.get(url('/projects/:id/events/101/body'), () => new HttpResponse('{}')),
		);
		const result = await openDetail();
		await fireEvent.press(await screen.findByRole('link', { name: '#101' }));
		await waitFor(() => expect(result.getPathname()).toBe('/events/101'));
		expect(await screen.findByText('멱등 키')).toBeOnTheScreen();
		expect(eventGets).toHaveLength(1);
		expect(headerTitles()).toContain('이벤트 #101');
	});

	it('읽는 동안 불러오는 중', async () => {
		let release = () => {};
		const gate = new Promise<void>((resolve) => (release = resolve));
		serve({}, async () => {
			await gate;
			return HttpResponse.json({ ...delivery('9001'), attempts: [] });
		});
		await openDetail();
		expect(await screen.findByText('불러오는 중')).toBeOnTheScreen();
		release();
		expect(await screen.findByText('시도 기록 0')).toBeOnTheScreen();
	});

	it('읽지 못하면 오류 문구, 토큰은 그대로', async () => {
		serve({}, () => HttpResponse.json({ code: 'delivery_not_found', message: '전달이 없습니다.' }, { status: 404 }));
		await openDetail();
		expect(await screen.findByText('전달이 없습니다.')).toBeOnTheScreen();
		expect(await getToken()).toBe('jwt');
	});

	it('401이면 로그인 화면', async () => {
		serve({}, () => new HttpResponse(null, { status: 401 }));
		await openDetail();
		expect(await screen.findByText('개발용 로그인')).toBeOnTheScreen();
		expect(await getToken()).toBeNull();
		expect(screen.queryByText(/시도 기록/)).toBeNull();
	});
});

describe('시도 기록', () => {
	const two = [attempt('1', { response_body: 'busy' }), attempt('2', { trigger: 'manual', status_code: null, error: 'timeout', duration_ms: 30000, attempted_at: '2026-03-10T02:58:00.000Z' })];

	it('시도마다 카드, 정해진 형식', async () => {
		serve({ attempts: two });
		await openDetail();
		expect(await screen.findByText('시도 기록 2')).toBeOnTheScreen();
		expect(screen.getByTestId('attempt-1')).toHaveTextContent('#1 · 2026-03-10 11:55:00 · 첫 전달응답 503 · 소요 1,234 ms본문', { exact: true });
		expect(screen.getByTestId('attempt-2')).toHaveTextContent('#2 · 2026-03-10 11:58:00 · 수동 재시도응답 timeout · 소요 30,000 ms', { exact: true });
		expect(screen.getAllByRole('button', { name: '본문' })).toHaveLength(1);
	});

	it('본문은 눌러 펼치고 다시 눌러 접는다, 한 번에 하나', async () => {
		serve({ attempts: [two[0], { ...two[1], response_body: 'later' }] });
		await openDetail();
		const bodies = await screen.findAllByRole('button', { name: '본문' });
		const first = bodies[0]!;
		const second = bodies[1]!;
		await fireEvent.press(first);
		expect(screen.getByText('busy')).toBeOnTheScreen();
		await fireEvent.press(first);
		expect(screen.queryByText('busy')).toBeNull();
		await fireEvent.press(first);
		await fireEvent.press(second);
		expect(screen.getByText('later')).toBeOnTheScreen();
		expect(screen.queryByText('busy')).toBeNull();
	});

	it('시도가 없으면 문구', async () => {
		serve();
		await openDetail();
		expect(await screen.findByText('아직 보내지 않았습니다')).toBeOnTheScreen();
	});
});

describe('다시 보내기·취소', () => {
	it.each([
		['pending', true, false],
		['failed', true, true],
		['held', true, true],
		['succeeded', false, true],
		['dead', false, true],
		['canceled', false, true],
	])('%s: 취소 %s, 다시 보내기 %s', async (status, cancelOn, retryOn) => {
		serve({ status });
		await openDetail();
		await screen.findByText('시도 기록 0');
		expect(button('취소').props.accessibilityState.disabled).toBe(!cancelOn);
		expect(button('다시 보내기').props.accessibilityState.disabled).toBe(!retryOn);
	});

	it('읽기 전에는 둘 다 꺼짐', async () => {
		serve({}, () => new Promise(() => {}));
		await openDetail();
		expect(await screen.findByText('불러오는 중')).toBeOnTheScreen();
		expect(button('취소')).toBeDisabled();
		expect(button('다시 보내기')).toBeDisabled();
	});

	it('다시 보내기는 확인 없이 보내고, 보내는 중엔 꺼지고, 끝나면 상세·목록을 다시 읽는다', async () => {
		jest.spyOn(Alert, 'alert');
		const { list, gets } = serve();
		let release = () => {};
		const gate = new Promise<void>((resolve) => (release = resolve));
		const posts: string[] = [];
		server.use(
			http.post(url('/projects/:id/deliveries/9001/retry'), async () => {
				posts.push('retry');
				await gate;
				return HttpResponse.json(delivery('9001', { status: 'pending' }));
			}),
		);
		await openDetail();
		await screen.findByText('시도 기록 0');
		const listBefore = list.length;
		await fireEvent.press(button('다시 보내기'));
		await waitFor(() => expect(button('다시 보내기')).toBeDisabled());
		await fireEvent.press(button('다시 보내기'));
		expect(posts).toHaveLength(1);
		expect(Alert.alert).not.toHaveBeenCalled();

		release();
		await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith('다시 보냅니다. 시도 기록에 이어집니다.'));
		await waitFor(() => expect(gets.length).toBeGreaterThanOrEqual(2));
		await waitFor(() => expect(list.length).toBeGreaterThan(listBefore));
	});

	it('취소는 확인을 거친다: 그대로 두기면 요청 없음, 취소하기면 보내고 다시 읽는다', async () => {
		jest.spyOn(Alert, 'alert');
		const { list, gets } = serve();
		const posts: string[] = [];
		server.use(
			http.post(url('/projects/:id/deliveries/9001/cancel'), () => {
				posts.push('cancel');
				return HttpResponse.json(delivery('9001', { status: 'canceled' }));
			}),
		);
		await openDetail();
		await screen.findByText('시도 기록 0');
		const listBefore = list.length;
		await fireEvent.press(button('취소'));
		expect(Alert.alert).toHaveBeenCalledWith('예정된 재시도를 취소할까요?', '이 전달은 더 보내지 않습니다. 나중에 다시 보내기로 되살릴 수 있습니다.', [
			expect.objectContaining({ text: '그대로 두기', style: 'cancel' }),
			expect.objectContaining({ text: '취소하기', style: 'destructive' }),
		]);
		const buttons = jest.mocked(Alert.alert).mock.calls[0]![2] as [AlertButton, AlertButton];
		buttons[0].onPress?.();
		expect(posts).toHaveLength(0);

		await act(async () => buttons[1].onPress?.());
		await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith('취소했습니다. 더 보내지 않습니다.'));
		expect(posts).toHaveLength(1);
		await waitFor(() => expect(gets.length).toBeGreaterThanOrEqual(2));
		await waitFor(() => expect(list.length).toBeGreaterThan(listBefore));
	});

	it('실패하면 오류 문구 Alert', async () => {
		jest.spyOn(Alert, 'alert');
		serve();
		server.use(
			http.post(url('/projects/:id/deliveries/9001/retry'), () => HttpResponse.json({ code: 'x', message: '보낼 수 없는 상태입니다.' }, { status: 409 })),
			http.post(url('/projects/:id/deliveries/9001/cancel'), () => new HttpResponse(null, { status: 500 })),
		);
		await openDetail();
		await screen.findByText('시도 기록 0');
		await fireEvent.press(button('다시 보내기'));
		await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith('보낼 수 없는 상태입니다.'));

		await fireEvent.press(button('취소'));
		const buttons = jest.mocked(Alert.alert).mock.calls.at(-1)![2] as [AlertButton, AlertButton];
		await act(async () => buttons[1].onPress?.());
		await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith('요청에 실패했습니다.'));
		expect(Alert.alert).not.toHaveBeenCalledWith('다시 보냅니다. 시도 기록에 이어집니다.');
		expect(Alert.alert).not.toHaveBeenCalledWith('취소했습니다. 더 보내지 않습니다.');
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
