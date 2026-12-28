import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { http, HttpResponse } from 'msw';
import { Alert } from 'react-native';
import { getToken } from '@/shared/api/token';
import { signOut } from '@/features/auth/session';
import { delivery, setupDeliveries } from '../test/deliveries';
import { event, page, params, pullToRefresh, reachEnd, record, restoreClock } from '../test/events';
import { renderApp } from '../test/render-app';
import { server, url } from '../test/server';

beforeEach(setupDeliveries);
afterEach(async () => {
	await signOut();
	restoreClock();
	jest.mocked(Alert.alert).mockRestore?.();
});

const openSheet = async () => fireEvent.press(await screen.findByRole('button', { name: '필터' }));

describe('전달 탭 목록', () => {
	it('첫 요청은 limit=20뿐이고 카드 두 줄이 정해진 형식', async () => {
		const calls = record('/projects/:id/deliveries', () =>
			page([
				delivery('9001'),
				delivery('9002', { destination_id: null, status: 'dead', attempt: 5, last_status_code: null, last_error: 'timeout' }),
				delivery('9003', { destination_id: 9, status: 'pending', attempt: 0, last_status_code: null }),
			]),
		);
		await renderApp('/deliveries');
		expect(await screen.findByTestId('delivery-line1-9001')).toHaveTextContent('hook-a · 재시도 대기', { exact: true });
		expect(calls[0]?.projectId).toBe('1');
		expect(params(calls[0])).toEqual({ limit: '20' });
		expect(screen.getByTestId('delivery-line2-9001')).toHaveTextContent('이벤트 #101 · 5분 전 · 시도 3 · 응답 503 · #9001', { exact: true });
		expect(screen.getByTestId('delivery-line1-9002')).toHaveTextContent('삭제된 목적지 · 실패', { exact: true });
		expect(screen.getByTestId('delivery-line2-9002')).toHaveTextContent('이벤트 #101 · 5분 전 · 시도 5 · 응답 timeout · #9002', { exact: true });
		expect(screen.getByTestId('delivery-line1-9003')).toHaveTextContent('#9 · 대기', { exact: true });
		expect(screen.getByTestId('delivery-line2-9003')).toHaveTextContent('이벤트 #101 · 5분 전 · 시도 0 · 응답 - · #9003', { exact: true });
		expect(screen.getAllByText('전달').length).toBeGreaterThanOrEqual(2);
	});

	it('보존 기간이 지난 것은 구분선 아래에 상태·응답을 그대로 두고, 눌러도 상세로 가지 않는다', async () => {
		record('/projects/:id/deliveries', () => page([delivery('9001', { status: 'dead', expired: true })]));
		const result = await renderApp('/deliveries');
		expect(await screen.findByTestId('delivery-line1-9001')).toHaveTextContent('hook-a · 실패', { exact: true });
		expect(screen.getByTestId('delivery-line2-9001')).toHaveTextContent(/^이벤트 #101 · 5분 전 · 시도 3 · 응답 .+ · #9001$/);
		expect(screen.getByText('보관 기간이 지난 전달 · 상세를 열 수 없습니다')).toBeOnTheScreen();
		await fireEvent.press(screen.getByTestId('delivery-line1-9001'));
		expect(result.getPathname()).toBe('/deliveries');
	});

	it('끝에 닿으면 cursor로 다음 쪽, 더 없으면 멈추고, 당기면 첫 쪽만 다시', async () => {
		let refreshed = false;
		const calls = record('/projects/:id/deliveries', ({ query }) => {
			if (query.get('cursor') === '9121') return page([delivery('9117'), delivery('9116')], null, null);
			if (refreshed) return page([delivery('9150')], null, 1);
			return page([delivery('9140'), delivery('9139'), delivery('9138')], '9121', 1234);
		});
		await renderApp('/deliveries');
		expect(await screen.findByText('총 1,234건')).toBeOnTheScreen();
		await reachEnd('delivery-list');
		expect(await screen.findByText(/#9116$/)).toBeOnTheScreen();
		expect(params(calls[1])).toEqual({ limit: '20', cursor: '9121' });
		expect(screen.getByText(/#9140$/)).toBeOnTheScreen();
		expect(screen.getByText('총 1,234건')).toBeOnTheScreen();
		await reachEnd('delivery-list');
		expect(calls).toHaveLength(2);

		refreshed = true;
		await pullToRefresh('delivery-list');
		expect(await screen.findByText(/#9150$/)).toBeOnTheScreen();
		expect(calls.slice(2).map((c) => c.query.get('cursor'))).toEqual([null]);
		expect(screen.getByText('총 1건')).toBeOnTheScreen();
		expect(screen.queryByText(/#9116$/)).toBeNull();
	});

	it('빈 목록 문구', async () => {
		await renderApp('/deliveries');
		expect(await screen.findByText('전달이 없습니다. 소스가 웹훅을 받으면 연결된 목적지마다 전달이 생깁니다.')).toBeOnTheScreen();
	});

	it('프로젝트가 없으면 요청하지 않고 일괄 재시도도 꺼진다', async () => {
		server.use(http.get(url('/projects'), () => HttpResponse.json({ data: [], next_cursor: null })));
		const calls = record('/projects/:id/deliveries', () => page([]));
		await renderApp('/deliveries');
		expect(await screen.findByText('프로젝트를 먼저 만드세요.')).toBeOnTheScreen();
		expect(screen.getByRole('button', { name: '일괄 재시도' })).toBeDisabled();
		expect(calls).toHaveLength(0);
	});

	it('목록을 읽지 못하면 오류 문구, 토큰은 그대로', async () => {
		server.use(http.get(url('/projects/:id/deliveries'), () => HttpResponse.json({ code: 'x', message: '전달을 읽지 못했습니다.' }, { status: 500 })));
		await renderApp('/deliveries');
		expect(await screen.findByText('전달을 읽지 못했습니다.')).toBeOnTheScreen();
		expect(await getToken()).toBe('jwt');
	});
});

describe('전달 필터', () => {
	it('상태·목적지 두 섹션, 기본은 모든 …, 닫기·바깥으로 닫힌다', async () => {
		await renderApp('/deliveries');
		await openSheet();
		for (const name of ['모든 상태', '대기', '성공', '재시도 대기', '실패', '취소', '보류', '모든 목적지']) expect(screen.getByRole('button', { name })).toBeOnTheScreen();
		expect(await screen.findByRole('button', { name: 'hook-a' })).toBeOnTheScreen();
		expect(screen.getByRole('button', { name: '모든 상태' })).toBeSelected();
		expect(screen.getByRole('button', { name: '모든 목적지' })).toBeSelected();
		expect(screen.queryByRole('button', { name: '모든 소스' })).toBeNull();
		expect(screen.queryByRole('button', { name: '오늘' })).toBeNull();

		await fireEvent.press(screen.getByRole('button', { name: '닫기' }));
		await waitFor(() => expect(screen.queryByRole('button', { name: '모든 상태' })).toBeNull());
		await openSheet();
		await fireEvent.press(screen.getAllByLabelText('닫기').at(-1)!);
		await waitFor(() => expect(screen.queryByRole('button', { name: '모든 상태' })).toBeNull());
	});

	it('고르면 바로 그 조건, 모든 …이면 키가 없다', async () => {
		const calls = record('/projects/:id/deliveries', () => page([]));
		await renderApp('/deliveries');
		await waitFor(() => expect(calls).toHaveLength(1));
		await openSheet();
		await fireEvent.press(screen.getByRole('button', { name: '실패' }));
		await waitFor(() => expect(calls).toHaveLength(2));
		expect(params(calls[1])).toEqual({ limit: '20', status: 'dead' });
		await fireEvent.press(await screen.findByRole('button', { name: 'hook-a' }));
		await waitFor(() => expect(calls).toHaveLength(3));
		expect(params(calls[2])).toEqual({ limit: '20', status: 'dead', destination_id: '7' });
		await fireEvent.press(screen.getByRole('button', { name: '모든 상태' }));
		await waitFor(() => expect(calls).toHaveLength(4));
		expect(params(calls[3])).toEqual({ limit: '20', destination_id: '7' });
		await fireEvent.press(screen.getByRole('button', { name: '모든 목적지' }));
		await waitFor(() => expect(calls).toHaveLength(5));
		expect(params(calls[4])).toEqual({ limit: '20' });
		expect(screen.getByRole('button', { name: '모든 목적지' })).toBeSelected();
	});

	it('프로젝트를 바꾸면 목적지는 풀리고 상태는 남는다', async () => {
		const calls = record('/projects/:id/deliveries', () => page([]));
		await renderApp('/deliveries');
		await openSheet();
		await fireEvent.press(screen.getByRole('button', { name: '실패' }));
		await fireEvent.press(await screen.findByRole('button', { name: 'hook-a' }));
		await waitFor(() => expect(calls.some((c) => c.query.has('destination_id'))).toBe(true));
		await fireEvent.press(screen.getByRole('button', { name: '닫기' }));
		await fireEvent.press(screen.getByLabelText('프로젝트 선택'));
		await fireEvent.press(screen.getByRole('button', { name: 'beta' }));
		await waitFor(() => expect(calls.some((c) => c.projectId === '2')).toBe(true));
		expect(calls.filter((c) => c.projectId === '2').map(params)).toEqual([{ limit: '20', status: 'dead' }]);
	});
});

describe('이벤트로 거르기', () => {
	it('이벤트 상세 "전달 화면에서 보기" → 그 이벤트의 전달만, 칩으로 푼다', async () => {
		const e = event('101');
		record('/projects/:id/events', () => page([e]));
		server.use(
			http.get(url('/projects/:id/events/101'), () => HttpResponse.json({ ...e, deliveries: [delivery('9001')] })),
			http.get(url('/projects/:id/events/101/body'), () => new HttpResponse('{}')),
		);
		const calls = record('/projects/:id/deliveries', () => page([delivery('9001')]));
		const result = await renderApp();
		await fireEvent.press(await screen.findByText(/#101$/));
		await fireEvent.press(await screen.findByRole('link', { name: '전달 화면에서 보기' }));
		await waitFor(() => expect(result.getPathname()).toBe('/deliveries'));
		expect(await screen.findByRole('button', { name: '이벤트 #101의 전달만 ×' })).toBeOnTheScreen();
		expect(calls.map(params)).toEqual([{ limit: '20', event_id: '101' }]);

		await fireEvent.press(screen.getByRole('button', { name: '이벤트 #101의 전달만 ×' }));
		await waitFor(() => expect(calls).toHaveLength(2));
		expect(params(calls[1])).toEqual({ limit: '20' });
		expect(screen.queryByRole('button', { name: '이벤트 #101의 전달만 ×' })).toBeNull();
	});

	it('프로젝트를 바꾸면 이벤트 칩이 풀리고 새 프로젝트 전체 전달을 본다(이벤트 ID는 프로젝트마다 다르다)', async () => {
		const calls = record('/projects/:id/deliveries', () => page([]));
		const result = await renderApp('/deliveries?event_id=101');
		expect(await screen.findByRole('button', { name: '이벤트 #101의 전달만 ×' })).toBeOnTheScreen();
		await waitFor(() => expect(calls.map(params)).toEqual([{ limit: '20', event_id: '101' }]));
		await fireEvent.press(screen.getByLabelText('프로젝트 선택'));
		await fireEvent.press(screen.getByRole('button', { name: 'beta' }));
		await waitFor(() => expect(calls.some((c) => c.projectId === '2')).toBe(true));
		expect(calls.filter((c) => c.projectId === '2').map(params)).toEqual([{ limit: '20' }]);
		expect(screen.queryByRole('button', { name: '이벤트 #101의 전달만 ×' })).toBeNull();
		await waitFor(() => expect(result.getSearchParams().event_id ?? '').toBe(''));
	});
});

describe('일괄 재시도', () => {
	function serveBulk(respond: () => Response | Promise<Response> = () => HttpResponse.json({ count: 1234 })) {
		const bodies: unknown[] = [];
		server.use(
			http.post(url('/projects/:id/deliveries/retry'), async ({ request }) => {
				bodies.push(await request.json());
				return respond();
			}),
		);
		return bodies;
	}
	const openBulk = async () => fireEvent.press(await screen.findByRole('button', { name: '일괄 재시도' }));
	const send = () => fireEvent.press(screen.getByRole('button', { name: '다시 보내기' }));

	it('시트 기본값과 안내, 취소하면 보내지 않고 닫힌다', async () => {
		const bodies = serveBulk();
		await renderApp('/deliveries');
		await openBulk();
		// 상태 칩 "취소"(canceled)는 아래 취소 버튼과 글자가 같아 둘이 보인다
		expect(screen.getAllByRole('button', { name: '취소' })).toHaveLength(2);
		const statuses = ['실패', '재시도 대기', '보류'];
		for (const name of statuses) expect(screen.getByRole('button', { name })).toBeOnTheScreen();
		expect(screen.getByRole('button', { name: '실패' })).toBeSelected();
		expect(screen.getByRole('button', { name: '모든 목적지' })).toBeSelected();
		expect(await screen.findByRole('button', { name: 'hook-a' })).toBeOnTheScreen();
		expect(screen.getByRole('button', { name: '전체' })).toBeSelected();
		for (const name of ['오늘', '최근 7일', '최근 30일']) expect(screen.getByRole('button', { name })).toBeOnTheScreen();
		expect(screen.getByText('한 번에 최대 1,000건. 더 있으면 다시 누릅니다. 보류된 것은 보낸 만큼 사용량에 더해집니다. 보관 기간이 지난 전달은 빠집니다.')).toBeOnTheScreen();

		await fireEvent.press(screen.getByTestId('bulk-cancel'));
		await waitFor(() => expect(screen.queryByRole('button', { name: '다시 보내기' })).toBeNull());
		expect(bodies).toHaveLength(0);
	});

	it('기본값으로 보내면 status만, 성공 Alert·시트 닫힘·목록 다시 읽기', async () => {
		jest.spyOn(Alert, 'alert');
		const bodies = serveBulk();
		const calls = record('/projects/:id/deliveries', () => page([]));
		await renderApp('/deliveries');
		await waitFor(() => expect(calls).toHaveLength(1));
		await openBulk();
		await send();
		await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith('1,234건을 다시 보냅니다.'));
		expect(bodies).toEqual([{ status: 'dead' }]);
		await waitFor(() => expect(screen.queryByRole('button', { name: '다시 보내기' })).toBeNull());
		await waitFor(() => expect(calls.length).toBeGreaterThan(1));
	});

	it('고른 상태·목적지·기간이 본문에 들어간다', async () => {
		jest.spyOn(Alert, 'alert');
		const bodies = serveBulk();
		await renderApp('/deliveries');
		await openBulk();
		await fireEvent.press(screen.getByRole('button', { name: '재시도 대기' }));
		await fireEvent.press(await screen.findByRole('button', { name: 'hook-a' }));
		await fireEvent.press(screen.getByRole('button', { name: '오늘' }));
		await send();
		await waitFor(() => expect(bodies).toHaveLength(1));
		expect(bodies[0]).toEqual({ status: 'failed', destination_id: 7, created_after: '2026-03-09T15:00:00.000Z', created_before: '2026-03-10T15:00:00.000Z' });

		await waitFor(() => expect(screen.queryByRole('button', { name: '다시 보내기' })).toBeNull());
		await openBulk();
		await fireEvent.press(screen.getByRole('button', { name: '최근 7일' }));
		await send();
		await waitFor(() => expect(bodies).toHaveLength(2));
		expect(bodies[1]).toMatchObject({ created_after: '2026-03-03T15:00:00.000Z', created_before: '2026-03-10T15:00:00.000Z' });
	});

	it('실패면 오류 Alert, 시트는 열린 채', async () => {
		jest.spyOn(Alert, 'alert');
		serveBulk(() => HttpResponse.json({ code: 'validation_failed', message: '조건이 올바르지 않습니다.' }, { status: 400 }));
		await renderApp('/deliveries');
		await openBulk();
		await send();
		await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith('조건이 올바르지 않습니다.'));
		expect(screen.getByRole('button', { name: '다시 보내기' })).toBeEnabled();
		expect(screen.getByRole('button', { name: 'hook-a' })).toBeOnTheScreen();
	});

	it('보내는 중에는 다시 보내기가 꺼진다', async () => {
		jest.spyOn(Alert, 'alert');
		let release = () => {};
		const gate = new Promise<void>((resolve) => (release = resolve));
		const bodies = serveBulk(async () => {
			await gate;
			return HttpResponse.json({ count: 1 });
		});
		await renderApp('/deliveries');
		await openBulk();
		await send();
		await waitFor(() => expect(screen.getByRole('button', { name: '다시 보내기' })).toBeDisabled());
		await send();
		expect(bodies).toHaveLength(1);
		release();
		await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith('1건을 다시 보냅니다.'));
	});
});

describe('일괄 재시도와 프로젝트 전환', () => {
	it('프로젝트를 바꾸면 앞에서 고른 목적지가 본문에 남지 않는다', async () => {
		const bodies: unknown[] = [];
		server.use(
			http.post(url('/projects/:id/deliveries/retry'), async ({ request }) => {
				bodies.push(await request.json());
				return HttpResponse.json({ count: 0 });
			}),
		);
		jest.spyOn(Alert, 'alert');
		await renderApp('/deliveries');
		await fireEvent.press(await screen.findByRole('button', { name: '일괄 재시도' }));
		await fireEvent.press(await screen.findByRole('button', { name: 'hook-a' }));
		await fireEvent.press(screen.getByTestId('bulk-cancel'));
		await fireEvent.press(screen.getByLabelText('프로젝트 선택'));
		await fireEvent.press(screen.getByRole('button', { name: 'beta' }));
		await fireEvent.press(await screen.findByRole('button', { name: '일괄 재시도' }));
		await fireEvent.press(screen.getByRole('button', { name: '다시 보내기' }));
		await waitFor(() => expect(bodies).toHaveLength(1));
		expect(bodies[0]).toEqual({ status: 'dead' });
	});
});
