import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { setToken } from '@/auth/token';
import { DETAIL, EVENTS, REJECTED, server } from '@/test/msw';
import { currentSearch, renderApp } from '@/test/render';

const user = () => userEvent.setup();
// 표의 본문 행만 (헤더 행 제외)
const bodyRows = () => screen.getAllByRole('row').slice(1);
// 페이저의 "N / M쪽" 글자. M은 총 건수에 따라 달라 쪽 번호만 본다
const pageOf = (n: number) => new RegExp(`^${n} / \\d+쪽$`);

describe('EventsPage', () => {
	beforeEach(() => {
		localStorage.clear();
		setToken('jwt');
	});

	it('받은 이벤트를 최근 것부터 표로 보여준다. 소스 이름·요청·크기·서명', async () => {
		renderApp('/app/events');
		expect(await screen.findByText('토스 결제')).toBeDefined();
		const rows = bodyRows();
		expect(rows).toHaveLength(2);
		expect(within(rows[0]!).getByText('/orders/42?v=2')).toBeDefined();
		expect(within(rows[0]!).getByText('18 B')).toBeDefined();
		expect(within(rows[0]!).getByText('확인')).toBeDefined();
		expect(within(rows[1]!).getByText('삭제된 소스')).toBeDefined();
		// 상단 바의 프로젝트 선택에 실제 프로젝트가 들어온다
		expect(screen.getByText('shop')).toBeDefined();
	});

	it('보존 기간이 지난 이벤트는 첫 만료 행 위에 구분선을 한 번 넣고 요청 줄은 그대로 둔다. 눌러도 상세가 열리지 않는다', async () => {
		const expired = { ...EVENTS[1]!, id: '119', method: 'PUT', path: '/orders', query: 'v=2', source_ip: null, headers: {}, expired: true };
		server.use(http.get('/api/projects/10/events', () => HttpResponse.json({ data: [{ ...EVENTS[0]!, expired: false }, expired, { ...expired, id: '118' }], next_cursor: null, total: 3 })));
		renderApp('/app/events');
		const DIVIDER = '보관 기간이 지난 요청 · 상세를 열 수 없습니다';
		expect(await screen.findByRole('cell', { name: DIVIDER })).toBeDefined();
		expect(screen.getAllByText(DIVIDER)).toHaveLength(1);
		const rows = bodyRows();
		// 만료되지 않은 행 → 구분선 → 만료된 행 순서
		expect(within(rows[1]!).getByRole('cell', { name: DIVIDER })).toBeDefined();
		expect(within(rows[2]!).getByRole('cell', { name: 'PUT /orders?v=2' })).toBeDefined();
		expect(within(rows[2]!).getByText('2 B')).toBeDefined();
		await user().click(within(rows[2]!).getByRole('cell', { name: 'PUT /orders?v=2' }));
		expect(currentSearch().has('id')).toBe(false);
		expect(screen.queryByRole('dialog')).toBeNull();
		// 만료되지 않은 행은 그대로 열린다
		await user().click(within(rows[0]!).getByText('/orders/42?v=2'));
		await waitFor(() => expect(currentSearch().get('id')).toBe('121'));
	});

	it('주소로 만료된 이벤트를 열면 시트에 서버의 410 안내를 보여 주고 리플레이를 막는다', async () => {
		const gone = () => HttpResponse.json({ code: 'event_expired', message: '보관 기간이 지난 이벤트입니다.' }, { status: 410 });
		server.use(http.get('/api/projects/10/events/119', gone), http.get('/api/projects/10/events/119/body', gone));
		renderApp('/app/events?id=119');
		expect(await screen.findByText('보관 기간이 지난 이벤트입니다.', {}, { timeout: 5000 })).toBeDefined();
		expect((screen.getByRole('button', { name: '리플레이' }) as HTMLButtonElement).disabled).toBe(true);
	});

	describe('받은 요청 탭: 한 쪽씩', () => {
		// 1쪽 121·120(total 120), cursor=120이면 119, cursor=119이면 118. 받은 쿼리를 기록한다
		const seen: URLSearchParams[] = [];
		const row = (id: string) => ({ ...EVENTS[0]!, id });
		const threePages = (gate?: Promise<void>) =>
			http.get('/api/projects/10/events', async ({ request }) => {
				const query = new URL(request.url).searchParams;
				seen.push(query);
				const cursor = query.get('cursor');
				if (cursor === '120') {
					await gate;
					return HttpResponse.json({ data: [row('119')], next_cursor: '119', total: null });
				}
				if (cursor === '119') return HttpResponse.json({ data: [row('118')], next_cursor: null, total: null });
				return HttpResponse.json({ data: EVENTS, next_cursor: '120', total: 48 });
			});
		const ids = () => bodyRows().map((r) => within(r).getAllByRole('cell').at(-1)!.textContent);
		const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;
		const goNext = async () => {
			await waitFor(() => expect(button('다음').disabled).toBe(false));
			await user().click(button('다음'));
		};

		beforeEach(() => {
			seen.length = 0;
			server.use(threePages());
		});

		it('표 아래에 이전 · N / M쪽 · 다음이 있고 더 보기는 없다', async () => {
			renderApp('/app/events');
			expect(await screen.findByText('1 / 3쪽')).toBeDefined();
			const pager = screen.getByText('1 / 3쪽').parentElement!;
			expect([...pager.children].map((e) => e.textContent)).toEqual(['이전', '1 / 3쪽', '다음']);
			expect(screen.queryByRole('button', { name: '더 보기' })).toBeNull();
		});

		it('다음은 그 한 쪽만 요청하고 그 쪽 행만 보인다. 이전은 앞 쪽을 보여 준다', async () => {
			renderApp('/app/events');
			await screen.findByText(pageOf(1));
			// 한 쪽은 30건
			expect(seen.every((q) => q.get('limit') === '20')).toBe(true);
			const before = seen.length;
			await goNext();
			expect(await screen.findByText(pageOf(2))).toBeDefined();
			await waitFor(() => expect(ids()).toEqual(['119']));
			expect(seen.slice(before).map((q) => q.get('cursor'))).toEqual(['120']);

			await user().click(button('이전'));
			await waitFor(() => expect(ids()).toEqual(['121', '120']));
			expect(screen.getByText(pageOf(1))).toBeDefined();

			await goNext();
			await waitFor(() => expect(ids()).toEqual(['119']));
			await goNext();
			await waitFor(() => expect(ids()).toEqual(['118']));
			expect(screen.getByText(pageOf(3))).toBeDefined();
			await user().click(button('이전'));
			await waitFor(() => expect(ids()).toEqual(['119']));
			expect(screen.getByText(pageOf(2))).toBeDefined();
		});

		it('1쪽이면 이전, 다음 쪽이 없으면 다음, 받는 중이면 둘 다 비활성', async () => {
			let open = () => undefined as void;
			server.use(threePages(new Promise<void>((resolve) => (open = resolve))));
			renderApp('/app/events');
			await screen.findByText(pageOf(1));
			await waitFor(() => expect(button('다음').disabled).toBe(false));
			expect(button('이전').disabled).toBe(true);
			await user().click(button('다음'));
			await waitFor(() => expect(button('다음').disabled).toBe(true));
			expect(button('이전').disabled).toBe(true);
			open();
			await waitFor(() => expect(ids()).toEqual(['119']));
			await waitFor(() => expect(button('이전').disabled).toBe(false));
			// 2쪽의 next_cursor는 '119'라 다음이 켜지고, 3쪽(null)에서 꺼진다
			await goNext();
			await waitFor(() => expect(ids()).toEqual(['118']));
			expect(button('다음').disabled).toBe(true);
		});

		it('쪽이 바뀌면 맨 위로 스크롤한다', async () => {
			const scrollTo = vi.spyOn(window, 'scrollTo');
			try {
				renderApp('/app/events');
				await screen.findByText(pageOf(1));
				await goNext();
				await screen.findByText(pageOf(2));
				expect(scrollTo).toHaveBeenCalledTimes(1);
				expect(scrollTo).toHaveBeenLastCalledWith(0, 0);
				await waitFor(() => expect(button('이전').disabled).toBe(false));
				await user().click(button('이전'));
				expect(scrollTo).toHaveBeenCalledTimes(2);
				expect(scrollTo).toHaveBeenLastCalledWith(0, 0);
			} finally {
				scrollTo.mockRestore();
			}
		});

		it('필터를 바꾸면 1쪽으로 돌아간다', async () => {
			renderApp('/app/events');
			await screen.findByText('토스 결제');
			await goNext();
			await screen.findByText(pageOf(2));
			const u = user();
			await u.click(screen.getByRole('combobox', { name: '소스' }));
			await u.click(await screen.findByRole('option', { name: '토스 결제' }));
			expect(await screen.findByText(pageOf(1))).toBeDefined();
			await waitFor(() => expect(seen.at(-1)?.get('source_id')).toBe('7'));
			expect(seen.at(-1)?.has('cursor')).toBe(false);
			expect(button('이전').disabled).toBe(true);

			await goNext();
			await screen.findByText(pageOf(2));
			fireEvent.change(screen.getByLabelText('받은 날짜 부터'), { target: { value: '2026-10-15' } });
			expect(await screen.findByText(pageOf(1))).toBeDefined();
			await waitFor(() => expect(seen.at(-1)?.get('received_after')).toBe(new Date(2026, 9, 15).toISOString()));
			expect(seen.at(-1)?.has('cursor')).toBe(false);
			expect(button('이전').disabled).toBe(true);
		});

		it('창 높이를 바꾸면 그 높이에 맞는 건수로 1쪽부터 다시 받는다', async () => {
			renderApp('/app/events');
			await screen.findByText('1 / 3쪽');
			await goNext();
			await screen.findByText('2 / 3쪽');
			// (537 - 117) / 42 = 10건
			window.innerHeight = 537;
			window.dispatchEvent(new Event('resize'));
			await waitFor(() => expect(seen.at(-1)?.get('limit')).toBe('10'));
			expect(seen.at(-1)?.has('cursor')).toBe(false);
			// 총 48건을 10건씩이면 5쪽
			expect(await screen.findByText('1 / 5쪽')).toBeDefined();
		});

		it('프로젝트를 바꾸면 1쪽으로 돌아가고 앞 프로젝트의 커서를 싣지 않는다', async () => {
			const other: URLSearchParams[] = [];
			server.use(
				http.get('/api/projects', () => HttpResponse.json({ data: [{ id: 10, user_id: 1, name: 'shop', suspended_at: null }, { id: 11, user_id: 1, name: 'blog', suspended_at: null }], next_cursor: null })),
				http.get('/api/projects/11/sources', () => HttpResponse.json({ data: [], next_cursor: null })),
				http.get('/api/projects/11/events', ({ request }) => {
					other.push(new URL(request.url).searchParams);
					return HttpResponse.json({ data: [], next_cursor: null, total: 0 });
				})
			);
			renderApp('/app/events');
			await screen.findByText(pageOf(1));
			await goNext();
			await screen.findByText(pageOf(2));
			const u = user();
			await u.click(screen.getByRole('combobox', { name: '프로젝트' }));
			await u.click(await screen.findByRole('option', { name: 'blog' }));
			await waitFor(() => expect(other).toHaveLength(1));
			expect(other[0]!.has('cursor')).toBe(false);
			expect(await screen.findByText('총 0건')).toBeDefined();
			expect(screen.getByText('1 / 1쪽')).toBeDefined();
		});

		it('쪽 위치는 URL에 남지 않고, 다시 열면 1쪽부터', async () => {
			const { unmount } = renderApp('/app/events');
			await screen.findByText(pageOf(1));
			await goNext();
			await screen.findByText(pageOf(2));
			expect([...currentSearch().keys()]).toEqual([]);
			unmount();

			seen.length = 0;
			renderApp('/app/events');
			expect(await screen.findByText(/^1 \/ \d+쪽$/)).toBeDefined();
			await waitFor(() => expect(seen.length).toBeGreaterThan(0));
			expect(seen[0]!.has('cursor')).toBe(false);
		});

		it('처음 여는 최근 7일 조회가 커서 쪽에도 실린다', async () => {
			vi.useFakeTimers({ toFake: ['Date'] });
			try {
				vi.setSystemTime(new Date(2026, 9, 15, 12));
				renderApp('/app/events');
				await screen.findByText(pageOf(1));
				await goNext();
				await waitFor(() => expect(seen.some((q) => q.get('cursor') === '120')).toBe(true));
				const first = seen.find((q) => !q.has('cursor'))!;
				const second = seen.find((q) => q.get('cursor') === '120')!;
				for (const q of [first, second]) {
					expect(q.get('received_after')).toBe(new Date(2026, 9, 9).toISOString());
					expect(q.get('received_before')).toBe(new Date(2026, 9, 16).toISOString());
				}
				expect((screen.getByLabelText('받은 날짜 부터') as HTMLInputElement).value).toBe('2026-10-09');
				expect((screen.getByLabelText('받은 날짜 까지') as HTMLInputElement).value).toBe('2026-10-15');
			} finally {
				vi.useRealTimers();
			}
		});

		it('리플레이 뒤에는 현재 쪽만 다시 받는다', async () => {
			server.use(
				http.get('/api/projects/10/events/119', () => HttpResponse.json({ ...DETAIL, id: '119' })),
				http.get('/api/projects/10/events/119/body', () => new HttpResponse('{}')),
				http.post('/api/projects/10/events/119/replay', () => HttpResponse.json({ ...EVENTS[0], id: '123' }, { status: 201 }))
			);
			renderApp('/app/events');
			await screen.findByText(pageOf(1));
			await goNext();
			await waitFor(() => expect(ids()).toEqual(['119']));
			const u = user();
			await u.click(bodyRows()[0]!);
			const sheet = await screen.findByRole('dialog');
			await within(sheet).findByText('이벤트 #119');
			const before = seen.length;
			await u.click(within(sheet).getByRole('button', { name: '리플레이' }));
			await u.click(await screen.findByRole('button', { name: '다시 보내기' }));
			expect(await screen.findByText('새 이벤트 #123로 다시 보냈습니다.')).toBeDefined();
			await waitFor(() => expect(seen.length).toBeGreaterThan(before));
			expect(seen.slice(before).map((q) => q.get('cursor'))).toEqual(['120']);
			expect(screen.getByText(pageOf(2))).toBeDefined();
		});

		it('상세를 열고 닫아도 쪽이 그대로이고 URL에는 id만 붙었다 빠진다. 탭을 오가면 view가 붙었다 빠진다', async () => {
			server.use(
				http.get('/api/projects/10/events/119', () => HttpResponse.json({ ...DETAIL, id: '119' })),
				http.get('/api/projects/10/events/119/body', () => new HttpResponse('{}'))
			);
			renderApp('/app/events');
			await screen.findByText(pageOf(1));
			await goNext();
			await waitFor(() => expect(ids()).toEqual(['119']));
			const u = user();
			await u.click(bodyRows()[0]!);
			const sheet = await screen.findByRole('dialog');
			await waitFor(() => expect([...currentSearch().entries()]).toEqual([['id', '119']]));
			await u.click(within(sheet).getByRole('button', { name: 'Close' }));
			await waitFor(() => expect([...currentSearch().keys()]).toEqual([]));
			expect(screen.getByText(pageOf(2))).toBeDefined();

			await u.click(screen.getByRole('tab', { name: '거부된 요청' }));
			await waitFor(() => expect([...currentSearch().entries()]).toEqual([['view', 'rejected']]));
			// 거부 탭은 제 쪽 상태로 1쪽에서 시작한다
			expect(await screen.findByText('서명 불일치')).toBeDefined();
			expect(await screen.findByText('총 2건')).toBeDefined();
			expect(screen.getByText('1 / 1쪽')).toBeDefined();
			await u.click(screen.getByRole('tab', { name: '받은 요청' }));
			await waitFor(() => expect([...currentSearch().keys()]).toEqual([]));
		});
	});

	describe('거부된 요청 탭: 한 쪽씩', () => {
		// 1쪽 REJECTED 2건(next '50', total 51), cursor=50이면 1건·끝. 받은 쿼리를 기록한다
		const seen: URLSearchParams[] = [];
		const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;
		const goNext = async () => {
			await waitFor(() => expect(button('다음').disabled).toBe(false));
			await user().click(button('다음'));
		};
		beforeEach(() => {
			seen.length = 0;
			server.use(
				http.get('/api/projects/10/rejected-requests', ({ request }) => {
					const query = new URL(request.url).searchParams;
					seen.push(query);
					if (query.get('cursor') === '50') return HttpResponse.json({ data: [{ ...REJECTED[0]!, id: '49' }], next_cursor: null, total: null });
					return HttpResponse.json({ data: REJECTED, next_cursor: '50', total: 21 });
				})
			);
		});

		it('다음은 cursor=50 한 요청만, 그 쪽 행만. URL은 view=rejected뿐. 이전은 1쪽, 사유를 바꾸면 1쪽. 이동마다 맨 위로', async () => {
			const scrollTo = vi.spyOn(window, 'scrollTo');
			try {
				renderApp('/app/events?view=rejected');
				expect(await screen.findByText('1 / 2쪽')).toBeDefined();
				expect(screen.queryByRole('button', { name: '더 보기' })).toBeNull();
				await waitFor(() => expect(bodyRows()).toHaveLength(2));
				expect(seen.every((q) => q.get('limit') === '20')).toBe(true);
				const before = seen.length;
				await goNext();
				expect(await screen.findByText('2 / 2쪽')).toBeDefined();
				await waitFor(() => expect(bodyRows()).toHaveLength(1));
				expect(seen.slice(before).map((q) => q.get('cursor'))).toEqual(['50']);
				expect(button('다음').disabled).toBe(true);
				expect([...currentSearch().entries()]).toEqual([['view', 'rejected']]);
				expect(scrollTo).toHaveBeenCalledTimes(1);

				await user().click(button('이전'));
				await waitFor(() => expect(bodyRows()).toHaveLength(2));
				expect(screen.getByText('1 / 2쪽')).toBeDefined();
				expect(scrollTo).toHaveBeenCalledTimes(2);

				await goNext();
				await screen.findByText(pageOf(2));
				const u = user();
				await u.click(screen.getByRole('combobox', { name: '사유' }));
				await u.click(await screen.findByRole('option', { name: '연결 없음' }));
				await waitFor(() => expect(seen.at(-1)?.get('reason')).toBe('no_connection'));
				expect(seen.at(-1)?.has('cursor')).toBe(false);
				expect(await screen.findByText('1 / 2쪽')).toBeDefined();
				expect(scrollTo).toHaveBeenLastCalledWith(0, 0);
			} finally {
				scrollTo.mockRestore();
			}
		});

		it('프로젝트를 바꾸면 1쪽으로 돌아가고 앞 프로젝트의 커서를 싣지 않는다', async () => {
			const other: URLSearchParams[] = [];
			server.use(
				http.get('/api/projects', () => HttpResponse.json({ data: [{ id: 10, user_id: 1, name: 'shop', suspended_at: null }, { id: 11, user_id: 1, name: 'blog', suspended_at: null }], next_cursor: null })),
				http.get('/api/projects/11/sources', () => HttpResponse.json({ data: [], next_cursor: null })),
				http.get('/api/projects/11/events', () => HttpResponse.json({ data: [], next_cursor: null, total: 0 })),
				http.get('/api/projects/11/rejected-requests', ({ request }) => {
					other.push(new URL(request.url).searchParams);
					return HttpResponse.json({ data: [], next_cursor: null, total: 0 });
				})
			);
			renderApp('/app/events?view=rejected');
			await screen.findByText(pageOf(1));
			await goNext();
			await screen.findByText(pageOf(2));
			const u = user();
			await u.click(screen.getByRole('combobox', { name: '프로젝트' }));
			await u.click(await screen.findByRole('option', { name: 'blog' }));
			await waitFor(() => expect(other).toHaveLength(1));
			expect(other[0]!.has('cursor')).toBe(false);
			expect(await screen.findByText('총 0건')).toBeDefined();
			expect(screen.getByText('1 / 1쪽')).toBeDefined();
		});
	});

	describe('거부된 요청 탭: 총 N건', () => {
		const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;

		it('필터 줄 오른쪽에 총 21건·1 / 2쪽. 0건이면 총 0건·1 / 1쪽·두 버튼 비활성', async () => {
			server.use(http.get('/api/projects/10/rejected-requests', () => HttpResponse.json({ data: REJECTED, next_cursor: '50', total: 21 })));
			const { unmount } = renderApp('/app/events?view=rejected');
			expect(await screen.findByText('총 21건')).toBeDefined();
			expect(screen.getByText('1 / 2쪽')).toBeDefined();
			unmount();

			server.use(http.get('/api/projects/10/rejected-requests', () => HttpResponse.json({ data: [], next_cursor: null, total: 0 })));
			renderApp('/app/events?view=rejected');
			expect(await screen.findByText('총 0건')).toBeDefined();
			expect(screen.getByText('1 / 1쪽')).toBeDefined();
			expect(button('이전').disabled).toBe(true);
			expect(button('다음').disabled).toBe(true);
		});

		it('총 건수는 1쪽을 받을 때만 바뀐다. 2쪽 동안 그대로, 1쪽에 오면 새 값, 사유를 바꾸면 그 사유의 값', async () => {
			let total = 21;
			server.use(
				http.get('/api/projects/10/rejected-requests', ({ request }) => {
					const query = new URL(request.url).searchParams;
					if (query.get('cursor') === '50') return HttpResponse.json({ data: [{ ...REJECTED[0]!, id: '49' }], next_cursor: null, total: null });
					if (query.has('reason')) return HttpResponse.json({ data: REJECTED.filter((r) => r.reason === query.get('reason')), next_cursor: null, total: 7 });
					return HttpResponse.json({ data: REJECTED, next_cursor: '50', total });
				})
			);
			renderApp('/app/events?view=rejected');
			expect(await screen.findByText('총 21건')).toBeDefined();
			const u = user();
			// (a) 2쪽 동안 그대로
			await waitFor(() => expect(button('다음').disabled).toBe(false));
			await u.click(button('다음'));
			expect(await screen.findByText('2 / 2쪽')).toBeDefined();
			await waitFor(() => expect(bodyRows()).toHaveLength(1));
			expect(screen.getByText('총 21건')).toBeDefined();
			// (b) 1쪽으로 돌아오면 다시 받은 값
			total = 31;
			await u.click(button('이전'));
			expect(await screen.findByText('총 31건')).toBeDefined();
			expect(screen.getByText('1 / 2쪽')).toBeDefined();
			// (c) 사유를 바꾸면 그 사유의 값
			await u.click(screen.getByRole('combobox', { name: '사유' }));
			await u.click(await screen.findByRole('option', { name: '서명 불일치' }));
			expect(await screen.findByText('총 7건')).toBeDefined();
			expect(screen.getByText('1 / 1쪽')).toBeDefined();
		});
	});

	describe('받은 요청 탭: 총 N건', () => {
		const firstPage = (total: number, next_cursor: string | null = null, data = EVENTS) => http.get('/api/projects/10/events', () => HttpResponse.json({ data, next_cursor, total }));
		const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;

		it.each([
			[48, '1 / 3쪽'],
			[40, '1 / 2쪽'],
			[1, '1 / 1쪽'],
		])('총 %i건이면 %s. 1쪽 응답이 오기 전에는 총 N건이 없다', async (total, pages) => {
			let open = () => undefined as void;
			const gate = new Promise<void>((resolve) => (open = resolve));
			server.use(
				http.get('/api/projects/10/events', async () => {
					await gate;
					return HttpResponse.json({ data: EVENTS, next_cursor: total > 20 ? '120' : null, total });
				})
			);
			renderApp('/app/events');
			await screen.findByText('불러오는 중');
			expect(screen.queryByText(/^총 .*건$/)).toBeNull();
			expect(screen.getByText('1 / 1쪽')).toBeDefined();
			open();
			expect(await screen.findByText(`총 ${total}건`)).toBeDefined();
			expect(screen.getByText(pages)).toBeDefined();
		});

		it('0건이면 총 0건, 1 / 1쪽, 두 버튼 모두 비활성, 빈 목록 안내', async () => {
			server.use(firstPage(0, null, []));
			renderApp('/app/events');
			expect(await screen.findByText('총 0건')).toBeDefined();
			expect(screen.getByText('1 / 1쪽')).toBeDefined();
			expect(button('이전').disabled).toBe(true);
			expect(button('다음').disabled).toBe(true);
			expect(screen.getByText('받은 이벤트가 없습니다. 소스 주소로 웹훅을 보내 보세요.')).toBeDefined();
		});

		it('M = max(ceil(total/20), 현재 쪽): total 20인데 다음 쪽이 있으면 쪽 번호를 따라간다', async () => {
			server.use(
				http.get('/api/projects/10/events', ({ request }) => {
					const cursor = new URL(request.url).searchParams.get('cursor');
					if (cursor === '120') return HttpResponse.json({ data: [{ ...EVENTS[0]!, id: '119' }], next_cursor: '119', total: null });
					if (cursor === '119') return HttpResponse.json({ data: [{ ...EVENTS[0]!, id: '118' }], next_cursor: null, total: null });
					return HttpResponse.json({ data: EVENTS, next_cursor: '120', total: 20 });
				})
			);
			renderApp('/app/events');
			expect(await screen.findByText('1 / 1쪽')).toBeDefined();
			await waitFor(() => expect(button('다음').disabled).toBe(false));
			await user().click(button('다음'));
			expect(await screen.findByText('2 / 2쪽')).toBeDefined();
			await waitFor(() => expect(button('다음').disabled).toBe(false));
			await user().click(button('다음'));
			expect(await screen.findByText('3 / 3쪽')).toBeDefined();
			expect(screen.getByText('총 20건')).toBeDefined();
		});

		it('총 건수는 1쪽을 받을 때만 바뀐다. 2쪽·리플레이 동안 그대로, 1쪽에 오거나 다시 받거나 필터를 바꾸면 새 값', async () => {
			let total = 48;
			server.use(
				http.get('/api/projects/10/events', ({ request }) => {
					const query = new URL(request.url).searchParams;
					if (query.get('cursor') === '120') return HttpResponse.json({ data: [{ ...EVENTS[0]!, id: '119' }], next_cursor: null, total: null });
					if (query.has('source_id')) return HttpResponse.json({ data: [EVENTS[0]], next_cursor: null, total: 7 });
					return HttpResponse.json({ data: EVENTS, next_cursor: '120', total });
				}),
				http.get('/api/projects/10/events/119', () => HttpResponse.json({ ...DETAIL, id: '119' })),
				http.get('/api/projects/10/events/119/body', () => new HttpResponse('{}')),
				http.post('/api/projects/10/events/119/replay', () => HttpResponse.json({ ...EVENTS[0], id: '124' }, { status: 201 })),
				http.post('/api/projects/10/events/121/replay', () => HttpResponse.json({ ...EVENTS[0], id: '125' }, { status: 201 }))
			);
			renderApp('/app/events');
			expect(await screen.findByText('총 48건')).toBeDefined();
			const u = user();
			// (a) 2쪽
			await waitFor(() => expect(button('다음').disabled).toBe(false));
			await u.click(button('다음'));
			await screen.findByText('2 / 3쪽');
			expect(screen.getByText('총 48건')).toBeDefined();
			// (b) 2쪽에서 리플레이 → 목록을 다시 받는다(2쪽은 total null)
			await waitFor(() => expect(bodyRows()).toHaveLength(1));
			await u.click(bodyRows()[0]!);
			let sheet = await screen.findByRole('dialog');
			await within(sheet).findByText('이벤트 #119');
			await u.click(within(sheet).getByRole('button', { name: '리플레이' }));
			await u.click(await screen.findByRole('button', { name: '다시 보내기' }));
			expect(await screen.findByText('새 이벤트 #124로 다시 보냈습니다.')).toBeDefined();
			expect(screen.getByText('총 48건')).toBeDefined();
			await u.click(within(sheet).getByRole('button', { name: 'Close' }));
			await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
			// (c) 1쪽으로 돌아오면 다시 받은 값
			total = 52;
			await u.click(button('이전'));
			expect(await screen.findByText('총 52건')).toBeDefined();
			// (d) 1쪽에서 리플레이로 다시 받는다
			total = 56;
			await u.click(bodyRows()[0]!);
			sheet = await screen.findByRole('dialog');
			await within(sheet).findByText('이벤트 #121');
			await u.click(within(sheet).getByRole('button', { name: '리플레이' }));
			await u.click(await screen.findByRole('button', { name: '다시 보내기' }));
			expect(await screen.findByText('총 56건')).toBeDefined();
			await u.click(within(sheet).getByRole('button', { name: 'Close' }));
			await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
			// (e) 필터를 바꾸면 그 필터의 값
			await u.click(screen.getByRole('combobox', { name: '소스' }));
			await u.click(await screen.findByRole('option', { name: '토스 결제' }));
			expect(await screen.findByText('총 7건')).toBeDefined();
			expect(screen.getByText('1 / 1쪽')).toBeDefined();
		});

		it('필터 줄 오른쪽은 불러온 행 수가 아니라 총 N건이다', async () => {
			server.use(firstPage(48, '120'));
			renderApp('/app/events');
			expect(await screen.findByText('총 48건')).toBeDefined();
			expect(bodyRows()).toHaveLength(2);
			expect(screen.queryByText('2건')).toBeNull();
		});
	});

	it('프로젝트가 없으면 안내만 보이고 이벤트 목록을 요청하지 않으며 쪽 이동도 없다', async () => {
		let asked = false;
		server.use(
			http.get('/api/projects', () => HttpResponse.json({ data: [], next_cursor: null })),
			http.get('/api/projects/:id/events', () => {
				asked = true;
				return HttpResponse.json({ data: [], next_cursor: null, total: 0 });
			})
		);
		renderApp('/app/events');
		expect(await screen.findByText('프로젝트를 먼저 만드세요.')).toBeDefined();
		expect(asked).toBe(false);
		expect(screen.queryByRole('button', { name: '다음' })).toBeNull();
	});

	it('처음에는 받은 날짜를 6일 전~오늘로 채우고 6일 전 0시~내일 0시로 조회한다. 월이 바뀌어도 맞다', async () => {
		const seen: URLSearchParams[] = [];
		server.use(
			http.get('/api/projects/10/events', ({ request }) => {
				seen.push(new URL(request.url).searchParams);
				return HttpResponse.json({ data: [], next_cursor: null, total: 0 });
			})
		);
		vi.useFakeTimers({ toFake: ['Date'] });
		try {
			vi.setSystemTime(new Date(2026, 2, 3, 12));
			renderApp('/app/events');
			await waitFor(() => expect(seen).toHaveLength(1));
			expect((screen.getByLabelText('받은 날짜 부터') as HTMLInputElement).value).toBe('2026-02-25');
			expect((screen.getByLabelText('받은 날짜 까지') as HTMLInputElement).value).toBe('2026-03-03');
			expect(seen[0]!.get('received_after')).toBe(new Date(2026, 1, 25).toISOString());
			expect(seen[0]!.get('received_before')).toBe(new Date(2026, 2, 4).toISOString());
		} finally {
			vi.useRealTimers();
		}
	});

	it('소스와 받은 날짜로 거른다. 까지는 그날 하루를 포함하고, 비우면 조건을 뺀다', async () => {
		renderApp('/app/events');
		await screen.findByText('토스 결제');
		const u = user();
		await u.click(screen.getByRole('combobox', { name: '소스' }));
		await u.click(await screen.findByRole('option', { name: '토스 결제' }));
		await waitFor(() => expect(bodyRows()).toHaveLength(1));
		expect(screen.queryByText('삭제된 소스')).toBeNull();
		// 날짜는 그날 0시(브라우저 시간)의 ISO로, 까지는 다음 날 0시로 바뀌어 요청에 실린다
		const seen: URLSearchParams[] = [];
		server.use(
			http.get('/api/projects/10/events', ({ request }) => {
				seen.push(new URL(request.url).searchParams);
				return HttpResponse.json({ data: [], next_cursor: null, total: 0 });
			})
		);
		fireEvent.change(screen.getByLabelText('받은 날짜 부터'), { target: { value: '2026-10-15' } });
		await waitFor(() => expect(seen.at(-1)?.get('received_after')).toBe(new Date(2026, 9, 15).toISOString()));
		fireEvent.change(screen.getByLabelText('받은 날짜 까지'), { target: { value: '2026-10-15' } });
		await waitFor(() => expect(seen.at(-1)?.get('received_before')).toBe(new Date(2026, 9, 16).toISOString()));
		fireEvent.change(screen.getByLabelText('받은 날짜 까지'), { target: { value: '' } });
		await waitFor(() => expect(seen.at(-1)?.has('received_before')).toBe(false));
		expect(seen.at(-1)?.get('received_after')).toBe(new Date(2026, 9, 15).toISOString());
	});

	it('행을 누르면 상세(전달·헤더·본문)가 열리고 URL에 id가 남는다. 리플레이는 확인 뒤 보낸다', async () => {
		renderApp('/app/events');
		const u = user();
		await u.click(await screen.findByText('/orders/42?v=2'));
		const sheet = await screen.findByRole('dialog');
		expect(await within(sheet).findByText('이벤트 #121')).toBeDefined();
		expect(within(sheet).getByText('재시도 대기')).toBeDefined();
		expect(within(sheet).getByText('취소')).toBeDefined();
		expect(within(sheet).getByText('삭제된 목적지')).toBeDefined();
		expect(within(sheet).getByRole('link', { name: '전달 화면에서 보기' }).getAttribute('href')).toBe('/app/deliveries?event_id=121');

		await u.click(within(sheet).getByRole('tab', { name: '헤더' }));
		expect(await within(sheet).findByText(/x-toss-event: PAYMENT/)).toBeDefined();
		await u.click(within(sheet).getByRole('tab', { name: '본문' }));
		expect(await within(sheet).findByText('{"order":42}')).toBeDefined();

		await u.click(within(sheet).getByRole('button', { name: '리플레이' }));
		await u.click(await screen.findByRole('button', { name: '다시 보내기' }));
		expect(await screen.findByText('새 이벤트 #122로 다시 보냈습니다.')).toBeDefined();
	});

	it('URL에 id가 있으면 바로 상세가 열린다. 상세 조회가 실패하면 오류를 보여준다', async () => {
		server.use(http.get('/api/projects/10/events/121', () => HttpResponse.json({ code: 'event_not_found', message: '이벤트가 없습니다.' }, { status: 404 })));
		renderApp('/app/events?id=121');
		expect(await screen.findByText('이벤트가 없습니다.')).toBeDefined();
	});

	it('프로젝트가 없으면 안내만 보여준다', async () => {
		server.use(http.get('/api/projects', () => HttpResponse.json({ data: [], next_cursor: null })));
		renderApp('/app/events');
		expect(await screen.findByText('프로젝트를 먼저 만드세요.')).toBeDefined();
	});

	it('리플레이가 실패하면 백엔드 메시지를 보여준다. 본문이 비면 (비어 있음)', async () => {
		server.use(
			http.post('/api/projects/10/events/121/replay', () => HttpResponse.json({ code: 'no_connection', message: '연결된 목적지가 없습니다.' }, { status: 409 })),
			http.get('/api/projects/10/events/121/body', () => new HttpResponse(''))
		);
		renderApp('/app/events?id=121');
		const u = user();
		const sheet = await screen.findByRole('dialog');
		await within(sheet).findByText('이벤트 #121');
		await u.click(within(sheet).getByRole('tab', { name: '본문' }));
		expect(await within(sheet).findByText('(비어 있음)')).toBeDefined();
		await u.click(within(sheet).getByRole('button', { name: '리플레이' }));
		await u.click(await screen.findByRole('button', { name: '다시 보내기' }));
		expect(await screen.findByText('연결된 목적지가 없습니다.')).toBeDefined();
	});

	it('소스 목록에 없는 소스 id는 #id로, 닫기를 누르면 상세가 닫힌다', async () => {
		server.use(http.get('/api/projects/10/events', () => HttpResponse.json({ data: [{ ...EVENTS[0], source_id: 99 }], next_cursor: null, total: 1 })));
		renderApp('/app/events?id=121');
		expect(await screen.findByText('#99')).toBeDefined();
		const sheet = await screen.findByRole('dialog');
		await user().click(within(sheet).getByRole('button', { name: 'Close' }));
		await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
	});

	it('거부된 요청 탭: 사유를 한국어로, 헤더를 누르면 펼친다. 사유로 거른다. URL에 view가 남는다', async () => {
		renderApp('/app/events');
		await screen.findByText('토스 결제');
		const u = user();
		await u.click(screen.getByRole('tab', { name: '거부된 요청' }));
		expect(await screen.findByText('서명 불일치')).toBeDefined();
		expect(screen.getByText('연결 없음')).toBeDefined();
		await u.click(screen.getAllByRole('button', { name: '헤더' })[0]!);
		expect(await screen.findByText(/x-signature: bad/)).toBeDefined();

		await u.click(screen.getByRole('combobox', { name: '사유' }));
		await u.click(await screen.findByRole('option', { name: '연결 없음' }));
		// 드롭다운 항목에도 같은 글자가 남아 있어 표의 칸만 본다
		await waitFor(() => expect(screen.queryByRole('cell', { name: '서명 불일치' })).toBeNull());

		await u.click(screen.getByRole('tab', { name: '받은 요청' }));
		expect(await screen.findByText('/orders/42?v=2')).toBeDefined();
	});

	it('거부된 요청: 보존 기간이 지난 것은 구분선 아래에 두고 헤더 버튼을 없앤다', async () => {
		server.use(http.get('/api/projects/10/rejected-requests', () => HttpResponse.json({ data: [REJECTED[0]!, { ...REJECTED[1]!, headers: {}, expired: true }], next_cursor: null, total: 2 })));
		renderApp('/app/events?view=rejected');
		expect(await screen.findByRole('cell', { name: '보관 기간이 지난 요청 · 헤더를 볼 수 없습니다' })).toBeDefined();
		expect(screen.getAllByRole('button', { name: '헤더' })).toHaveLength(1);
		const rows = bodyRows();
		expect(within(rows[1]!).getByRole('cell', { name: '보관 기간이 지난 요청 · 헤더를 볼 수 없습니다' })).toBeDefined();
		expect(within(rows[2]!).queryByRole('button', { name: '헤더' })).toBeNull();
	});

	it('전달이 없으면 안내 행, 응답 코드가 없으면 오류 문자열을 보여준다', async () => {
		server.use(http.get('/api/projects/10/events/121', () => HttpResponse.json({ ...EVENTS[0], deliveries: [] })));
		renderApp('/app/events?id=121');
		expect(await screen.findByText('전달이 없습니다')).toBeDefined();
		server.use(http.get('/api/projects/10/events/121', () => HttpResponse.json({ ...EVENTS[0], deliveries: [{ ...DETAIL.deliveries[0], last_status_code: null, last_error: 'ECONNREFUSED', next_attempt_at: null }] })));
		renderApp('/app/events?id=121');
		expect(await screen.findByText('ECONNREFUSED')).toBeDefined();
	});

	it('거부된 요청: 헤더가 없으면 (헤더 없음), 모든 사유로 되돌리면 필터를 뺀다', async () => {
		renderApp('/app/events?view=rejected');
		await screen.findByText('서명 불일치');
		const u = user();
		await u.click(screen.getAllByRole('button', { name: '헤더' })[1]!);
		expect(await screen.findByText('(헤더 없음)')).toBeDefined();
		await u.click(screen.getByRole('combobox', { name: '사유' }));
		await u.click(await screen.findByRole('option', { name: '연결 없음' }));
		await waitFor(() => expect(screen.queryByRole('cell', { name: '서명 불일치' })).toBeNull());
		await u.click(screen.getByRole('combobox', { name: '사유' }));
		await u.click(await screen.findByRole('option', { name: '모든 사유' }));
		expect(await screen.findByRole('cell', { name: '서명 불일치' })).toBeDefined();
	});

	it('URL에 view=rejected면 거부된 요청 탭으로 연다', async () => {
		renderApp('/app/events?view=rejected');
		expect(await screen.findByText('서명 불일치')).toBeDefined();
	});

	it('헤더 값이 여러 개면 쉼표로 잇고, 소스가 없는 이벤트는 삭제된 소스로 보여준다', async () => {
		server.use(http.get('/api/projects/10/events/121', () => HttpResponse.json({ ...DETAIL, source_id: null, headers: { 'x-multi': ['a', 'b'] } })));
		renderApp('/app/events?id=121');
		const sheet = await screen.findByRole('dialog');
		await within(sheet).findByText('이벤트 #121');
		expect(within(sheet).getByText('삭제된 소스')).toBeDefined();
		await user().click(within(sheet).getByRole('tab', { name: '헤더' }));
		expect(await within(sheet).findByText('x-multi: a, b')).toBeDefined();
	});

});
