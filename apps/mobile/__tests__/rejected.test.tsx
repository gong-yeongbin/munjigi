import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { http, HttpResponse } from 'msw';
import { StyleSheet } from 'react-native';
import { getToken } from '@/shared/api/token';
import { signOut } from '@/features/auth/session';
import { page, params, pullToRefresh, reachEnd, record, rejected, restoreClock, setupEvents } from '../test/events';
import { renderApp } from '../test/render-app';
import { server, url } from '../test/server';

beforeEach(setupEvents);
afterEach(async () => {
	await signOut();
	restoreClock();
});

const openRejected = async () => fireEvent.press(await screen.findByRole('button', { name: '거부된 요청' }));
const openSheet = async () => {
	const buttons = await screen.findAllByRole('button', { name: '필터' });
	await fireEvent.press(buttons.at(-1)!); // 받은 요청 목록의 필터는 가려져 있다
};
// 첫 쪽 3건(next_cursor '221', total 22), cursor=221이면 2건
const twoPages = () => record('/projects/:id/rejected-requests', ({ query }) => (query.get('cursor') === '221' ? page([rejected('212'), rejected('211')], null, null) : page([rejected('230'), rejected('229'), rejected('228')], '221', 22)));

describe('거부된 요청 카드', () => {
	it('받은 시각·소스·사유(빨간 글씨)·크기·ID', async () => {
		record('/projects/:id/rejected-requests', () => page([rejected('201', { reason: 'signature_mismatch', size: 512, headers: { 'x-sig': 'bad' } }), rejected('202', { source_id: null, reason: 'no_connection' })]));
		await renderApp();
		await openRejected();
		const reason = await screen.findByText('서명 불일치');
		expect(StyleSheet.flatten(reason.props.style).color).toBe('#d33');
		expect(screen.getByText('stripe · 3분 전 · 512 B · #201')).toBeOnTheScreen();
		expect(screen.getByText('연결 없음')).toBeOnTheScreen();
		expect(screen.getByText('삭제된 소스 · 3분 전 · 0 B · #202')).toBeOnTheScreen();
	});

	it('보존 기간이 지난 것은 구분선 아래에 두고, 눌러도 헤더를 펼치지 않는다', async () => {
		record('/projects/:id/rejected-requests', () => page([rejected('201', { headers: {}, expired: true })]));
		await renderApp();
		await openRejected();
		expect(await screen.findByText('보관 기간이 지난 요청 · 헤더를 볼 수 없습니다')).toBeOnTheScreen();
		await fireEvent.press(screen.getByText(/#201$/));
		expect(screen.queryByText('(헤더 없음)')).toBeNull();
	});

	it('누르면 헤더를 펼치고 다시 누르면 접는다. 한 번에 하나만, 상세 화면은 없다', async () => {
		record('/projects/:id/rejected-requests', () => page([rejected('201', { headers: { 'x-sig': 'bad', 'x-tag': ['a', 'b'] } }), rejected('202')]));
		const result = await renderApp();
		await openRejected();
		await fireEvent.press(await screen.findByText(/#201$/));
		expect(screen.getByText('x-sig: bad')).toBeOnTheScreen();
		expect(screen.getByText('x-tag: a, b')).toBeOnTheScreen();
		await fireEvent.press(screen.getByText(/#201$/));
		expect(screen.queryByText('x-sig: bad')).toBeNull();

		await fireEvent.press(screen.getByText(/#201$/));
		await fireEvent.press(screen.getByText(/#202$/));
		expect(screen.getByText('(헤더 없음)')).toBeOnTheScreen();
		expect(screen.queryByText('x-sig: bad')).toBeNull();
		expect(result.getPathname()).toBe('/');
	});

	it('빈 목록 문구', async () => {
		await renderApp();
		await openRejected();
		expect(await screen.findByText('거부된 요청이 없습니다.')).toBeOnTheScreen();
	});

	it('읽기가 실패하면 errorMessage, 토큰은 그대로', async () => {
		server.use(http.get(url('/projects/:id/rejected-requests'), () => new HttpResponse(null, { status: 500 })));
		await renderApp();
		await openRejected();
		expect(await screen.findByText('요청에 실패했습니다.')).toBeOnTheScreen();
		expect(await getToken()).toBe('jwt');
	});

	it('끝에 닿으면 다음 쪽, null이면 멈춤. 총 건수는 첫 쪽 값', async () => {
		const calls = twoPages();
		await renderApp();
		await openRejected();
		await screen.findByText(/#230$/);
		expect(params(calls[0])).toEqual({ limit: '20' });
		expect(screen.getAllByText('총 22건').length).toBeGreaterThan(0);

		await reachEnd('rejected-list');
		expect(await screen.findByText(/#211$/)).toBeOnTheScreen();
		expect(calls).toHaveLength(2);
		expect(params(calls[1])).toEqual({ limit: '20', cursor: '221' });
		expect(screen.getByText('총 22건')).toBeOnTheScreen();

		await reachEnd('rejected-list');
		await new Promise((resolve) => setTimeout(resolve, 50));
		expect(calls).toHaveLength(2);
	});

	it('당기면 첫 쪽부터 다시', async () => {
		let fresh = false;
		const calls = record('/projects/:id/rejected-requests', ({ query }) => {
			if (fresh) return page([rejected('240')], null, 1);
			return query.get('cursor') === '221' ? page([rejected('211')], null, null) : page([rejected('230')], '221', 22);
		});
		await renderApp();
		await openRejected();
		await screen.findByText(/#230$/);
		await reachEnd('rejected-list');
		await screen.findByText(/#211$/);

		fresh = true;
		await pullToRefresh('rejected-list');
		expect(await screen.findByText(/#240$/)).toBeOnTheScreen();
		expect(screen.getByText('총 1건')).toBeOnTheScreen();
		expect(screen.queryByText(/#211$/)).toBeNull();
		expect(calls.slice(2).map((c) => c.query.get('cursor'))).toEqual([null]);
	});
});

describe('거부된 요청 필터', () => {
	it('소스와 사유 7개, 기간은 없다. 기본은 모든 소스·모든 사유', async () => {
		await renderApp();
		await openRejected();
		await screen.findByText('거부된 요청이 없습니다.');
		await openSheet();
		for (const name of ['모든 소스', 'stripe', '모든 사유', '본문이 너무 큼', '정지된 프로젝트', '연결 없음', '서명 없음', '서명 불일치', '서명 시각 초과', '사용량 초과']) expect(screen.getByRole('button', { name })).toBeOnTheScreen();
		expect(screen.queryByRole('button', { name: '오늘' })).toBeNull();
		expect(screen.getByRole('button', { name: '모든 소스' })).toBeSelected();
		expect(screen.getByRole('button', { name: '모든 사유' })).toBeSelected();
	});

	it('사유를 고르면 그 조건으로 첫 쪽부터, 모든 사유는 조건 없음', async () => {
		const calls = twoPages();
		await renderApp();
		await openRejected();
		await screen.findByText(/#230$/);
		await reachEnd('rejected-list');
		await screen.findByText(/#211$/);
		await openSheet();

		await fireEvent.press(screen.getByRole('button', { name: '서명 불일치' }));
		await waitFor(() => expect(calls).toHaveLength(3));
		expect(params(calls[2])).toEqual({ limit: '20', reason: 'signature_mismatch' });

		await fireEvent.press(screen.getByRole('button', { name: '모든 사유' }));
		await waitFor(() => expect(calls).toHaveLength(4));
		expect(params(calls[3])).toEqual({ limit: '20' }); // 쌓였던 쪽을 다시 읽지 않고 첫 쪽만
	});

	it('소스를 고르면 그 조건으로 첫 쪽부터', async () => {
		const calls = record('/projects/:id/rejected-requests', () => page([]));
		await renderApp();
		await openRejected();
		await waitFor(() => expect(calls).toHaveLength(1));
		await openSheet();
		await fireEvent.press(screen.getByRole('button', { name: 'stripe' }));
		await waitFor(() => expect(calls).toHaveLength(2));
		expect(params(calls[1])).toEqual({ limit: '20', source_id: '3' });

		await fireEvent.press(screen.getByRole('button', { name: '모든 소스' }));
		await waitFor(() => expect(calls).toHaveLength(3));
		expect(params(calls[2])).toEqual({ limit: '20' });
	});

	it('받은 요청으로 갔다 와도 거부 필터가 유지된다', async () => {
		const calls = record('/projects/:id/rejected-requests', () => page([]));
		await renderApp();
		await openRejected();
		await openSheet();
		await fireEvent.press(screen.getByRole('button', { name: '서명 없음' }));
		await fireEvent.press(screen.getAllByLabelText('닫기').at(-1)!);
		await fireEvent.press(screen.getByRole('button', { name: '받은 요청' }));
		await fireEvent.press(screen.getByRole('button', { name: '거부된 요청' }));
		await openSheet();
		expect(screen.getByRole('button', { name: '서명 없음' })).toBeSelected();
		expect(params(calls.at(-1))).toEqual({ limit: '20', reason: 'signature_missing' });
	});
});
