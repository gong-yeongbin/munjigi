import { randomBytes, randomUUID } from 'node:crypto';
import { Logger } from '@nestjs/common';
import { CipherService } from '@/infra/cipher/cipher.service';
import { ValkeyService } from '@/infra/valkey/valkey.service';
import { DELIVERY_STREAM } from '@/modules/deliveries/adapters/valkey-delivery.queue';
import type { EventDetailDto, EventDto, EventPageDto } from '@/modules/events/dto/event.dto';
import { usageKey } from '@/modules/ingress/adapters/valkey-ingress.counters';
import { usagePeriod } from '@/modules/ingress/domain/usage-period';
import { newSlug } from '@/modules/sources/domain/slug';
import { createTestApp, errorOf, type LoggedIn, type TestApp } from './support';

describe('events (e2e)', () => {
	let t: TestApp;
	let valkey: ValkeyService;
	let owner: LoggedIn;
	let outsider: LoggedIn;
	let projectId: number;
	let otherProjectId: number;
	let source: { id: number; slug: string };
	let destinationId: number;
	const BODY = '{ "order": 1,\n  "note": "받은 그대로" }';

	const auth = (who: LoggedIn) => ({ Authorization: `Bearer ${who.token}` });
	const path = (project: number, rest = '') => `/projects/${project}/events${rest}`;
	const list = async (query = '', as = owner) => (await t.http().get(path(projectId, query)).set(auth(as)).expect(200)).body as EventPageDto;
	const usage = async (who: LoggedIn) => Number((await valkey.get(usageKey(who.user_id, usagePeriod(new Date())))) ?? 0);
	const receive = async (slug: string, body: string, rest = '') => ((await t.http().put(`/in/${slug}${rest}`).set('Content-Type', 'application/json').set('X-Vendor', 'toss').send(body).expect(200)).body as { id: string }).id;
	const bytesOf = (request: ReturnType<ReturnType<TestApp['http']>['get']>) =>
		request.buffer(true).parse((res, cb) => {
			const chunks: Buffer[] = [];
			res.on('data', (chunk: Buffer) => chunks.push(chunk));
			res.on('end', () => cb(null, Buffer.concat(chunks)));
		});
	const queuedIds = async () => (await valkey.xrevrange(DELIVERY_STREAM, '+', '-', 'COUNT', 1000)).map(([, fields]) => fields[1]);

	beforeAll(async () => {
		t = await createTestApp();
		valkey = t.app.get(ValkeyService);
		[owner, outsider] = [await t.login(), await t.login()];
		await t.prisma.user.update({ where: { id: owner.user_id }, data: { plan: 'pro' } });
		projectId = (await t.prisma.project.create({ data: { user_id: owner.user_id, name: 'shop' } })).id;
		otherProjectId = (await t.prisma.project.create({ data: { user_id: owner.user_id, name: 'blog' } })).id;
		source = await t.prisma.source.create({ data: { project_id: projectId, slug: newSlug(), name: 's' }, select: { id: true, slug: true } });
		destinationId = (await t.prisma.destination.create({ data: { project_id: projectId, name: 'd', url: 'https://example.com/hook' } })).id;
		await t.prisma.connection.create({ data: { source_id: source.id, destination_id: destinationId } });
	});

	afterAll(() => t.close());

	describe('조회', () => {
		let first: string;
		let second: string;

		beforeAll(async () => {
			// 실제 수신 경로로 만든다. 두 번째는 경로·쿼리가 있다
			first = await receive(source.slug, BODY);
			second = await receive(source.slug, '{"order":2}', '/orders/42?v=2');
			// 같은 user의 다른 project 이벤트. 총 건수에 들어가지 않아야 한다
			await t.prisma.event.create({ data: { project_id: otherProjectId, idempotency_key: `k:${randomUUID()}`, ...t.eventContent(), size: 2 } });
		});

		it('목록을 최근 것부터 준다. 본문은 없고 크기만 있다.', async () => {
			const page = await list('', owner);
			expect(page.data.map((e) => e.id)).toEqual([second, first]);
			expect(page.data[1]).toMatchObject({ project_id: projectId, source_id: source.id, method: 'PUT', path: '', query: '', size: Buffer.byteLength(BODY), content_type: 'application/json', verified: false, headers: { 'x-vendor': 'toss' } });
			expect(page.data[0]).toMatchObject({ path: '/orders/42', query: 'v=2' });
			expect(page.data[0]).not.toHaveProperty('body');
			// 다른 project의 이벤트는 세지 않는다
			expect(page.total).toBe(2);
		});

		it('source_id·received_after·received_before로 거른다. 총 건수도 같은 필터로 센다. 날짜 모양이 틀리면 400', async () => {
			const receivedAt = (await t.prisma.event.findUniqueOrThrow({ where: { id: BigInt(second) } })).received_at;
			const bySource = await list(`?source_id=${source.id}`);
			expect(bySource.data).toHaveLength(2);
			expect(bySource.total).toBe(2);
			expect(await list(`?source_id=${source.id + 1000}`)).toMatchObject({ data: [], total: 0 });
			const after = await list(`?received_after=${receivedAt.toISOString()}`);
			expect(after.data.map((e) => e.id)).toEqual([second]);
			expect(after.total).toBe(1);
			const before = await list(`?received_before=${receivedAt.toISOString()}`);
			expect(before.data.map((e) => e.id)).toEqual([first]);
			expect(before.total).toBe(1);
			expect(errorOf(await t.http().get(path(projectId, '?received_after=yesterday')).set(auth(owner)).expect(400))).toMatchObject({ code: 'validation_failed', details: [{ field: 'received_after' }] });
		});

		it('단건은 그 이벤트의 delivery를 같이 준다', async () => {
			const detail = (await t.http().get(path(projectId, `/${first}`)).set(auth(owner)).expect(200)).body as EventDetailDto;
			expect(detail).toMatchObject({ id: first, method: 'PUT' });
			expect(detail).not.toHaveProperty('body');
			expect(detail.deliveries).toHaveLength(1);
			expect(detail.deliveries[0]).toMatchObject({ event_id: first, destination_id: destinationId, status: 'pending', attempt: 0 });
			expect(typeof detail.deliveries[0]!.id).toBe('string');
		});

		it('본문은 받은 바이트와 Content-Type 그대로 준다', async () => {
			const response = await bytesOf(t.http().get(path(projectId, `/${first}/body`)).set(auth(owner)));
			expect(response.status).toBe(200);
			expect(response.headers['content-type']).toBe('application/json');
			expect((response.body as Buffer).toString()).toBe(BODY);

			// 글자가 아닌 바이트, 빈 본문도 그대로다
			const binary = Buffer.concat([Buffer.from([0xff, 0xfe, 0x00]), Buffer.from(randomUUID())]);
			const binaryId = ((await t.http().post(`/in/${source.slug}`).set('Content-Type', 'application/x-custom').send(binary).expect(200)).body as { id: string }).id;
			const emptyId = ((await t.http().delete(`/in/${source.slug}/gone`).expect(200)).body as { id: string }).id;
			const binaryBody = await bytesOf(t.http().get(path(projectId, `/${binaryId}/body`)).set(auth(owner))).expect(200);
			expect((binaryBody.body as Buffer).equals(binary)).toBe(true);
			expect(binaryBody.headers['content-type']).toBe('application/x-custom');
			expect(((await bytesOf(t.http().get(path(projectId, `/${emptyId}/body`)).set(auth(owner))).expect(200)).body as Buffer)).toHaveLength(0);
			await t.prisma.event.deleteMany({ where: { id: { in: [BigInt(binaryId), BigInt(emptyId)] } } });
		});

		it('응답 키는 EventDto 필드와 같고 body·_enc가 없다. Swagger 스키마에도 _enc가 없다', async () => {
			const page = await list('', owner);
			const fields = ['id', 'project_id', 'source_id', 'idempotency_key', 'method', 'path', 'query', 'source_ip', 'verified', 'headers', 'content_type', 'size', 'received_at'];
			for (const row of page.data) expect(Object.keys(row).sort()).toEqual([...fields, 'expired'].sort());
			expect(page.data[0]!.source_ip).toMatch(/127\.0\.0\.1|::1/);
			const detail = (await t.http().get(path(projectId, `/${first}`)).set(auth(owner)).expect(200)).body as EventDetailDto;
			expect(Object.keys(detail).sort()).toEqual([...fields, 'deliveries'].sort());

			const schemas = ((await t.http().get('/docs-json').expect(200)).body as { components: { schemas: Record<string, { properties: Record<string, unknown> }> } }).components.schemas;
			expect(Object.keys(schemas.EventDto!.properties).sort()).toEqual([...fields].sort());
			expect(Object.keys(schemas.EventDetailDto!.properties).filter((k) => k.endsWith('_enc'))).toEqual([]);
		});

		it('받은 내용을 복호화하지 못하면 목록·상세·본문·리플레이가 500 internal_error. 로그를 남기고 사용량은 그대로다', async () => {
			const received = await receive(source.slug, '{"order":"broken"}', '/secret?token=abc');
			const headersBroken = BigInt(received);
			await t.prisma.event.update({ where: { id: headersBroken }, data: { headers: new Uint8Array(randomBytes(40)) } });
			const bodyBroken = BigInt(await receive(source.slug, '{"order":"broken-body"}'));
			await t.prisma.event.update({ where: { id: bodyBroken }, data: { body: new Uint8Array(randomBytes(40)) } });
			const error = vi.spyOn(Logger.prototype, 'error');
			const used = await usage(owner);
			const events = await t.prisma.event.count({ where: { project_id: projectId } });
			try {
				const responses = [
					await t.http().get(path(projectId)).set(auth(owner)),
					await t.http().get(path(projectId, `/${headersBroken}`)).set(auth(owner)),
					await bytesOf(t.http().get(path(projectId, `/${bodyBroken}/body`)).set(auth(owner))),
					await t.http().post(path(projectId, `/${headersBroken}/replay`)).set(auth(owner)),
					await t.http().post(path(projectId, `/${bodyBroken}/replay`)).set(auth(owner)),
				];
				for (const response of responses) {
					expect(response.status).toBe(500);
					const text = Buffer.isBuffer(response.body) ? response.body.toString() : JSON.stringify(response.body);
					expect(JSON.parse(text)).toEqual({ code: 'internal_error', message: '서버 오류가 발생했습니다.' });
					expect(text).not.toContain('secret');
				}
				expect(error.mock.calls.some(([entry]) => (entry as { user_id?: number }).user_id === owner.user_id && (entry as { err?: unknown }).err instanceof Error)).toBe(true);
				expect(await usage(owner)).toBe(used);
				expect(await t.prisma.event.count({ where: { project_id: projectId } })).toBe(events);
			} finally {
				error.mockRestore();
				await t.prisma.event.deleteMany({ where: { id: { in: [headersBroken, bodyBroken] } } });
			}
		});

		it('목록 커서로 두 페이지 순회 후 next_cursor null. 총 건수는 첫 쪽에만 있고 커서 쪽은 null', async () => {
			const page1 = await list('?limit=1');
			expect(page1.next_cursor).toBe(second);
			expect(page1.total).toBe(2);
			const page2 = await list(`?limit=1&cursor=${page1.next_cursor}`);
			expect([...page1.data, ...page2.data].map((e) => e.id)).toEqual([second, first]);
			expect(page2.next_cursor).toBeNull();
			expect(page2.total).toBeNull();
		});

		it('Swagger 목록 응답에 total(nullable)이 있다', async () => {
			const schemas = ((await t.http().get('/docs-json').expect(200)).body as { components: { schemas: Record<string, { properties: Record<string, unknown> }> } }).components.schemas;
			const properties = schemas.EventPageDto!.properties;
			expect(Object.keys(properties)).toEqual(['data', 'next_cursor', 'total']);
			expect(properties.total).toMatchObject({ type: 'number', nullable: true });
		});

		it('다른 project의 이벤트는 404(본문도), 남의 project는 404, 토큰이 없으면 401', async () => {
			const other = await t.prisma.event.create({ data: { project_id: otherProjectId, idempotency_key: `k:${randomUUID()}`, ...t.eventContent(), size: 2 } });
			expect(errorOf(await t.http().get(path(projectId, `/${other.id}`)).set(auth(owner)).expect(404)).code).toBe('event_not_found');
			expect(errorOf(await t.http().get(path(projectId, `/${other.id}/body`)).set(auth(owner)).expect(404)).code).toBe('event_not_found');
			await t.http().get(path(projectId)).set(auth(outsider)).expect(404);
			await t.http().get(path(projectId)).expect(401);
		});
	});

	describe('리플레이', () => {
		it('원본의 방식·경로·쿼리·헤더·본문으로 새 event를 만들고 지금 걸린 연결마다 delivery를 만들어 큐에 넣는다. 사용량은 연결 수만큼', async () => {
			const original = await receive(source.slug, '{"order":"replay"}', '/orders/7?x=1');
			// 리플레이 시점의 연결 기준이다. 목적지를 하나 더 잇는다
			const added = await t.prisma.destination.create({ data: { project_id: projectId, name: 'added', url: 'https://example.com/added' } });
			await t.prisma.connection.create({ data: { source_id: source.id, destination_id: added.id } });
			const used = await usage(owner);

			const replayed = (await t.http().post(path(projectId, `/${original}/replay`)).set(auth(owner)).expect(201)).body as EventDto;
			expect(replayed.id).not.toBe(original);
			expect(replayed).toMatchObject({ project_id: projectId, source_id: source.id, method: 'PUT', path: '/orders/7', query: 'x=1', content_type: 'application/json', headers: { 'x-vendor': 'toss' }, size: 18 });
			expect(replayed.idempotency_key).toMatch(new RegExp(`^replay:${original}:\\d+$`));
			expect(replayed).not.toHaveProperty('body');
			expect(await usage(owner)).toBe(used + 2);

			const stored = await t.prisma.event.findUniqueOrThrow({ where: { id: BigInt(replayed.id) }, include: { deliveries: true } });
			// 새 event도 받은 내용은 암호문이다
			expect(Buffer.from(stored.body).toString()).not.toBe('{"order":"replay"}');
			expect(t.app.get(CipherService).decryptBytes(stored.body).toString()).toBe('{"order":"replay"}');
			expect(((await bytesOf(t.http().get(path(projectId, `/${replayed.id}/body`)).set(auth(owner))).expect(200)).body as Buffer).toString()).toBe('{"order":"replay"}');
			expect(Object.keys(replayed).filter((k) => k.endsWith('_enc'))).toEqual([]);
			expect(stored.deliveries.map((d) => d.destination_id).sort()).toEqual([destinationId, added.id].sort());
			const ids = await queuedIds();
			for (const d of stored.deliveries) expect(ids).toContain(d.id.toString());
			// 원본은 그대로다
			expect((await t.prisma.event.findUniqueOrThrow({ where: { id: BigInt(original) }, include: { deliveries: true } })).deliveries).toHaveLength(1);
			await t.prisma.connection.deleteMany({ where: { destination_id: added.id } });
		});

		it('소스가 지워진 이벤트는 409 source_deleted, 연결이 없으면 409 no_connection. 사용량은 그대로', async () => {
			const lonely = await t.prisma.source.create({ data: { project_id: projectId, slug: newSlug(), name: 'lonely' } });
			const event = await t.prisma.event.create({ data: { project_id: projectId, source_id: lonely.id, idempotency_key: `k:${randomUUID()}`, ...t.eventContent(), size: 2 } });
			const used = await usage(owner);
			expect(errorOf(await t.http().post(path(projectId, `/${event.id}/replay`)).set(auth(owner)).expect(409)).code).toBe('no_connection');
			await t.prisma.source.delete({ where: { id: lonely.id } });
			expect(errorOf(await t.http().post(path(projectId, `/${event.id}/replay`)).set(auth(owner)).expect(409)).code).toBe('source_deleted');
			expect(await usage(owner)).toBe(used);
		});

		it('free user가 월 상한을 넘었으면 429 usage_exceeded. 정지된 project는 403. 타 project는 404', async () => {
			const free = await t.login();
			const freeProject = await t.prisma.project.create({ data: { user_id: free.user_id, name: 'free' } });
			const freeSource = await t.prisma.source.create({ data: { project_id: freeProject.id, slug: newSlug(), name: 's' } });
			const freeDestination = await t.prisma.destination.create({ data: { project_id: freeProject.id, name: 'd', url: 'https://example.com/free' } });
			await t.prisma.connection.create({ data: { source_id: freeSource.id, destination_id: freeDestination.id } });
			const event = await t.prisma.event.create({ data: { project_id: freeProject.id, source_id: freeSource.id, idempotency_key: `k:${randomUUID()}`, ...t.eventContent(), size: 2 } });
			const freePath = `/projects/${freeProject.id}/events/${event.id}/replay`;

			await valkey.set(usageKey(free.user_id, usagePeriod(new Date())), 10_000);
			expect(errorOf(await t.http().post(freePath).set(auth(free)).expect(429)).code).toBe('usage_exceeded');
			expect(await t.prisma.event.count({ where: { project_id: freeProject.id } })).toBe(1);

			await t.prisma.project.update({ where: { id: freeProject.id }, data: { suspended_at: new Date() } });
			expect(errorOf(await t.http().post(freePath).set(auth(free)).expect(403)).code).toBe('project_suspended');

			await t.http().post(path(projectId, `/${event.id}/replay`)).set(auth(owner)).expect(404);
		});
	});

	describe('보존 기간', () => {
		it('플랜 보존일이 지난 것은 목록에 expired로 남기고(경로·쿼리는 두고 IP·헤더는 비운다), 상세·본문·리플레이는 410 event_expired. 사용량은 그대로', async () => {
			// pro는 7일. 8일 전에 받은 것
			const received_at = new Date(Date.now() - 8 * 24 * 60 * 60 * 1_000);
			const old = await t.prisma.event.create({ data: { project_id: projectId, source_id: source.id, idempotency_key: `k:${randomUUID()}`, method: 'POST', ...t.eventContent({ path: '/old', query: 'a=1', headers: { 'x-old': '1' } }), size: 2, received_at } });
			try {
				const row = (await list('')).data.find((e) => String(e.id) === String(old.id));
				expect(row).toMatchObject({ method: 'POST', path: '/old', query: 'a=1', source_ip: null, headers: {}, size: 2, expired: true });
				expect((await list('')).data.filter((e) => String(e.id) !== String(old.id)).every((e) => !e.expired)).toBe(true);

				const before = await usage(owner);
				for (const request of [t.http().get(path(projectId, `/${old.id}`)), t.http().get(path(projectId, `/${old.id}/body`)), t.http().post(path(projectId, `/${old.id}/replay`))]) {
					expect(errorOf(await request.set(auth(owner)).expect(410)).code).toBe('event_expired');
				}
				expect(await usage(owner)).toBe(before);

				// business(30일)로 올리면 다시 볼 수 있다
				await t.prisma.user.update({ where: { id: owner.user_id }, data: { plan: 'business' } });
				await t.http().get(path(projectId, `/${old.id}`)).set(auth(owner)).expect(200);
			} finally {
				await t.prisma.user.update({ where: { id: owner.user_id }, data: { plan: 'pro' } });
				await t.prisma.event.delete({ where: { id: old.id } });
			}
		});
	});
});
