import { http, HttpResponse } from 'msw';
import { bulkRetry, cancelDelivery, getDelivery, listDeliveries, retryDelivery, TRIGGER_LABEL } from '@/features/deliveries/api';
import { listDestinations } from '@/features/destinations/api';
import { server, url } from '../test/server';

describe('전달 화면 API', () => {
	it('백엔드 쿼리·본문 이름과 경로 그대로 요청한다', async () => {
		const seen: string[] = [];
		const bodies: unknown[] = [];
		server.use(
			http.all(url('/projects/*'), async ({ request }) => {
				const u = new URL(request.url);
				seen.push(`${request.method} ${u.pathname}${u.search}`);
				if (request.method === 'POST' && u.pathname.endsWith('/deliveries/retry')) {
					bodies.push(await request.json());
					return HttpResponse.json({ count: 3 });
				}
				if (u.pathname.endsWith('/destinations')) return HttpResponse.json({ data: [{ id: 7, project_id: 1, name: 'hook-a' }], next_cursor: null });
				if (u.pathname.endsWith('/deliveries')) return HttpResponse.json({ data: [{ id: '1' }], next_cursor: null, total: 1 });
				return HttpResponse.json({ id: '9001' });
			}),
		);
		expect(await listDeliveries(1, { status: 'dead', destination_id: 7, event_id: '101', cursor: '9' }, 20)).toEqual({ data: [{ id: '1' }], next_cursor: null, total: 1 });
		expect(await getDelivery(1, '9001')).toEqual({ id: '9001' });
		expect(await retryDelivery(1, '9001')).toEqual({ id: '9001' });
		expect(await cancelDelivery(1, '9001')).toEqual({ id: '9001' });
		expect(await bulkRetry(1, { status: 'held', destination_id: 7 })).toEqual({ count: 3 });
		expect(await listDestinations(1)).toEqual([{ id: 7, project_id: 1, name: 'hook-a' }]);
		expect(seen).toEqual([
			'GET /projects/1/deliveries?limit=20&status=dead&destination_id=7&event_id=101&cursor=9',
			'GET /projects/1/deliveries/9001',
			'POST /projects/1/deliveries/9001/retry',
			'POST /projects/1/deliveries/9001/cancel',
			'POST /projects/1/deliveries/retry',
			'GET /projects/1/destinations?limit=200',
		]);
		expect(bodies).toEqual([{ status: 'held', destination_id: 7 }]);
	});

	it('시도 계기 이름 5개', () => {
		expect(TRIGGER_LABEL).toEqual({ initial: '첫 전달', automatic: '자동 재시도', manual: '수동 재시도', bulk_retry: '일괄 재시도', unpause: '재개' });
	});
});
