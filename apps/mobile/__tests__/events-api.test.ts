import { http, HttpResponse } from 'msw';
import { errorMessage } from '@/shared/api/client';
import { getEvent, getEventBody, listEvents, replayEvent } from '@/features/events/api';
import { listRejected, REASON_LABEL } from '@/features/events/rejected-api';
import { listSources } from '@/features/sources/api';
import { server, url } from '../test/server';

// 요청 경로·쿼리를 기록한다
function capture() {
	const seen: string[] = [];
	server.use(
		http.all(url('/projects/*'), ({ request }) => {
			const u = new URL(request.url);
			seen.push(`${request.method} ${u.pathname}${u.search}`);
			if (u.pathname.endsWith('/body')) return new HttpResponse('{"a":1}', { headers: { 'content-type': 'application/json' } });
			if (u.pathname.endsWith('/replay')) return HttpResponse.json({ id: '555' });
			if (u.pathname.endsWith('/events/101')) return HttpResponse.json({ id: '101', deliveries: [] });
			return HttpResponse.json({ data: [{ id: 'x' }], next_cursor: null, total: 1 });
		}),
	);
	return seen;
}

describe('이벤트 화면 API', () => {
	it('백엔드 쿼리 이름과 경로 그대로 요청한다', async () => {
		const seen = capture();
		expect(await listEvents(1, { source_id: 3, received_after: 'A', received_before: 'B', cursor: '9' }, 20)).toEqual({ data: [{ id: 'x' }], next_cursor: null, total: 1 });
		expect(await getEvent(1, '101')).toEqual({ id: '101', deliveries: [] });
		const body = await getEventBody(1, '101');
		expect(body).toBe('{"a":1}');
		expect(typeof body).toBe('string');
		expect(await replayEvent(1, '101')).toEqual({ id: '555' });
		expect(await listSources(1)).toEqual([{ id: 'x' }]);
		await listRejected(1, { reason: 'no_connection', source_id: 3 }, 20);
		expect(seen).toEqual([
			'GET /projects/1/events?limit=20&source_id=3&received_after=A&received_before=B&cursor=9',
			'GET /projects/1/events/101',
			'GET /projects/1/events/101/body',
			'POST /projects/1/events/101/replay',
			'GET /projects/1/sources?limit=200',
			'GET /projects/1/rejected-requests?limit=20&reason=no_connection&source_id=3',
		]);
	});

	it('거부 사유 한글은 웹과 같은 7개', () => {
		expect(REASON_LABEL).toEqual({
			payload_too_large: '본문이 너무 큼',
			project_suspended: '정지된 프로젝트',
			no_connection: '연결 없음',
			signature_missing: '서명 없음',
			signature_mismatch: '서명 불일치',
			timestamp_out_of_range: '서명 시각 초과',
			usage_exceeded: '사용량 초과',
		});
	});
});

describe('본문 요청 오류', () => {
	it('오류 본문이 JSON이면 message를, 아니면 기본 문구를 쓴다', async () => {
		server.use(http.get(url('/projects/1/events/1/body'), () => HttpResponse.json({ code: 'x', message: '본문 없음' }, { status: 404 })));
		await expect(getEventBody(1, '1').catch(errorMessage)).resolves.toBe('본문 없음');
		server.use(http.get(url('/projects/1/events/1/body'), () => new HttpResponse('bad gateway', { status: 502 })));
		await expect(getEventBody(1, '1').catch(errorMessage)).resolves.toBe('요청에 실패했습니다.');
	});
});
