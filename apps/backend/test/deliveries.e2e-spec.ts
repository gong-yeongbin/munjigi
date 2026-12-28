import { randomBytes, randomUUID } from 'node:crypto';
import { Logger } from '@nestjs/common';
import { CipherService } from '@/infra/cipher/cipher.service';
import { encryptText } from '@/infra/cipher/encrypted-column';
import { ValkeyService } from '@/infra/valkey/valkey.service';
import { DELIVERY_SCHEDULED, DELIVERY_STREAM } from '@/modules/deliveries/adapters/valkey-delivery.queue';
import type { BulkRetryResultDto, DeliveryDetailDto, DeliveryDto, DeliveryPageDto } from '@/modules/deliveries/dto/delivery.dto';
import { usageKey } from '@/modules/ingress/adapters/valkey-ingress.counters';
import { usagePeriod } from '@/modules/ingress/domain/usage-period';
import { newSlug } from '@/modules/sources/domain/slug';
import { createTestApp, errorOf, type LoggedIn, type TestApp } from './support';

describe('deliveries (e2e)', () => {
	let t: TestApp;
	let valkey: ValkeyService;
	let owner: LoggedIn;
	let outsider: LoggedIn;
	let projectId: number;
	let otherProjectId: number;
	let sourceId: number;
	let destinationA: number;
	let destinationB: number;
	let connectionA: number;

	const auth = (who: LoggedIn) => ({ Authorization: `Bearer ${who.token}` });
	const path = (project: number, rest = '') => `/projects/${project}/deliveries${rest}`;
	const list = async (query = '', as = owner) => (await t.http().get(path(projectId, query)).set(auth(as)).expect(200)).body as DeliveryPageDto;
	const row = (id: bigint) => t.prisma.delivery.findUniqueOrThrow({ where: { id } });
	// 큐 Stream에서 이 delivery의 항목(사유 포함)을 찾는다
	const queued = async (id: bigint) => {
		const entries = await valkey.xrevrange(DELIVERY_STREAM, '+', '-', 'COUNT', 1000);
		return entries.filter(([, fields]) => fields[1] === id.toString()).map(([, fields]) => fields[3] ?? null);
	};

	// event 하나와 그 event의 delivery(목적지 A)를 만든다
	async function delivery(data: { status?: 'pending' | 'succeeded' | 'failed' | 'dead' | 'canceled' | 'held'; attempt?: number; destination_id?: number; next_attempt_at?: Date; created_at?: Date } = {}, project = projectId) {
		const event = await t.prisma.event.create({ data: { project_id: project, source_id: project === projectId ? sourceId : null, idempotency_key: `k:${randomUUID()}`, ...t.eventContent({ body: Buffer.from('{}') }), size: 2 } });
		return t.prisma.delivery.create({ data: { event_id: event.id, destination_id: destinationA, connection_id: connectionA, ...data } });
	}

	beforeAll(async () => {
		t = await createTestApp();
		valkey = t.app.get(ValkeyService);
		[owner, outsider] = [await t.login(), await t.login()];
		await t.prisma.user.update({ where: { id: owner.user_id }, data: { plan: 'pro' } });
		projectId = (await t.prisma.project.create({ data: { user_id: owner.user_id, name: 'shop' } })).id;
		otherProjectId = (await t.prisma.project.create({ data: { user_id: owner.user_id, name: 'blog' } })).id;
		sourceId = (await t.prisma.source.create({ data: { project_id: projectId, slug: newSlug(), name: 's' } })).id;
		destinationA = (await t.prisma.destination.create({ data: { project_id: projectId, name: 'a', url: 'https://example.com/a' } })).id;
		destinationB = (await t.prisma.destination.create({ data: { project_id: projectId, name: 'b', url: 'https://example.com/b' } })).id;
		connectionA = (await t.prisma.connection.create({ data: { source_id: sourceId, destination_id: destinationA } })).id;
	});

	afterAll(() => t.close());

	describe('조회', () => {
		let failed: bigint;

		beforeAll(async () => {
			const d = await delivery({ status: 'failed', attempt: 3, next_attempt_at: new Date('2026-10-02T00:10:00Z') });
			failed = d.id;
			// 워커처럼 응답 본문을 암호화해 넣는다. 2는 응답이 없는 시도다
			await t.prisma.delivery_attempt.createMany({
				data: [
					{ delivery_id: failed, attempt_no: 1, trigger: 'initial', status_code: 503, error: null, duration_ms: 12, response_body: encryptText(t.app.get(CipherService), 'busy') },
					{ delivery_id: failed, attempt_no: 2, trigger: 'automatic', status_code: null, error: 'timeout', duration_ms: 5000, response_body: null },
					{ delivery_id: failed, attempt_no: 3, trigger: 'automatic', status_code: 500, error: null, duration_ms: 7, response_body: encryptText(t.app.get(CipherService), 'boom') },
				],
			});
			await delivery({ status: 'succeeded', attempt: 1, destination_id: destinationB });
		});

		it('목록을 최근 것부터 준다. status·destination_id·event_id로 거르고 총 건수도 같은 필터로 센다.', async () => {
			const page = await list('', owner);
			expect(page.data.map((d) => d.status)).toEqual(['succeeded', 'failed']);
			expect(page.total).toBe(2);
			expect(typeof page.data[0]!.id).toBe('string');
			expect(page.data[1]).toMatchObject({ id: failed.toString(), status: 'failed', attempt: 3, destination_id: destinationA, connection_id: connectionA, next_attempt_at: '2026-10-02T00:10:00.000Z' });
			expect(page.data[1]).not.toHaveProperty('attempts');

			const byStatus = await list('?status=failed');
			expect(byStatus.data.map((d) => d.id)).toEqual([failed.toString()]);
			expect(byStatus.total).toBe(1);
			const byDestination = await list(`?destination_id=${destinationB}`);
			expect(byDestination.data.map((d) => d.status)).toEqual(['succeeded']);
			expect(byDestination.total).toBe(1);
			const byEvent = await list(`?event_id=${(await row(failed)).event_id}`);
			expect(byEvent.data.map((d) => d.id)).toEqual([failed.toString()]);
			expect(byEvent.total).toBe(1);
			expect(await list('?status=dead')).toEqual({ data: [], next_cursor: null, total: 0 });
			expect(errorOf(await t.http().get(path(projectId, '?status=lost')).set(auth(owner)).expect(400))).toMatchObject({ code: 'validation_failed', details: [{ field: 'status' }] });
		});

		it('단건은 시도 기록을 오래된 것부터 같이 준다', async () => {
			const detail = (await t.http().get(path(projectId, `/${failed}`)).set(auth(owner)).expect(200)).body as DeliveryDetailDto;
			expect(detail).toMatchObject({ id: failed.toString(), status: 'failed', last_status_code: null });
			expect(detail.attempts.map((a) => [a.attempt_no, a.trigger, a.status_code, a.error, a.response_body])).toEqual([
				[1, 'initial', 503, null, 'busy'],
				[2, 'automatic', null, 'timeout', null],
				[3, 'automatic', 500, null, 'boom'],
			]);
			expect(typeof detail.attempts[0]!.id).toBe('string');
			const fields = ['id', 'delivery_id', 'attempt_no', 'trigger', 'status_code', 'error', 'duration_ms', 'response_body', 'attempted_at'];
			for (const attempt of detail.attempts) expect(Object.keys(attempt).sort()).toEqual([...fields].sort());

			const schemas = ((await t.http().get('/docs-json').expect(200)).body as { components: { schemas: Record<string, { properties: Record<string, unknown> }> } }).components.schemas;
			expect(Object.keys(schemas.DeliveryAttemptDto!.properties).sort()).toEqual([...fields].sort());
		});

		it('시도의 응답 본문을 복호화하지 못하면 단건은 500 internal_error. 로그를 남긴다', async () => {
			const broken = await delivery({ status: 'failed', attempt: 1 });
			await t.prisma.delivery_attempt.create({ data: { delivery_id: broken.id, attempt_no: 1, trigger: 'initial', status_code: 503, duration_ms: 3, response_body: new Uint8Array(randomBytes(40)) } });
			const error = vi.spyOn(Logger.prototype, 'error');
			try {
				const response = await t.http().get(path(projectId, `/${broken.id}`)).set(auth(owner)).expect(500);
				expect(response.body).toEqual({ code: 'internal_error', message: '서버 오류가 발생했습니다.' });
				expect(error.mock.calls.some(([entry]) => (entry as { user_id?: number }).user_id === owner.user_id && (entry as { err?: unknown }).err instanceof Error)).toBe(true);
			} finally {
				error.mockRestore();
				await t.prisma.delivery.delete({ where: { id: broken.id } });
			}
		});

		it('목록 커서로 두 페이지 순회 후 next_cursor null. 총 건수는 첫 쪽에만 있고 커서 쪽은 null', async () => {
			const first = await list('?limit=1');
			expect(first.next_cursor).not.toBeNull();
			expect(first.total).toBe(2);
			const second = await list(`?limit=1&cursor=${first.next_cursor}`);
			expect([...first.data, ...second.data].map((d) => d.status)).toEqual(['succeeded', 'failed']);
			expect(second.next_cursor).toBeNull();
			expect(second.total).toBeNull();
		});

		it('Swagger 목록 응답에 total(nullable)이 있다', async () => {
			const schemas = ((await t.http().get('/docs-json').expect(200)).body as { components: { schemas: Record<string, { properties: Record<string, unknown> }> } }).components.schemas;
			const properties = schemas.DeliveryPageDto!.properties;
			expect(Object.keys(properties)).toEqual(['data', 'next_cursor', 'total']);
			expect(properties.total).toMatchObject({ type: 'number', nullable: true });
		});

		it('이벤트·거부·전달이 아닌 목록 API에는 total이 없다', async () => {
			for (const url of ['/projects', `/projects/${projectId}/sources`, `/projects/${projectId}/destinations`, `/projects/${projectId}/connections`]) {
				expect(Object.keys((await t.http().get(url).set(auth(owner)).expect(200)).body as object)).toEqual(['data', 'next_cursor']);
			}
		});

		it('다른 project의 delivery는 404, 남의 project는 404, 토큰이 없으면 401, id 모양이 틀리면 400', async () => {
			const other = await delivery({}, otherProjectId);
			expect(errorOf(await t.http().get(path(projectId, `/${other.id}`)).set(auth(owner)).expect(404)).code).toBe('delivery_not_found');
			expect((await t.http().get(path(otherProjectId)).set(auth(owner)).expect(200)).body).toMatchObject({ data: [{ id: other.id.toString() }], total: 1 });
			// 다른 project의 delivery는 이 project 총 건수에 들어가지 않는다
			expect((await list()).total).toBe(2);
			await t.http().get(path(projectId)).set(auth(outsider)).expect(404);
			await t.http().get(path(projectId)).expect(401);
			await t.http().get(path(projectId, '/abc')).set(auth(owner)).expect(400);
		});
	});

	describe('수동 재시도', () => {
		it('실패한 것을 pending으로 돌리고 manual 사유로 큐에 넣는다. 예정된 자동 재시도 예약은 지운다', async () => {
			const d = await delivery({ status: 'failed', attempt: 3, next_attempt_at: new Date(Date.now() + 600_000) });
			await valkey.zadd(DELIVERY_SCHEDULED, Date.now() + 600_000, d.id.toString());

			const body = (await t.http().post(path(projectId, `/${d.id}/retry`)).set(auth(owner)).expect(200)).body as DeliveryDto;
			expect(body).toMatchObject({ id: d.id.toString(), status: 'pending', attempt: 3, next_attempt_at: null });
			expect(await queued(d.id)).toEqual(['manual']);
			expect(await valkey.zscore(DELIVERY_SCHEDULED, d.id.toString())).toBeNull();
		});

		it.each(['succeeded', 'dead', 'canceled', 'held'] as const)('%s인 것도 다시 보낼 수 있다', async (status) => {
			const d = await delivery({ status, attempt: 1 });
			expect((await t.http().post(path(projectId, `/${d.id}/retry`)).set(auth(owner)).expect(200)).body).toMatchObject({ status: 'pending' });
			expect(await queued(d.id)).toEqual(['manual']);
		});

		it('보류(held)된 것을 다시 보내면 사용량에 넣는다. 연결이 아직 멈춰 있으면 409 delivery_held, 세지 않는다', async () => {
			const usage = async () => Number((await valkey.get(usageKey(owner.user_id, usagePeriod(new Date())))) ?? 0);
			const d = await delivery({ status: 'held' });
			const before = await usage();

			await t.prisma.connection.update({ where: { id: connectionA }, data: { paused_at: new Date() } });
			expect(errorOf(await t.http().post(path(projectId, `/${d.id}/retry`)).set(auth(owner)).expect(409)).code).toBe('delivery_held');
			expect((await row(d.id)).status).toBe('held');
			expect(await usage()).toBe(before);

			await t.prisma.connection.update({ where: { id: connectionA }, data: { paused_at: null } });
			await t.http().post(path(projectId, `/${d.id}/retry`)).set(auth(owner)).expect(200);
			expect(await usage()).toBe(before + 1);

			// held가 아닌 것은 넣지 않는다
			const dead = await delivery({ status: 'dead' });
			await t.http().post(path(projectId, `/${dead.id}/retry`)).set(auth(owner)).expect(200);
			expect(await usage()).toBe(before + 1);
		});

		it('처리 중(pending)인 것은 409. 없거나 타 project면 404', async () => {
			const d = await delivery({ status: 'pending' });
			expect(errorOf(await t.http().post(path(projectId, `/${d.id}/retry`)).set(auth(owner)).expect(409)).code).toBe('delivery_pending');
			expect(await queued(d.id)).toEqual([]);
			const other = await delivery({ status: 'dead' }, otherProjectId);
			await t.http().post(path(projectId, `/${other.id}/retry`)).set(auth(owner)).expect(404);
			await t.http().post(path(projectId, '/999999999999/retry')).set(auth(owner)).expect(404);
		});
	});

	describe('일괄 재시도', () => {
		it('일시 정지로 보류된(held) 것도 일괄 재시도로 보낼 수 있다', async () => {
			const held = await delivery({ status: 'held', destination_id: destinationB });
			const body = (await t.http().post(path(projectId, '/retry')).set(auth(owner)).send({ status: 'held', destination_id: destinationB }).expect(200)).body as BulkRetryResultDto;
			expect(body.count).toBeGreaterThanOrEqual(1);
			expect((await row(held.id)).status).toBe('pending');
			expect(await queued(held.id)).toEqual(['bulk_retry']);
		});

		it('dead 10건 일괄 재시도 → 전부 pending, bulk_retry 사유로 큐에 들어간다. 조건에 안 맞는 것은 그대로', async () => {
			const dead: bigint[] = [];
			for (let i = 0; i < 10; i++) dead.push((await delivery({ status: 'dead', attempt: 10 })).id);
			const otherDestination = await delivery({ status: 'dead', attempt: 10, destination_id: destinationB });
			const notDead = await delivery({ status: 'failed', attempt: 1 });
			const old = await delivery({ status: 'dead', attempt: 10, created_at: new Date('2026-01-01T00:00:00Z') });
			await valkey.zadd(DELIVERY_SCHEDULED, Date.now() + 600_000, dead[0]!.toString());

			const body = (
				await t
					.http()
					.post(path(projectId, '/retry'))
					.set(auth(owner))
					.send({ status: 'dead', destination_id: destinationA, created_after: '2026-06-01T00:00:00Z' })
					.expect(200)
			).body as BulkRetryResultDto;
			expect(body).toEqual({ count: 10 });
			for (const id of dead) {
				expect(await row(id)).toMatchObject({ status: 'pending', attempt: 10, next_attempt_at: null });
				expect(await queued(id)).toEqual(['bulk_retry']);
			}
			expect(await valkey.zscore(DELIVERY_SCHEDULED, dead[0]!.toString())).toBeNull();
			expect((await row(otherDestination.id)).status).toBe('dead');
			expect((await row(notDead.id)).status).toBe('failed');
			expect((await row(old.id)).status).toBe('dead');

			// 다시 부르면 남은 게 없다
			expect((await t.http().post(path(projectId, '/retry')).set(auth(owner)).send({ status: 'dead', destination_id: destinationA, created_after: '2026-06-01T00:00:00Z' }).expect(200)).body).toEqual({ count: 0 });
		});

		it('status가 없거나 재시도할 수 없는 상태면 400. 다른 project의 것은 세지 않는다', async () => {
			expect(errorOf(await t.http().post(path(projectId, '/retry')).set(auth(owner)).send({}).expect(400))).toMatchObject({ code: 'validation_failed', details: [{ field: 'status' }] });
			await t.http().post(path(projectId, '/retry')).set(auth(owner)).send({ status: 'succeeded' }).expect(400);
			await delivery({ status: 'canceled' }, otherProjectId);
			expect((await t.http().post(path(projectId, '/retry')).set(auth(owner)).send({ status: 'canceled' }).expect(200)).body).toEqual({ count: 0 });
		});
	});

	describe('취소', () => {
		it('재시도 대기(failed)·큐 대기(pending)·보류(held)를 canceled로 닫고 예약을 지운다', async () => {
			for (const status of ['failed', 'pending', 'held'] as const) {
				const d = await delivery({ status, next_attempt_at: new Date(Date.now() + 600_000) });
				await valkey.zadd(DELIVERY_SCHEDULED, Date.now() + 600_000, d.id.toString());
				expect((await t.http().post(path(projectId, `/${d.id}/cancel`)).set(auth(owner)).expect(200)).body).toMatchObject({ id: d.id.toString(), status: 'canceled', next_attempt_at: null });
				expect(await valkey.zscore(DELIVERY_SCHEDULED, d.id.toString())).toBeNull();
			}
		});

		it('이미 끝난 것(succeeded·dead·canceled)은 409. 없으면 404', async () => {
			for (const status of ['succeeded', 'dead', 'canceled'] as const) {
				const d = await delivery({ status });
				expect(errorOf(await t.http().post(path(projectId, `/${d.id}/cancel`)).set(auth(owner)).expect(409)).code).toBe('delivery_closed');
			}
			await t.http().post(path(projectId, '/999999999999/cancel')).set(auth(owner)).expect(404);
		});
	});

	describe('보존 기간', () => {
		it('플랜 보존일이 지난 것은 목록에 expired로 남고, 상세·재시도는 410 delivery_expired, 일괄 재시도에서 빠진다. 취소는 된다', async () => {
			// pro는 7일. 8일 전에 만든 것
			const created_at = new Date(Date.now() - 8 * 24 * 60 * 60 * 1_000);
			const old = await delivery({ status: 'dead', attempt: 10, created_at });
			const held = await delivery({ status: 'held', created_at });
			try {
				const rows = (await t.http().get(path(projectId)).set(auth(owner)).expect(200)).body as DeliveryPageDto;
				expect(rows.data.find((d) => String(d.id) === String(old.id))).toMatchObject({ status: 'dead', expired: true });
				// 앞 테스트가 만든 것도 만든 시각으로 가른다
				expect(rows.data.every((d) => d.expired === new Date(d.created_at) < new Date(Date.now() - 7 * 24 * 60 * 60 * 1_000))).toBe(true);

				expect(errorOf(await t.http().get(path(projectId, `/${old.id}`)).set(auth(owner)).expect(410)).code).toBe('delivery_expired');
				expect(errorOf(await t.http().post(path(projectId, `/${old.id}/retry`)).set(auth(owner)).expect(410)).code).toBe('delivery_expired');
				expect(errorOf(await t.http().post(path(projectId, `/${held.id}/retry`)).set(auth(owner)).expect(410)).code).toBe('delivery_expired');
				await t.http().post(path(projectId, '/retry')).set(auth(owner)).send({ status: 'dead' }).expect(200);
				await t.http().post(path(projectId, '/retry')).set(auth(owner)).send({ status: 'held' }).expect(200);
				for (const d of [old, held]) expect((await t.prisma.delivery.findUniqueOrThrow({ where: { id: d.id } })).status).toBe(d.status);
				expect(await queued(old.id)).toEqual([]);

				await t.http().post(path(projectId, `/${held.id}/cancel`)).set(auth(owner)).expect(200);
			} finally {
				await t.prisma.event.deleteMany({ where: { id: { in: [old.event_id, held.event_id] } } });
			}
		});
	});
});
