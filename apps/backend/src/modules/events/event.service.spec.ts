import { ConflictException, ForbiddenException, GoneException, HttpException, Logger, NotFoundException } from '@nestjs/common';
import type { Plan } from '@prisma/client';
import type { DeliveryQueue, QueuedDelivery } from '@/modules/deliveries/ports/delivery.queue';
import type { IngressCounters } from '@/modules/ingress/ports/ingress.counters';
import { EventService } from './event.service';
import type { EventFilter, EventRepository, NewReplay, ReplaySource } from './ports/event.repository';

const PROJECT = 10;
const NOW = new Date('2026-10-07T03:00:00Z');
const BODY = Buffer.from('{"order":1}');

const row = {
	id: 120n,
	project_id: PROJECT,
	source_id: 7,
	idempotency_key: 'id:abc',
	method: 'PUT',
	path: '/orders/7',
	query: 'x=1',
	source_ip: '203.0.113.7',
	verified: true,
	headers: { 'content-type': 'application/json' },
	content_type: 'application/json',
	size: BODY.length,
	received_at: new Date('2026-10-06T00:00:00Z'),
};
// adapter가 복호화해 준 평문 event
const original: ReplaySource['event'] = { ...row, body: BODY };

// port를 in-memory fake로 둔다
class FakeEvents implements EventRepository {
	rows = [row, { ...row, id: 119n, source_id: null }];
	replay: ReplaySource | null = { event: original, source: { id: 7, connections: [{ id: 1, destination_id: 3, paused: false }] }, project: { user_id: 1, plan: 'pro', suspended: false } };
	stored: NewReplay | null = null;
	counted: [number, EventFilter][] = [];
	plan: Plan = 'pro';
	expiredBefore: Date | null = null;

	list(projectId: number, filter: EventFilter, cursor: bigint | null, take: number, expiredBefore: Date) {
		this.expiredBefore = expiredBefore;
		return Promise.resolve(
			this.matching(projectId, filter)
				.filter((e) => cursor === null || e.id < cursor)
				.slice(0, take)
				.map((e) => ({ ...e, expired: e.received_at < expiredBefore })),
		);
	}
	findPlan() {
		return Promise.resolve(this.plan);
	}
	count(projectId: number, filter: EventFilter) {
		this.counted.push([projectId, filter]);
		return Promise.resolve(this.matching(projectId, filter).length);
	}
	private matching(projectId: number, filter: EventFilter) {
		return this.rows.filter((e) => e.project_id === projectId && (filter.source_id === undefined || e.source_id === filter.source_id));
	}
	find(projectId: number, id: bigint) {
		const found = this.rows.find((e) => e.project_id === projectId && e.id === id);
		return Promise.resolve(found ? { ...found, deliveries: [] } : null);
	}
	findBody(projectId: number, id: bigint) {
		const found = this.rows.find((e) => e.project_id === projectId && e.id === id);
		return Promise.resolve(found ? { body: BODY, content_type: 'application/json', received_at: found.received_at } : null);
	}
	findForReplay() {
		return Promise.resolve(this.replay);
	}
	storeReplay(replay: NewReplay) {
		this.stored = replay;
		return Promise.resolve({ event: { ...row, id: 121n, idempotency_key: replay.idempotency_key, size: replay.body.length, received_at: NOW }, delivery_ids: replay.connections.map((c) => BigInt(c.id)) });
	}
}

class FakeCounters implements Pick<IngressCounters, 'incrementUsage'> {
	used = 0;
	calls: [number, string, number][] = [];
	incrementUsage(userId: number, period: string, count: number) {
		this.calls.push([userId, period, count]);
		this.used += count;
		return Promise.resolve(this.used);
	}
}

class FakeQueue implements Pick<DeliveryQueue, 'enqueue'> {
	enqueued: QueuedDelivery[] = [];
	fail = false;
	enqueue(items: QueuedDelivery[]) {
		if (this.fail) return Promise.reject(new Error('valkey down'));
		this.enqueued.push(...items);
		return Promise.resolve();
	}
}

describe('EventService', () => {
	let events: FakeEvents;
	let counters: FakeCounters;
	let queue: FakeQueue;
	let service: EventService;

	beforeEach(() => {
		events = new FakeEvents();
		counters = new FakeCounters();
		queue = new FakeQueue();
		service = new EventService(events, counters as unknown as IngressCounters, queue as unknown as DeliveryQueue);
	});

	it('list — 필터·커서를 넘기고 limit + 1로 다음 페이지를 판단한다. 총 건수는 cursor 없을 때만 같은 필터로 센다', async () => {
		expect(await service.list(PROJECT, { limit: 1 }, NOW)).toEqual({ data: [{ ...row, expired: false }], next_cursor: '120', total: 2 });
		expect(events.counted).toEqual([[PROJECT, { source_id: undefined, received_after: undefined, received_before: undefined }]]);
		expect(await service.list(PROJECT, { limit: 1, cursor: 120 }, NOW)).toEqual({ data: [{ ...row, id: 119n, source_id: null, expired: false }], next_cursor: null, total: null });
		expect(events.counted).toHaveLength(1);
		const after = new Date('2026-10-01T00:00:00Z');
		expect(await service.list(PROJECT, { limit: 50, source_id: 7, received_after: after }, NOW)).toEqual({ data: [{ ...row, expired: false }], next_cursor: null, total: 1 });
		expect(events.counted[1]).toEqual([PROJECT, { source_id: 7, received_after: after, received_before: undefined }]);
	});

	it('list — 플랜 보존일만큼 앞선 시각을 만료 기준으로 넘긴다(pro 7일, free 3일)', async () => {
		await service.list(PROJECT, { limit: 50 }, NOW);
		expect(events.expiredBefore).toEqual(new Date('2026-09-30T03:00:00Z'));
		events.plan = 'free';
		expect((await service.list(PROJECT, { limit: 50 }, NOW)).data.map((e) => e.expired)).toEqual([false, false]);
		expect(events.expiredBefore).toEqual(new Date('2026-10-04T03:00:00Z'));
		// 받은 지 3일이 지나면 만료
		expect((await service.list(PROJECT, { limit: 50 }, new Date('2026-10-09T00:00:01Z'))).data.map((e) => e.expired)).toEqual([true, true]);
	});

	it('get·body — 없거나 타 project면 404', async () => {
		expect(await service.get(PROJECT, 120n, NOW)).toEqual({ ...row, deliveries: [] });
		expect(await service.body(PROJECT, 120n, NOW)).toEqual({ body: BODY, content_type: 'application/json' });
		await expect(service.get(PROJECT + 1, 120n, NOW)).rejects.toThrow(NotFoundException);
		await expect(service.body(PROJECT, 999n, NOW)).rejects.toThrow(NotFoundException);
	});

	it('get·body — 플랜 보존 기간이 지났으면 410 event_expired. 기준 시각과 같으면 아직 볼 수 있다', async () => {
		events.plan = 'free';
		const boundary = new Date('2026-10-09T00:00:00Z');
		await expect(service.get(PROJECT, 120n, boundary)).resolves.toMatchObject({ id: 120n });
		const later = new Date('2026-10-09T00:00:01Z');
		await expect(service.get(PROJECT, 120n, later)).rejects.toMatchObject({ response: { code: 'event_expired' }, status: 410 });
		await expect(service.body(PROJECT, 120n, later)).rejects.toThrow(GoneException);
		// 유료로 올리면 다시 볼 수 있다
		events.plan = 'pro';
		await expect(service.body(PROJECT, 120n, later)).resolves.toMatchObject({ content_type: 'application/json' });
	});

	describe('replay', () => {
		it('원본의 방식·경로·쿼리·헤더·본문·IP·verified로 새 event를 만들고, 지금 연결마다 delivery를 initial 사유로 큐에 넣는다. 사용량은 연결 수만큼', async () => {
			const replayed = await service.replay(PROJECT, 120n, NOW);

			expect(events.stored).toMatchObject({ project_id: PROJECT, source_id: 7, method: 'PUT', path: '/orders/7', query: 'x=1', source_ip: '203.0.113.7', verified: true, headers: { 'content-type': 'application/json' }, content_type: 'application/json', connections: [{ id: 1, destination_id: 3 }] });
			expect(events.stored!.body.equals(BODY)).toBe(true);
			expect(events.stored!.idempotency_key).toBe(`replay:120:${NOW.getTime()}`);
			expect(replayed).toMatchObject({ id: 121n, project_id: PROJECT });
			expect(replayed).not.toHaveProperty('body');
			expect(counters.calls).toEqual([[1, '202610', 1]]);
			expect(queue.enqueued).toEqual([{ delivery_id: 1n, trigger: 'initial' }]);
		});

		it('없으면 404, 정지된 project는 403, 소스가 지워졌으면 409, 연결이 없으면 409. 사용량을 올리지 않는다', async () => {
			events.replay = null;
			await expect(service.replay(PROJECT, 120n, NOW)).rejects.toThrow(NotFoundException);

			events.replay = { event: original, source: { id: 7, connections: [] }, project: { user_id: 1, plan: 'pro', suspended: true } };
			await expect(service.replay(PROJECT, 120n, NOW)).rejects.toThrow(ForbiddenException);

			events.replay.project.suspended = false;
			await expect(service.replay(PROJECT, 120n, NOW)).rejects.toMatchObject({ response: { code: 'no_connection' } });

			events.replay.source = null;
			await expect(service.replay(PROJECT, 120n, NOW)).rejects.toThrow(ConflictException);
			expect(counters.calls).toEqual([]);
			expect(events.stored).toBeNull();
		});

		it('플랜 보존 기간이 지났으면 410 event_expired. 사용량을 올리지 않는다', async () => {
			events.replay!.project.plan = 'free';
			await expect(service.replay(PROJECT, 120n, new Date('2026-10-09T00:00:01Z'))).rejects.toMatchObject({ response: { code: 'event_expired' }, status: 410 });
			expect(counters.calls).toEqual([]);
			expect(events.stored).toBeNull();
		});

		it('free 조직이 월 상한을 넘었으면 429. 만들지 않으므로 올린 사용량은 되돌린다', async () => {
			events.replay!.project.plan = 'free';
			counters.used = 10_000;
			await expect(service.replay(PROJECT, 120n, NOW)).rejects.toMatchObject({ response: { code: 'usage_exceeded' }, status: 429 });
			await expect(service.replay(PROJECT, 120n, NOW)).rejects.toThrow(HttpException);
			expect(events.stored).toBeNull();

			// 연결이 둘이면 2건이다. 남은 1건에 걸치면 통째로 거부하고, 딱 맞으면 받는다
			events.replay!.source!.connections = [
				{ id: 1, destination_id: 3, paused: false },
				{ id: 2, destination_id: 4, paused: false },
			];
			counters.used = 9_999;
			await expect(service.replay(PROJECT, 120n, NOW)).rejects.toMatchObject({ response: { code: 'usage_exceeded' }, status: 429 });
			expect(counters.calls.slice(-2)).toEqual([
				[1, '202610', 2],
				[1, '202610', -2],
			]);
			expect(counters.used).toBe(9_999);

			counters.used = 9_998;
			await expect(service.replay(PROJECT, 120n, NOW)).resolves.toMatchObject({ id: 121n });
		});

		it('일시 정지한 연결은 delivery는 만들되 사용량에 넣지 않는다', async () => {
			events.replay!.source!.connections = [
				{ id: 1, destination_id: 3, paused: false },
				{ id: 2, destination_id: 4, paused: true },
			];
			await service.replay(PROJECT, 120n, NOW);
			expect(counters.calls).toEqual([[1, '202610', 1]]);
			expect(queue.enqueued).toHaveLength(2);
		});

		it('큐 적재가 실패해도 만든 것으로 답한다(sweeper가 다시 넣는다)', async () => {
			const logged = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
			queue.fail = true;
			await expect(service.replay(PROJECT, 120n, NOW)).resolves.toMatchObject({ id: 121n });
			expect(logged).toHaveBeenCalledWith(expect.stringContaining('valkey down'));
			logged.mockRestore();
		});
	});
});
