import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { setToken } from '@/auth/token';
import { DELIVERY_DETAIL, DETAIL, server } from '@/test/msw';
import { currentSearch, renderApp } from '@/test/render';

const user = () => userEvent.setup();
const bodyRows = () => screen.getAllByRole('row').slice(1);
// 페이저의 "N / M쪽". M은 총 건수에 따라 달라 쪽 번호만 본다
const pageOf = (n: number) => new RegExp(`^${n} / \\d+쪽$`);

describe('DeliveriesPage', () => {
	beforeEach(() => {
		localStorage.clear();
		setToken('jwt');
	});

	it('전달을 최근 것부터 표로 보여준다. 목적지 이름·이벤트·상태·시도', async () => {
		renderApp('/app/deliveries');
		expect(await screen.findByText('고객 서버')).toBeDefined();
		const rows = bodyRows();
		expect(rows).toHaveLength(2);
		expect(within(rows[0]!).getByText('#121')).toBeDefined();
		expect(within(rows[0]!).getByText('재시도 대기')).toBeDefined();
		expect(within(rows[0]!).getByText('503')).toBeDefined();
		expect(within(rows[1]!).getByText('삭제된 목적지')).toBeDefined();
		expect(within(rows[1]!).getByText('취소')).toBeDefined();
		expect(screen.queryByRole('button', { name: '더 보기' })).toBeNull();
		expect(screen.getByRole('button', { name: '다음' })).toBeDefined();
		expect(screen.getByText(pageOf(1))).toBeDefined();
	});

	it('보존 기간이 지난 전달은 구분선 아래에 상태·응답을 그대로 두고, 눌러도 상세가 열리지 않는다', async () => {
		const [fresh, old] = DETAIL.deliveries;
		server.use(http.get('/api/projects/10/deliveries', () => HttpResponse.json({ data: [{ ...fresh!, expired: false }, { ...old!, status: 'dead', last_status_code: 500, expired: true }], next_cursor: null, total: 2 })));
		renderApp('/app/deliveries');
		expect(await screen.findByRole('cell', { name: '보관 기간이 지난 전달 · 상세를 열 수 없습니다' })).toBeDefined();
		const rows = bodyRows();
		expect(within(rows[1]!).getByRole('cell', { name: '보관 기간이 지난 전달 · 상세를 열 수 없습니다' })).toBeDefined();
		expect(within(rows[2]!).getByText('실패')).toBeDefined();
		expect(within(rows[2]!).getByRole('cell', { name: '500' })).toBeDefined();
		await user().click(within(rows[2]!).getByRole('cell', { name: '500' }));
		expect(currentSearch().has('id')).toBe(false);
		expect(screen.queryByRole('dialog')).toBeNull();
	});

	it('일괄 재시도 창은 보관 기간이 지난 전달이 빠진다고 알린다', async () => {
		renderApp('/app/deliveries');
		await screen.findByText('고객 서버');
		await user().click(screen.getByRole('button', { name: '일괄 재시도' }));
		expect(await screen.findByText(/보관 기간이 지난 전달은 빠집니다/)).toBeDefined();
	});

	it('상태와 목적지로 거른다', async () => {
		renderApp('/app/deliveries');
		await screen.findByText('고객 서버');
		const u = user();
		await u.click(screen.getByRole('combobox', { name: '상태' }));
		await u.click(await screen.findByRole('option', { name: '재시도 대기' }));
		await waitFor(() => expect(bodyRows()).toHaveLength(1));
		await u.click(screen.getByRole('combobox', { name: '상태' }));
		await u.click(await screen.findByRole('option', { name: '모든 상태' }));
		await waitFor(() => expect(bodyRows()).toHaveLength(2));
		await u.click(screen.getByRole('combobox', { name: '목적지' }));
		await u.click(await screen.findByRole('option', { name: '고객 서버' }));
		await waitFor(() => expect(bodyRows()).toHaveLength(1));
		expect(screen.queryByRole('cell', { name: '삭제된 목적지' })).toBeNull();
	});

	it('?event_id=가 있으면 그 이벤트의 전달만 요청하고, 칩을 누르면 푼다', async () => {
		const seen: (string | null)[] = [];
		server.use(
			http.get('/api/projects/10/deliveries', ({ request }) => {
				seen.push(new URL(request.url).searchParams.get('event_id'));
				return HttpResponse.json({ data: [], next_cursor: null, total: 0 });
			})
		);
		renderApp('/app/deliveries?event_id=121');
		const chip = await screen.findByRole('button', { name: /이벤트 #121의 전달만/ });
		await waitFor(() => expect(seen).toContain('121'));
		await user().click(chip);
		await waitFor(() => expect(seen.at(-1)).toBeNull());
	});

	it('행을 누르면 시도 기록이 열린다. 계기는 한국어, 응답 본문은 펼쳐 본다. 이벤트 링크', async () => {
		renderApp('/app/deliveries');
		const u = user();
		await u.click(await screen.findByText('고객 서버'));
		const sheet = await screen.findByRole('dialog');
		expect(await within(sheet).findByText('전달 #900')).toBeDefined();
		expect(within(sheet).getByText('첫 전달')).toBeDefined();
		expect(within(sheet).getByText('자동 재시도')).toBeDefined();
		expect(within(sheet).getByText('ECONNREFUSED')).toBeDefined();
		expect(within(sheet).getByRole('link', { name: '#121' }).getAttribute('href')).toBe('/app/events?id=121');
		await u.click(within(sheet).getByRole('button', { name: '본문' }));
		expect(await within(sheet).findByText('upstream down')).toBeDefined();
	});

	it('다시 보내기와 취소(확인 뒤)는 결과를 알려준다', async () => {
		renderApp('/app/deliveries?id=900');
		const u = user();
		const sheet = await screen.findByRole('dialog');
		await within(sheet).findByText('전달 #900');
		await u.click(within(sheet).getByRole('button', { name: '다시 보내기' }));
		expect(await screen.findByText('다시 보냅니다. 시도 기록에 이어집니다.')).toBeDefined();
		await u.click(within(sheet).getByRole('button', { name: '취소' }));
		await u.click(await screen.findByRole('button', { name: '취소하기' }));
		expect(await screen.findByText('취소했습니다. 더 보내지 않습니다.')).toBeDefined();
	});

	it('끝난 것은 취소가 막힌다. 409는 메시지로', async () => {
		server.use(
			http.get('/api/projects/10/deliveries/900', () => HttpResponse.json({ ...DELIVERY_DETAIL, status: 'succeeded' })),
			http.post('/api/projects/10/deliveries/900/retry', () => HttpResponse.json({ code: 'delivery_pending', message: '처리 중입니다.' }, { status: 409 }))
		);
		renderApp('/app/deliveries?id=900');
		const sheet = await screen.findByRole('dialog');
		await within(sheet).findByText('전달 #900');
		expect(within(sheet).getByRole('button', { name: '취소' }).hasAttribute('disabled')).toBe(true);
		await user().click(within(sheet).getByRole('button', { name: '다시 보내기' }));
		expect(await screen.findByText('처리 중입니다.')).toBeDefined();
	});

	it('처리 중(pending)이면 다시 보내기가 막히고, 시도가 없으면 안내 행', async () => {
		server.use(http.get('/api/projects/10/deliveries/900', () => HttpResponse.json({ ...DELIVERY_DETAIL, status: 'pending', attempts: [] })));
		renderApp('/app/deliveries?id=900');
		const sheet = await screen.findByRole('dialog');
		expect(await within(sheet).findByText('아직 보내지 않았습니다')).toBeDefined();
		expect(within(sheet).getByRole('button', { name: '다시 보내기' }).hasAttribute('disabled')).toBe(true);
	});

	it('상세 조회가 실패하면 오류를 보여준다', async () => {
		server.use(http.get('/api/projects/10/deliveries/900', () => HttpResponse.json({ code: 'delivery_not_found', message: '전달이 없습니다.' }, { status: 404 })));
		renderApp('/app/deliveries?id=900');
		expect(await screen.findByText('전달이 없습니다.')).toBeDefined();
	});

	it('일괄 재시도: 상태를 고르고 보내면 돌린 수를 알려준다', async () => {
		renderApp('/app/deliveries');
		await screen.findByText('고객 서버');
		const u = user();
		await u.click(screen.getByRole('button', { name: '일괄 재시도' }));
		const dialog = await screen.findByRole('dialog');
		await u.click(within(dialog).getByRole('combobox', { name: '되돌릴 상태' }));
		await u.click(await screen.findByRole('option', { name: '취소' }));
		await u.click(within(dialog).getByRole('button', { name: '다시 보내기' }));
		expect(await screen.findByText('10건을 다시 보냅니다.')).toBeDefined();
		await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
	});

	it('프로젝트가 없으면 안내만 보여준다. 쪽 이동도 없다', async () => {
		server.use(http.get('/api/projects', () => HttpResponse.json({ data: [], next_cursor: null })));
		renderApp('/app/deliveries');
		expect(await screen.findByText('프로젝트를 먼저 만드세요.')).toBeDefined();
		expect(screen.queryByRole('button', { name: '다음' })).toBeNull();
	});

	describe('한 쪽씩', () => {
		// 1쪽 900·901(next '901', total 52), cursor=901이면 899 하나·끝. 받은 쿼리를 기록한다
		const seen: URLSearchParams[] = [];
		const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;
		const goNext = async () => {
			await waitFor(() => expect(button('다음').disabled).toBe(false));
			await user().click(button('다음'));
		};
		beforeEach(() => {
			seen.length = 0;
			server.use(
				http.get('/api/projects/10/deliveries', ({ request }) => {
					const query = new URL(request.url).searchParams;
					seen.push(query);
					if (query.get('cursor') === '901') return HttpResponse.json({ data: [{ ...DETAIL.deliveries[0]!, id: '899' }], next_cursor: null, total: null });
					return HttpResponse.json({ data: DETAIL.deliveries, next_cursor: '901', total: 22 });
				})
			);
		});

		it('다음은 cursor=901 한 요청만, 그 쪽 행만. URL에 쪽 파라미터 없음. 이전은 1쪽, 상태를 바꾸면 1쪽. 이동마다 맨 위로', async () => {
			const scrollTo = vi.spyOn(window, 'scrollTo');
			try {
				renderApp('/app/deliveries');
				expect(await screen.findByText('1 / 2쪽')).toBeDefined();
				expect(screen.queryByRole('button', { name: '더 보기' })).toBeNull();
				await waitFor(() => expect(bodyRows()).toHaveLength(2));
				expect(seen.every((q) => q.get('limit') === '20')).toBe(true);
				const before = seen.length;
				await goNext();
				expect(await screen.findByText('2 / 2쪽')).toBeDefined();
				await waitFor(() => expect(bodyRows()).toHaveLength(1));
				expect(seen.slice(before).map((q) => q.get('cursor'))).toEqual(['901']);
				expect([...currentSearch().keys()]).toEqual([]);
				expect(scrollTo).toHaveBeenCalledTimes(1);

				await user().click(button('이전'));
				await waitFor(() => expect(bodyRows()).toHaveLength(2));
				expect(screen.getByText('1 / 2쪽')).toBeDefined();
				expect(scrollTo).toHaveBeenCalledTimes(2);

				await goNext();
				await screen.findByText(pageOf(2));
				const u = user();
				await u.click(screen.getByRole('combobox', { name: '상태' }));
				await u.click(await screen.findByRole('option', { name: '재시도 대기' }));
				await waitFor(() => expect(seen.at(-1)?.get('status')).toBe('failed'));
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
				http.get('/api/projects/11/destinations', () => HttpResponse.json({ data: [], next_cursor: null })),
				http.get('/api/projects/11/deliveries', ({ request }) => {
					other.push(new URL(request.url).searchParams);
					return HttpResponse.json({ data: [], next_cursor: null, total: 0 });
				})
			);
			renderApp('/app/deliveries');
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

		it('다시 보내기·일괄 재시도 뒤에는 현재 쪽만 다시 받고 쪽이 그대로다', async () => {
			server.use(
				http.get('/api/projects/10/deliveries/899', () => HttpResponse.json({ ...DELIVERY_DETAIL, id: '899' })),
				http.post('/api/projects/10/deliveries/899/retry', () => HttpResponse.json({ ...DETAIL.deliveries[0], id: '899', status: 'pending' }))
			);
			renderApp('/app/deliveries');
			await screen.findByText(pageOf(1));
			await goNext();
			await waitFor(() => expect(bodyRows()).toHaveLength(1));
			const u = user();
			await u.click(bodyRows()[0]!);
			const sheet = await screen.findByRole('dialog');
			await within(sheet).findByText('전달 #899');
			let before = seen.length;
			await u.click(within(sheet).getByRole('button', { name: '다시 보내기' }));
			await waitFor(() => expect(seen.length).toBeGreaterThan(before));
			expect(seen.slice(before).map((q) => q.get('cursor'))).toEqual(['901']);
			expect(screen.getByText('2 / 2쪽')).toBeDefined();
			await u.click(within(sheet).getByRole('button', { name: 'Close' }));
			await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

			before = seen.length;
			await u.click(screen.getByRole('button', { name: '일괄 재시도' }));
			const dialog = await screen.findByRole('dialog');
			await u.click(within(dialog).getByRole('button', { name: '다시 보내기' }));
			expect((await screen.findAllByText('10건을 다시 보냅니다.')).length).toBeGreaterThan(0);
			await waitFor(() => expect(seen.length).toBeGreaterThan(before));
			expect(seen.slice(before).map((q) => q.get('cursor'))).toEqual(['901']);
			expect(screen.getByText('2 / 2쪽')).toBeDefined();
		});

		it('?event_id=로 열면 첫 요청에 event_id만, 2쪽에서 칩을 풀면 event_id·cursor 없이 1쪽', async () => {
			renderApp('/app/deliveries?event_id=121');
			await screen.findByText(pageOf(1));
			expect(seen[0]!.get('event_id')).toBe('121');
			expect(seen[0]!.has('cursor')).toBe(false);
			await goNext();
			await screen.findByText(pageOf(2));
			expect(seen.at(-1)?.get('event_id')).toBe('121');
			await user().click(screen.getByRole('button', { name: /이벤트 #121의 전달만/ }));
			await waitFor(() => expect(seen.at(-1)?.has('event_id')).toBe(false));
			expect(seen.at(-1)?.has('cursor')).toBe(false);
			expect(await screen.findByText('1 / 2쪽')).toBeDefined();
		});
	});

	it('취소가 실패하면 메시지, 일괄 재시도는 목적지·기간을 같이 보내고 실패도 메시지', async () => {
		const bodies: unknown[] = [];
		server.use(
			http.post('/api/projects/10/deliveries/900/cancel', () => HttpResponse.json({ code: 'delivery_closed', message: '이미 끝났습니다.' }, { status: 409 })),
			http.post('/api/projects/10/deliveries/retry', async ({ request }) => {
				bodies.push(await request.json());
				return HttpResponse.json({ code: 'validation_failed', message: '기간이 올바르지 않습니다.' }, { status: 400 });
			})
		);
		renderApp('/app/deliveries?id=900');
		const u = user();
		const sheet = await screen.findByRole('dialog');
		await within(sheet).findByText('전달 #900');
		await u.click(within(sheet).getByRole('button', { name: '취소' }));
		await u.click(await screen.findByRole('button', { name: '취소하기' }));
		expect(await screen.findByText('이미 끝났습니다.')).toBeDefined();
		await u.click(within(sheet).getByRole('button', { name: 'Close' }));
		await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

		await u.click(screen.getByRole('button', { name: '일괄 재시도' }));
		const dialog = await screen.findByRole('dialog');
		await u.click(within(dialog).getByRole('combobox', { name: '목적지' }));
		await u.click(await screen.findByRole('option', { name: '고객 서버' }));
		await u.type(within(dialog).getByLabelText('만든 시각 부터'), '2026-10-01T00:00');
		await u.type(within(dialog).getByLabelText('만든 시각 까지'), '2026-10-31T00:00');
		await u.click(within(dialog).getByRole('button', { name: '다시 보내기' }));
		expect(await screen.findByText('기간이 올바르지 않습니다.')).toBeDefined();
		expect(bodies[0]).toEqual({ status: 'dead', destination_id: 3, created_after: new Date('2026-10-01T00:00').toISOString(), created_before: new Date('2026-10-31T00:00').toISOString() });
	});

	describe('총 N건', () => {
		const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;
		const bulkRetry = async () => {
			const u = user();
			await u.click(screen.getByRole('button', { name: '일괄 재시도' }));
			const dialog = await screen.findByRole('dialog');
			await u.click(within(dialog).getByRole('button', { name: '다시 보내기' }));
			await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
		};

		it('필터 줄 오른쪽은 불러온 행 수가 아니라 총 22건·1 / 2쪽. 0건이면 총 0건·1 / 1쪽·두 버튼 비활성', async () => {
			server.use(http.get('/api/projects/10/deliveries', () => HttpResponse.json({ data: DETAIL.deliveries, next_cursor: '901', total: 22 })));
			const { unmount } = renderApp('/app/deliveries');
			expect(await screen.findByText('총 22건')).toBeDefined();
			expect(screen.getByText('1 / 2쪽')).toBeDefined();
			expect(bodyRows()).toHaveLength(2);
			expect(screen.queryByText('2건')).toBeNull();
			unmount();

			server.use(http.get('/api/projects/10/deliveries', () => HttpResponse.json({ data: [], next_cursor: null, total: 0 })));
			renderApp('/app/deliveries');
			expect(await screen.findByText('총 0건')).toBeDefined();
			expect(screen.getByText('1 / 1쪽')).toBeDefined();
			expect(button('이전').disabled).toBe(true);
			expect(button('다음').disabled).toBe(true);
		});

		it('총 건수는 1쪽을 받을 때만 바뀐다. 2쪽에서 다시 받아도 그대로, 1쪽에 오거나 1쪽을 다시 받거나 상태를 바꾸면 새 값', async () => {
			let total = 22;
			let secondPage = 0;
			server.use(
				http.get('/api/projects/10/deliveries', ({ request }) => {
					const query = new URL(request.url).searchParams;
					if (query.get('cursor') === '901') {
						secondPage += 1;
						return HttpResponse.json({ data: [{ ...DETAIL.deliveries[0]!, id: '899' }], next_cursor: null, total: null });
					}
					if (query.has('status')) return HttpResponse.json({ data: DETAIL.deliveries.filter((d) => d.status === query.get('status')), next_cursor: null, total: 5 });
					return HttpResponse.json({ data: DETAIL.deliveries, next_cursor: '901', total });
				}),
				http.get('/api/projects/10/deliveries/899', () => HttpResponse.json({ ...DELIVERY_DETAIL, id: '899' })),
				http.post('/api/projects/10/deliveries/899/retry', () => HttpResponse.json({ ...DETAIL.deliveries[0], id: '899', status: 'pending' }))
			);
			renderApp('/app/deliveries');
			expect(await screen.findByText('총 22건')).toBeDefined();
			const u = user();
			// (a) 2쪽 동안 그대로
			await waitFor(() => expect(button('다음').disabled).toBe(false));
			await u.click(button('다음'));
			expect(await screen.findByText('2 / 2쪽')).toBeDefined();
			await waitFor(() => expect(bodyRows()).toHaveLength(1));
			expect(screen.getByText('총 22건')).toBeDefined();
			// (b) 1쪽 값을 99로 바꾸고 2쪽에서 두 번 다시 받는다. 2쪽 응답은 total null이라 그대로
			total = 39;
			const before = secondPage;
			await u.click(bodyRows()[0]!);
			const sheet = await screen.findByRole('dialog');
			await within(sheet).findByText('전달 #899');
			await u.click(within(sheet).getByRole('button', { name: '다시 보내기' }));
			await u.click(within(sheet).getByRole('button', { name: 'Close' }));
			await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
			await bulkRetry();
			await waitFor(() => expect(secondPage).toBeGreaterThanOrEqual(before + 2));
			expect(screen.getByText('총 22건')).toBeDefined();
			expect(screen.getByText('2 / 2쪽')).toBeDefined();
			expect(screen.queryByText('총 39건')).toBeNull();
			// (c) 1쪽으로 돌아오면 다시 받은 값
			total = 32;
			await u.click(button('이전'));
			expect(await screen.findByText('총 32건')).toBeDefined();
			expect(screen.getByText('1 / 2쪽')).toBeDefined();
			// (d) 1쪽에서 일괄 재시도로 다시 받는다
			total = 38;
			await bulkRetry();
			expect(await screen.findByText('총 38건')).toBeDefined();
			expect(screen.getByText('1 / 2쪽')).toBeDefined();
			// (e) 상태를 바꾸면 그 상태의 값
			await u.click(screen.getByRole('combobox', { name: '상태' }));
			await u.click(await screen.findByRole('option', { name: '재시도 대기' }));
			expect(await screen.findByText('총 5건')).toBeDefined();
			expect(screen.getByText('1 / 1쪽')).toBeDefined();
		});
	});

});
