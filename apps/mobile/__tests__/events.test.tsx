import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { http, HttpResponse } from 'msw';
import { clearToken, getToken } from '@/shared/api/token';
import { signOut } from '@/features/auth/session';
import { event, page, params, pullToRefresh, reachEnd, record, restoreClock, setupEvents } from '../test/events';
import { renderApp } from '../test/render-app';
import { project, server, url } from '../test/server';

const SEVEN_DAYS = { received_after: '2026-03-03T15:00:00.000Z', received_before: '2026-03-10T15:00:00.000Z' };

beforeEach(setupEvents);
afterEach(async () => {
	await signOut();
	restoreClock();
});

// 첫 쪽 3건(next_cursor '121', total 25), cursor=121이면 2건(마지막 쪽). FlatList가 처음 그리는 수(10) 안에 들게 작게 둔다
function twoPages() {
	return record('/projects/:id/events', ({ query }) => (query.get('cursor') === '121' ? page([event('117'), event('116')], null, null) : page([event('140'), event('139'), event('138')], '121', 25)));
}

describe('이벤트 탭 분할 버튼', () => {
	it('받은 요청이 기본이고, 누르면 해당 목록으로 바뀐다', async () => {
		await renderApp();
		const received = await screen.findByRole('button', { name: '받은 요청' });
		const rejected = screen.getByRole('button', { name: '거부된 요청' });
		expect(received).toBeSelected();
		expect(rejected).not.toBeSelected();
		expect(screen.getByTestId('received-view')).toBeOnTheScreen();
		expect(screen.queryByTestId('rejected-view')).toBeNull();

		await fireEvent.press(rejected);
		expect(rejected).toBeSelected();
		expect(screen.getByTestId('rejected-view')).toBeOnTheScreen();
		expect(screen.queryByTestId('received-view')).toBeNull();

		await fireEvent.press(received);
		expect(received).toBeSelected();
		expect(screen.getByTestId('received-view')).toBeOnTheScreen();
		expect(screen.queryByTestId('rejected-view')).toBeNull();
	});

	it("위쪽에 '이벤트' 제목이 있다", async () => {
		await renderApp();
		await waitFor(() => expect(screen.getAllByText('이벤트').length).toBeGreaterThanOrEqual(2)); // 탭 이름 + 화면 제목
	});
});

describe('받은 요청 목록', () => {
	it('첫 요청은 limit=20과 최근 7일, cursor·source_id 없음', async () => {
		const calls = record('/projects/:id/events', () => page([]));
		await renderApp();
		await waitFor(() => expect(calls).toHaveLength(1));
		expect(calls[0]!.projectId).toBe('1');
		expect(params(calls[0])).toEqual({ limit: '20', ...SEVEN_DAYS });
	});

	it('카드 1줄은 요청, 2줄은 소스·상대 시각·크기·서명·ID', async () => {
		record('/projects/:id/events', () =>
			page([
				event('101', { query: 'a=1', size: 1234 }),
				event('102', { path: '', query: '', source_id: null, verified: false }),
				event('103', { source_id: 9 }),
			]),
		);
		await renderApp();
		expect(await screen.findByTestId('event-line1-101')).toHaveTextContent('POST /hooks?a=1', { exact: true });
		expect(screen.getByTestId('event-line2-101')).toHaveTextContent('stripe · 5분 전 · 1,234 B · 확인 · #101', { exact: true });
		expect(screen.getByTestId('event-line1-102')).toHaveTextContent('POST /', { exact: true });
		expect(screen.getByTestId('event-line2-102')).toHaveTextContent('삭제된 소스 · 5분 전 · 10 B · - · #102', { exact: true });
		expect(screen.getByTestId('event-line2-103')).toHaveTextContent('#9 · 5분 전 · 10 B · 확인 · #103', { exact: true });
	});

	it('보존 기간이 지난 것은 첫 만료 카드 위에 구분선을 한 번 넣고 요청 줄은 그대로 둔다. 눌러도 상세로 가지 않는다', async () => {
		record('/projects/:id/events', () => page([event('102'), event('101', { method: 'PUT', path: '/orders', query: 'v=2', source_ip: null, expired: true }), event('100', { expired: true })]));
		const result = await renderApp();
		expect(await screen.findByTestId('event-line1-101')).toHaveTextContent('PUT /orders?v=2', { exact: true });
		expect(screen.getAllByText('보관 기간이 지난 요청 · 상세를 열 수 없습니다')).toHaveLength(1);
		expect(screen.getByTestId('event-line2-101')).toHaveTextContent('stripe · 5분 전 · 10 B · 확인 · #101', { exact: true });
		await fireEvent.press(screen.getByTestId('event-line1-101'));
		expect(result.getPathname()).toBe('/');
	});

	it('끝에 닿으면 next_cursor로 다음 20건을 붙이고, null이면 더 부르지 않는다. 총 건수는 첫 쪽 값', async () => {
		const calls = twoPages();
		await renderApp();
		expect(await screen.findByText(/#140$/)).toBeOnTheScreen();
		expect(screen.getByText('총 25건')).toBeOnTheScreen();

		await reachEnd('received-list');
		expect(await screen.findByText(/#116$/)).toBeOnTheScreen();
		expect(screen.getByText(/#140$/)).toBeOnTheScreen();
		expect(screen.getAllByTestId(/^event-line2-/)).toHaveLength(5);
		expect(calls).toHaveLength(2);
		expect(params(calls[1])).toEqual({ limit: '20', cursor: '121', ...SEVEN_DAYS });
		expect(screen.getByText('총 25건')).toBeOnTheScreen(); // 다음 쪽 total null은 무시

		await reachEnd('received-list');
		await new Promise((resolve) => setTimeout(resolve, 50));
		expect(calls).toHaveLength(2);
	});

	it('천 건이 넘으면 총 건수에 쉼표', async () => {
		record('/projects/:id/events', () => page([event('1')], null, 1234));
		await renderApp();
		expect(await screen.findByText('총 1,234건')).toBeOnTheScreen();
	});

	it('당기면 첫 쪽부터 다시 읽는다', async () => {
		let fresh = false;
		const calls = record('/projects/:id/events', ({ query }) => {
			if (fresh) return page([event('150')], null, 1);
			return query.get('cursor') === '121' ? page([event('117'), event('116')], null, null) : page([event('140')], '121', 25);
		});
		await renderApp();
		await screen.findByText(/#140$/);
		await reachEnd('received-list');
		await screen.findByText(/#116$/);

		fresh = true;
		await pullToRefresh('received-list');
		expect(await screen.findByText(/#150$/)).toBeOnTheScreen();
		expect(screen.getByText('총 1건')).toBeOnTheScreen();
		expect(screen.queryByText(/#116$/)).toBeNull();
		expect(calls.slice(2).map((c) => c.query.get('cursor'))).toEqual([null]); // 쌓인 다음 쪽은 다시 읽지 않는다
	});

	it('프로젝트를 바꾸면 그 프로젝트의 첫 쪽부터', async () => {
		const calls = record('/projects/:id/events', ({ projectId, query }) => {
			if (projectId === '2') return page([event('301')], null, 1);
			return query.get('cursor') === '121' ? page([event('117')], null, null) : page([event('140')], '121', 25);
		});
		await renderApp();
		await screen.findByText(/#140$/);
		await reachEnd('received-list');
		await screen.findByText(/#117$/);

		await fireEvent.press(screen.getByLabelText('프로젝트 선택'));
		await fireEvent.press(screen.getByRole('button', { name: 'beta' }));
		expect(await screen.findByText(/#301$/)).toBeOnTheScreen();
		expect(screen.getByText('총 1건')).toBeOnTheScreen();
		expect(screen.queryByText(/#140$/)).toBeNull();
		const beta = calls.filter((c) => c.projectId === '2');
		expect(beta.map(params)).toEqual([{ limit: '20', ...SEVEN_DAYS }]);
	});

	it('빈 목록 문구', async () => {
		await renderApp();
		expect(await screen.findByText('받은 이벤트가 없습니다. 소스 주소로 웹훅을 보내 보세요.')).toBeOnTheScreen();
	});

	it('목록 읽기가 실패하면 errorMessage, 토큰은 그대로', async () => {
		server.use(http.get(url('/projects/:id/events'), () => HttpResponse.json({ code: 'x', message: '이벤트를 읽지 못했습니다.' }, { status: 500 })));
		await renderApp();
		expect(await screen.findByText('이벤트를 읽지 못했습니다.')).toBeOnTheScreen();
		expect(await getToken()).toBe('jwt');
	});

	it('다음 쪽 읽기가 실패하면 목록 아래 오류와 다시 시도', async () => {
		let failNext = true;
		const calls = record('/projects/:id/events', ({ query }) => {
			if (query.get('cursor') !== '121') return page([event('140')], '121', 2);
			if (failNext) return HttpResponse.json({ code: 'x', message: '잠시 뒤 다시' }, { status: 500 });
			return page([event('116')], null, null);
		});
		await renderApp();
		await screen.findByText(/#140$/);
		await reachEnd('received-list');
		expect(await screen.findByText('잠시 뒤 다시')).toBeOnTheScreen();
		expect(screen.getByText(/#140$/)).toBeOnTheScreen();

		failNext = false;
		await fireEvent.press(screen.getByRole('button', { name: '다시 시도' }));
		expect(await screen.findByText(/#116$/)).toBeOnTheScreen();
		expect(calls).toHaveLength(3);
	});

	it('프로젝트가 없으면 안내 문구, 받은·거부 목록 요청 없음', async () => {
		server.use(http.get(url('/projects'), () => HttpResponse.json({ data: [], next_cursor: null })));
		const events = record('/projects/:id/events', () => page([]));
		const rejected = record('/projects/:id/rejected-requests', () => page([]));
		await renderApp();
		expect(await screen.findByText('프로젝트를 먼저 만드세요.')).toBeOnTheScreen();
		await fireEvent.press(screen.getByRole('button', { name: '거부된 요청' }));
		expect(await screen.findByText('프로젝트를 먼저 만드세요.')).toBeOnTheScreen();
		expect(events).toHaveLength(0);
		expect(rejected).toHaveLength(0);
	});
});

describe('받은 요청 필터', () => {
	const openSheet = async () => fireEvent.press(await screen.findByRole('button', { name: '필터' }));

	it('필터 시트에 소스와 기간 4개, 기본은 모든 소스·최근 7일', async () => {
		await renderApp();
		await screen.findByText('받은 이벤트가 없습니다. 소스 주소로 웹훅을 보내 보세요.');
		await openSheet();
		for (const name of ['모든 소스', 'stripe', '오늘', '최근 7일', '최근 30일', '전체']) expect(screen.getByRole('button', { name })).toBeOnTheScreen();
		expect(screen.getByRole('button', { name: '최근 7일' })).toBeSelected();
		expect(screen.getByRole('button', { name: '모든 소스' })).toBeSelected();
		expect(screen.queryByRole('button', { name: '모든 사유' })).toBeNull();
	});

	it('오늘·최근 30일은 기기 시간 0시 경계, 전체는 날짜 조건 없음', async () => {
		const calls = record('/projects/:id/events', () => page([]));
		await renderApp();
		await waitFor(() => expect(calls).toHaveLength(1));
		await openSheet();

		await fireEvent.press(screen.getByRole('button', { name: '오늘' }));
		await waitFor(() => expect(calls).toHaveLength(2));
		expect(params(calls[1])).toEqual({ limit: '20', received_after: '2026-03-09T15:00:00.000Z', received_before: '2026-03-10T15:00:00.000Z' });
		expect(screen.getByRole('button', { name: '오늘' })).toBeSelected(); // 시트는 열린 채

		await fireEvent.press(screen.getByRole('button', { name: '최근 30일' }));
		await waitFor(() => expect(calls).toHaveLength(3));
		expect(params(calls[2])).toEqual({ limit: '20', received_after: '2026-02-08T15:00:00.000Z', received_before: '2026-03-10T15:00:00.000Z' });

		await fireEvent.press(screen.getByRole('button', { name: '전체' }));
		await waitFor(() => expect(calls).toHaveLength(4));
		expect(params(calls[3])).toEqual({ limit: '20' });
	});

	it('소스를 고르면 그 조건으로 첫 쪽부터, 모든 소스는 조건 없음', async () => {
		const calls = twoPages();
		await renderApp();
		await screen.findByText(/#140$/);
		await reachEnd('received-list');
		await screen.findByText(/#116$/);
		await openSheet();

		await fireEvent.press(screen.getByRole('button', { name: 'stripe' }));
		await waitFor(() => expect(calls).toHaveLength(3));
		expect(params(calls[2])).toEqual({ limit: '20', source_id: '3', ...SEVEN_DAYS });

		await fireEvent.press(screen.getByRole('button', { name: '모든 소스' }));
		// 처음 조건으로 돌아와도 쌓였던 쪽을 다시 읽지 않고 첫 쪽 한 번만 읽는다
		await waitFor(() => expect(calls).toHaveLength(4));
		expect(params(calls[3])).toEqual({ limit: '20', ...SEVEN_DAYS });
		expect(await screen.findByText(/#140$/)).toBeOnTheScreen();
		await new Promise((resolve) => setTimeout(resolve, 50));
		expect(calls).toHaveLength(4);
		expect(screen.queryByText(/#116$/)).toBeNull();
	});

	it('시트 안의 닫기 버튼으로 닫힌다', async () => {
		await renderApp();
		await openSheet();
		await fireEvent.press(screen.getByRole('button', { name: '닫기' }));
		await waitFor(() => expect(screen.queryByRole('button', { name: '오늘' })).toBeNull());
	});

	it('바깥을 누르면 시트가 닫힌다', async () => {
		await renderApp();
		await openSheet();
		expect(screen.getByRole('button', { name: '오늘' })).toBeOnTheScreen();
		await fireEvent.press(screen.getAllByLabelText('닫기').at(-1)!);
		await waitFor(() => expect(screen.queryByRole('button', { name: '오늘' })).toBeNull());
	});

	it('프로젝트를 바꾸면 소스 필터만 모든 소스로 돌아간다(기간은 유지)', async () => {
		const calls = record('/projects/:id/events', () => page([]));
		await renderApp();
		await waitFor(() => expect(calls).toHaveLength(1));
		await openSheet();
		await fireEvent.press(screen.getByRole('button', { name: 'stripe' }));
		await fireEvent.press(screen.getByRole('button', { name: '오늘' }));
		await fireEvent.press(screen.getAllByLabelText('닫기').at(-1)!);

		await fireEvent.press(screen.getByLabelText('프로젝트 선택'));
		await fireEvent.press(screen.getByRole('button', { name: 'beta' }));
		await waitFor(() => expect(calls.some((c) => c.projectId === '2')).toBe(true));
		expect(params(calls.find((c) => c.projectId === '2'))).toEqual({ limit: '20', received_after: '2026-03-09T15:00:00.000Z', received_before: '2026-03-10T15:00:00.000Z' });
	});
});

describe('프로젝트 상태 위치', () => {
	it('로그인 화면에서는 프로젝트 목록을 부르지 않는다', async () => {
		await clearToken();
		const calls: string[] = [];
		server.use(
			http.get(url('/projects'), () => {
				calls.push('projects');
				return HttpResponse.json({ data: [], next_cursor: null });
			}),
		);
		await renderApp();
		expect(await screen.findByText('개발용 로그인')).toBeOnTheScreen();
		expect(calls).toHaveLength(0);
	});

	it('로그아웃 뒤 다시 로그인하면 고른 프로젝트가 이어지지 않는다', async () => {
		const calls = record('/projects/:id/events', () => page([]));
		await renderApp();
		await fireEvent.press(await screen.findByLabelText('프로젝트 선택'));
		await fireEvent.press(screen.getByRole('button', { name: 'beta' }));
		expect(await screen.findByText('beta ▾')).toBeOnTheScreen();

		await fireEvent.press(screen.getByRole('button', { name: /더보기/ }));
		await fireEvent.press(await screen.findByText('로그아웃'));
		await fireEvent.press(await screen.findByText('개발용 로그인'));
		expect(await screen.findByText('alpha ▾')).toBeOnTheScreen();
		await waitFor(() => expect(calls.at(-1)?.projectId).toBe('1'));
	});

	it('다른 탭과 헤더 시트는 그대로', async () => {
		server.use(http.get(url('/projects'), () => HttpResponse.json({ data: [project(1, 'alpha'), project(2, 'beta')], next_cursor: null })));
		await renderApp();
		await screen.findByText('alpha ▾');
		for (const title of ['전달', '연결', '더보기']) {
			await fireEvent.press(screen.getByRole('button', { name: new RegExp(title) }));
			await waitFor(() => expect(screen.getAllByText(title).length).toBeGreaterThanOrEqual(2));
			expect(screen.getByText('alpha ▾')).toBeOnTheScreen();
		}
		await fireEvent.press(screen.getByLabelText('프로젝트 선택'));
		for (const name of ['alpha', 'beta']) expect(screen.getByRole('button', { name })).toBeOnTheScreen();
		expect(screen.getByText('새 프로젝트')).toBeOnTheScreen();
	});
});
