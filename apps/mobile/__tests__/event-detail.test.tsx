import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { http, HttpResponse } from 'msw';
import { Alert, type AlertButton } from 'react-native';
import { getToken } from '@/shared/api/token';
import { signOut } from '@/features/auth/session';
import { event, page, record, restoreClock, setupEvents } from '../test/events';
import { renderApp } from '../test/render-app';
import { server, url } from '../test/server';

type Detail = Record<string, unknown>;

beforeEach(setupEvents);
afterEach(async () => {
	await signOut();
	restoreClock();
	jest.mocked(Alert.alert).mockRestore?.();
});

const delivery = (id: string, over: Detail = {}) => ({ id, event_id: '101', destination_id: 8, connection_id: 1, status: 'pending', attempt: 0, next_attempt_at: null, last_status_code: null, last_error: null, created_at: '', updated_at: '', ...over });

// 목록에 카드 하나, 그 상세와 본문
function serve(detail: Detail = {}, body: string | (() => Response) = '{}', base: Detail = { query: 'a=1', size: 1234 }) {
	const e = event('101', base);
	record('/projects/:id/events', () => page([e]));
	server.use(
		http.get(url('/projects/:id/events/101'), () => HttpResponse.json({ ...e, deliveries: [], ...detail })),
		http.get(url('/projects/:id/events/101/body'), typeof body === 'string' ? () => new HttpResponse(body, { headers: { 'content-type': 'application/json' } }) : body),
	);
}

async function openDetail() {
	await renderApp();
	await fireEvent.press(await screen.findByText(/#101$/));
}

describe('이벤트 상세 화면', () => {
	it('카드를 누르면 탭 위로 열리고, 뒤로가기로 목록에 돌아온다', async () => {
		serve();
		const result = await renderApp();
		await fireEvent.press(await screen.findByText(/#101$/));
		await waitFor(() => expect(result.getPathname()).toBe('/events/101'));
		expect(await screen.findByText('멱등 키')).toBeOnTheScreen();
		expect(screen.queryByTestId('tab-icon-pulse-outline')).toBeNull();

		await act(() => router.back());
		await waitFor(() => expect(result.getPathname()).toBe('/'));
		expect(await screen.findByText(/#101$/)).toBeOnTheScreen();
	});

	it('헤더 제목은 이벤트 #id, 기본 정보가 보인다', async () => {
		serve();
		await openDetail();
		expect(await screen.findByText('2026-03-10 11:55:00 (5분 전)')).toBeOnTheScreen();
		expect(headerTitles()).toContain('이벤트 #101');
		for (const text of ['stripe', '1.2.3.4', 'POST /hooks?a=1', '1,234 B', '확인됨', 'idem-101']) expect(screen.getByText(text)).toBeOnTheScreen();
	});

	it('비어 있는 값은 -·검증 안 함·/·삭제된 소스', async () => {
		serve({ source_ip: null }, '{}', { verified: false, path: '', query: '', source_id: null });
		await openDetail();
		expect(await screen.findByText('검증 안 함')).toBeOnTheScreen();
		for (const text of ['-', 'POST /', '삭제된 소스']) expect(screen.getByText(text)).toBeOnTheScreen();
	});

	it('읽기가 실패하면 errorMessage, 토큰은 그대로, 리플레이는 비활성', async () => {
		serve();
		server.use(http.get(url('/projects/:id/events/101'), () => HttpResponse.json({ code: 'event_not_found', message: '이벤트가 없습니다.' }, { status: 404 })));
		await openDetail();
		expect(await screen.findByText('이벤트가 없습니다.')).toBeOnTheScreen();
		expect(screen.getByRole('button', { name: '리플레이' })).toBeDisabled();
		expect(await getToken()).toBe('jwt');
	});

	it('읽는 중에는 불러오는 중', async () => {
		serve();
		let release = () => {};
		const gate = new Promise<void>((resolve) => (release = resolve));
		server.use(
			http.get(url('/projects/:id/events/101'), async () => {
				await gate;
				return HttpResponse.json({ ...event('101'), deliveries: [] });
			}),
		);
		await openDetail();
		expect(await screen.findByText('불러오는 중')).toBeOnTheScreen();
		release();
		expect(await screen.findByText('멱등 키')).toBeOnTheScreen();
	});

	it('401이면 로그인 화면', async () => {
		serve();
		server.use(http.get(url('/projects/:id/events/101'), () => HttpResponse.json({ code: 'unauthenticated', message: 'x' }, { status: 401 })));
		await openDetail();
		expect(await screen.findByText('개발용 로그인')).toBeOnTheScreen();
		expect(await getToken()).toBeNull();
		expect(screen.queryByText('멱등 키')).toBeNull();
		expect(screen.queryByTestId('tab-icon-pulse-outline')).toBeNull();
	});

	it('지금 프로젝트 ID로 요청한다', async () => {
		const asked: string[] = [];
		record('/projects/:id/events', ({ projectId }) => page([event(projectId === '2' ? '301' : '140')]));
		server.use(
			http.get(url('/projects/:id/events/:eid'), ({ params }) => {
				asked.push(`${String(params.id)}/${String(params.eid)}`);
				return HttpResponse.json({ ...event(String(params.eid)), deliveries: [] });
			}),
			http.get(url('/projects/:id/events/:eid/body'), ({ params }) => {
				asked.push(`${String(params.id)}/${String(params.eid)}/body`);
				return new HttpResponse('');
			}),
		);
		await renderApp();
		await fireEvent.press(await screen.findByLabelText('프로젝트 선택'));
		await fireEvent.press(screen.getByRole('button', { name: 'beta' }));
		await fireEvent.press(await screen.findByText(/#301$/));
		expect(await screen.findByText('멱등 키')).toBeOnTheScreen();
		await waitFor(() => expect(asked.sort()).toEqual(['2/301', '2/301/body']));
	});
});

describe('상세의 전달·헤더·본문', () => {
	it('분할 버튼 전달 N | 헤더 | 본문, 기본은 전달', async () => {
		serve({ deliveries: [delivery('1'), delivery('2')], headers: { a: '1' } }, 'x');
		await openDetail();
		const deliveries = await screen.findByRole('button', { name: '전달 2' });
		expect(deliveries).toBeSelected();
		expect(screen.getByTestId('delivery-1')).toBeOnTheScreen();

		await fireEvent.press(screen.getByRole('button', { name: '헤더' }));
		expect(screen.getByRole('button', { name: '헤더' })).toBeSelected();
		expect(screen.getByText('a: 1')).toBeOnTheScreen();
		expect(screen.queryByTestId('delivery-1')).toBeNull();

		await fireEvent.press(screen.getByRole('button', { name: '본문' }));
		expect(screen.getByRole('button', { name: '본문' })).toBeSelected();
		expect(await screen.findByText('x')).toBeOnTheScreen();

		await fireEvent.press(screen.getByRole('button', { name: '전달 2' }));
		expect(screen.getByTestId('delivery-2')).toBeOnTheScreen();
	});

	it('전달 카드: 목적지·상태 한글·시도·마지막 응답·다음 시도', async () => {
		serve({
			deliveries: [
				delivery('1', { destination_id: 7, status: 'succeeded', attempt: 1, last_status_code: 200 }),
				delivery('2', { destination_id: null, status: 'failed', attempt: 3, last_error: 'timeout', next_attempt_at: '2026-03-10T03:10:00.000Z' }),
				delivery('3', { status: 'pending' }),
				delivery('4', { status: 'dead' }),
				delivery('5', { status: 'canceled' }),
				delivery('6', { status: 'held' }),
			],
		});
		await openDetail();
		expect(await screen.findByTestId('delivery-1')).toHaveTextContent('#7 · 성공시도 1 · 마지막 응답 200 · 다음 시도 -');
		expect(screen.getByTestId('delivery-2')).toHaveTextContent('삭제된 목적지 · 재시도 대기시도 3 · 마지막 응답 timeout · 다음 시도 10분 후');
		expect(screen.getByTestId('delivery-3')).toHaveTextContent('#8 · 대기시도 0 · 마지막 응답 - · 다음 시도 -');
		expect(screen.getByTestId('delivery-4')).toHaveTextContent(/· 실패/);
		expect(screen.getByTestId('delivery-5')).toHaveTextContent(/· 취소/);
		expect(screen.getByTestId('delivery-6')).toHaveTextContent(/· 보류/);
	});

	it('전달이 없으면 전달이 없습니다', async () => {
		serve();
		await openDetail();
		expect(await screen.findByRole('button', { name: '전달 0' })).toBeOnTheScreen();
		expect(screen.getByText('전달이 없습니다')).toBeOnTheScreen();
	});

	it('헤더는 키: 값 줄, 배열은 , 로 잇는다', async () => {
		serve({ headers: { 'content-type': 'application/json', 'x-tag': ['a', 'b'] } });
		await openDetail();
		await fireEvent.press(await screen.findByRole('button', { name: '헤더' }));
		expect(screen.getByText('content-type: application/json')).toBeOnTheScreen();
		expect(screen.getByText('x-tag: a, b')).toBeOnTheScreen();
	});

	it('본문은 받은 글자 그대로', async () => {
		serve({}, '{"a":1}');
		await openDetail();
		await fireEvent.press(await screen.findByRole('button', { name: '본문' }));
		expect(await screen.findByText('{"a":1}')).toBeOnTheScreen();
	});

	it('본문이 비면 (비어 있음)', async () => {
		serve({}, '');
		await openDetail();
		await fireEvent.press(await screen.findByRole('button', { name: '본문' }));
		expect(await screen.findByText('(비어 있음)')).toBeOnTheScreen();
	});

	it('본문만 실패하면 본문 자리에 errorMessage', async () => {
		serve({}, () => HttpResponse.json({ code: 'x', message: '본문을 읽지 못했습니다.' }, { status: 500 }));
		await openDetail();
		await fireEvent.press(await screen.findByRole('button', { name: '본문' }));
		expect(await screen.findByText('본문을 읽지 못했습니다.')).toBeOnTheScreen();
		expect(screen.getByText('멱등 키')).toBeOnTheScreen();
	});
});

describe('리플레이', () => {
	// 확인 창의 버튼을 누른다
	const press = (label: string) => {
		const buttons = jest.mocked(Alert.alert).mock.calls[0]![2] as AlertButton[];
		buttons.find((b) => b.text === label)!.onPress?.();
	};
	const replays = () => {
		const calls: number[] = [];
		return {
			calls,
			use: (respond: () => Response | Promise<Response>) =>
				server.use(
					http.post(url('/projects/:id/events/101/replay'), () => {
						calls.push(1);
						return respond();
					}),
				),
		};
	};

	it('확인 창을 띄우고, 취소면 요청이 없다', async () => {
		serve();
		const replay = replays();
		replay.use(() => HttpResponse.json({ id: '555' }));
		jest.spyOn(Alert, 'alert');
		await openDetail();
		await screen.findByText('멱등 키');
		await fireEvent.press(screen.getByRole('button', { name: '리플레이' }));
		expect(Alert.alert).toHaveBeenCalledWith('이 웹훅을 새 이벤트로 다시 보낼까요?', '지금 연결된 목적지 전부로 갑니다. 사용량에 들어갑니다.', [expect.objectContaining({ text: '취소' }), expect.objectContaining({ text: '다시 보내기' })]);
		press('취소');
		await new Promise((resolve) => setTimeout(resolve, 50));
		expect(replay.calls).toHaveLength(0);
	});

	it('다시 보내기가 성공하면 새 이벤트 번호를 알리고 받은 요청 목록을 다시 읽는다', async () => {
		const e = event('101');
		const list = record('/projects/:id/events', () => page([e]));
		server.use(http.get(url('/projects/:id/events/101'), () => HttpResponse.json({ ...e, deliveries: [] })), http.get(url('/projects/:id/events/101/body'), () => new HttpResponse('')));
		const replay = replays();
		replay.use(() => HttpResponse.json({ ...event('555') }));
		jest.spyOn(Alert, 'alert');
		await openDetail();
		await screen.findByText('멱등 키');
		expect(list).toHaveLength(1);
		await fireEvent.press(screen.getByRole('button', { name: '리플레이' }));
		press('다시 보내기');
		await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith('새 이벤트 #555로 다시 보냈습니다.'));
		expect(replay.calls).toHaveLength(1);
		await waitFor(() => expect(list.length).toBeGreaterThanOrEqual(2));
	});

	it('실패하면 errorMessage를 알린다', async () => {
		serve();
		const replay = replays();
		replay.use(() => HttpResponse.json({ code: 'usage_exceeded', message: '사용량을 넘었습니다.' }, { status: 429 }));
		jest.spyOn(Alert, 'alert');
		await openDetail();
		await screen.findByText('멱등 키');
		await fireEvent.press(screen.getByRole('button', { name: '리플레이' }));
		press('다시 보내기');
		await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith('사용량을 넘었습니다.'));
		expect(jest.mocked(Alert.alert).mock.calls.some(([title]) => String(title).startsWith('새 이벤트 #'))).toBe(false);
	});

	it('보내는 중에는 리플레이가 비활성이고 다시 눌러도 요청이 늘지 않는다', async () => {
		serve();
		let release = () => {};
		const gate = new Promise<void>((resolve) => (release = resolve));
		const replay = replays();
		replay.use(async () => {
			await gate;
			return HttpResponse.json({ ...event('555') });
		});
		jest.spyOn(Alert, 'alert');
		await openDetail();
		await screen.findByText('멱등 키');
		await fireEvent.press(screen.getByRole('button', { name: '리플레이' }));
		press('다시 보내기');
		await waitFor(() => expect(screen.getByRole('button', { name: '리플레이' })).toBeDisabled());
		await fireEvent.press(screen.getByRole('button', { name: '리플레이' }));
		expect(Alert.alert).toHaveBeenCalledTimes(1);
		expect(replay.calls).toHaveLength(1);

		release();
		await waitFor(() => expect(screen.getByRole('button', { name: '리플레이' })).toBeEnabled());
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
