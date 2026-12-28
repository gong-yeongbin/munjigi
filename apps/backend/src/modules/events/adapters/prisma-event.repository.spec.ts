import { randomBytes, randomUUID } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { CipherService } from '@/infra/cipher/cipher.service';
import { decryptEventContent, encryptEventContent } from '@/infra/cipher/encrypted-column';
import { PrismaService } from '@/infra/prisma/prisma.service';
import { newSlug } from '@/modules/sources/domain/slug';
import { PrismaEventRepository } from './prisma-event.repository';

// adapter는 docker compose의 postgres 위에서 통합으로 본다(`pnpm docker:up && pnpm db:deploy` 선행)
describe('PrismaEventRepository (통합)', () => {
	const config = new ConfigService({ DATABASE_URL: process.env.DATABASE_URL, ENCRYPTION_KEY: process.env.ENCRYPTION_KEY });
	const prisma = new PrismaService(config);
	const cipher = new CipherService(config);
	const events = new PrismaEventRepository(prisma, cipher);
	const BODY = Buffer.from('{"n":1}');
	// 만료 기준. 이보다 먼저 받은 것이 없어 만료된 것이 없다
	const NONE = new Date(0);
	let userId: number;
	let projectId: number;
	let otherProjectId: number;
	let sourceId: number;
	let destinationId: number;
	let connectionId: number;
	let ids: bigint[];

	// 인그레스처럼 받은 내용을 암호화해 넣는다
	const create = (project: number, source: number | null, received_at: Date) =>
		prisma.event.create({
			data: { project_id: project, source_id: source, idempotency_key: `k:${randomUUID()}`, method: 'PUT', ...encryptEventContent(cipher, { path: '/a', query: 'q=1', source_ip: null, headers: { 'x-v': '1' }, body: BODY }), content_type: 'application/json', size: BODY.length, received_at },
		});

	beforeAll(async () => {
		userId = (await prisma.user.create({ data: { email: `u-${Date.now().toString(36)}${Math.random().toString(36).slice(2)}@test.munjigi.local`, name: 'event 테스트', plan: 'pro' } })).id;
		projectId = (await prisma.project.create({ data: { user_id: userId, name: 'a' } })).id;
		otherProjectId = (await prisma.project.create({ data: { user_id: userId, name: 'b' } })).id;
		sourceId = (await prisma.source.create({ data: { project_id: projectId, slug: newSlug(), name: 's' } })).id;
		destinationId = (await prisma.destination.create({ data: { project_id: projectId, name: 'd', url: 'https://example.com' } })).id;
		connectionId = (await prisma.connection.create({ data: { source_id: sourceId, destination_id: destinationId } })).id;
		ids = [];
		for (const day of [1, 2, 3]) ids.push((await create(projectId, sourceId, new Date(`2026-10-0${day}T00:00:00Z`))).id);
		ids.push((await create(projectId, null, new Date('2026-10-04T00:00:00Z'))).id);
		await create(otherProjectId, null, new Date('2026-10-05T00:00:00Z'));
		await prisma.delivery.create({ data: { event_id: ids[0]!, destination_id: destinationId, connection_id: connectionId } });
	});

	afterAll(async () => {
		await prisma.project.deleteMany({ where: { user_id: userId } });
		await prisma.user.deleteMany({ where: { id: userId } });
		await prisma.$disconnect();
	});

	it('list — 그 project의 것만 id 내림차순, 본문 없이. cursor·source_id·기간으로 거른다', async () => {
		const all = await events.list(projectId, {}, null, 100, NONE);
		expect(all.map((e) => e.id)).toEqual([...ids].reverse());
		expect(all[0]).not.toHaveProperty('body');
		expect(all[0]).toMatchObject({ method: 'PUT', path: '/a', query: 'q=1', headers: { 'x-v': '1' }, size: BODY.length });
		expect((await events.list(projectId, {}, ids[2]!, 100, NONE)).map((e) => e.id)).toEqual([ids[1], ids[0]]);
		expect(await events.list(projectId, {}, null, 2, NONE)).toHaveLength(2);
		expect((await events.list(projectId, { source_id: sourceId }, null, 100, NONE)).map((e) => e.id)).toEqual([ids[2], ids[1], ids[0]]);
		expect((await events.list(projectId, { received_after: new Date('2026-10-02T00:00:00Z'), received_before: new Date('2026-10-04T00:00:00Z') }, null, 100, NONE)).map((e) => e.id)).toEqual([ids[2], ids[1]]);
	});

	it('list — expiredBefore보다 먼저 받은 것은 path·query만 두고 source_ip·headers를 비워 expired로 준다', async () => {
		const listed = await events.list(projectId, {}, null, 100, new Date('2026-10-03T00:00:00Z'));
		expect(listed.map((e) => e.expired)).toEqual([false, false, true, true]);
		expect(listed[1]).toMatchObject({ path: '/a', query: 'q=1', headers: { 'x-v': '1' }, expired: false });
		expect(listed[2]).toMatchObject({ id: ids[1], method: 'PUT', path: '/a', query: 'q=1', source_ip: null, headers: {}, size: BODY.length, expired: true });
	});

	it('findPlan — project 주인의 플랜', async () => {
		expect(await events.findPlan(projectId)).toBe('pro');
	});

	it('count — list와 같은 조건으로 그 project의 것만 센다', async () => {
		expect(await events.count(projectId, {})).toBe(4);
		expect(await events.count(projectId, { source_id: sourceId })).toBe(3);
		expect(await events.count(projectId, { received_after: new Date('2026-10-02T00:00:00Z'), received_before: new Date('2026-10-04T00:00:00Z') })).toBe(2);
	});

	it('find — delivery를 같이, findBody — 바이트와 content_type. 타 project는 null', async () => {
		const detail = await events.find(projectId, ids[0]!);
		expect(detail).not.toHaveProperty('body');
		expect(detail!.deliveries).toHaveLength(1);
		expect(detail!.deliveries[0]).toMatchObject({ destination_id: destinationId, status: 'pending' });
		expect(await events.find(otherProjectId, ids[0]!)).toBeNull();

		const body = await events.findBody(projectId, ids[0]!);
		expect(body!.body.equals(BODY)).toBe(true);
		expect(body!.content_type).toBe('application/json');
		expect(body!.received_at).toEqual(new Date('2026-10-01T00:00:00Z'));
		expect(await events.findBody(otherProjectId, ids[0]!)).toBeNull();
	});

	it('findForReplay — 소스의 지금 연결과 user 플랜·정지 여부를 같이 준다. 소스가 지워진 event는 source null', async () => {
		const found = await events.findForReplay(projectId, ids[0]!);
		expect(found!.event.id).toBe(ids[0]);
		expect(Buffer.from(found!.event.body).equals(BODY)).toBe(true);
		expect(found!.source).toEqual({ id: sourceId, connections: [{ id: connectionId, destination_id: destinationId, paused: false }] });
		expect(found!.project).toEqual({ user_id: userId, plan: 'pro', suspended: false });
		expect((await events.findForReplay(projectId, ids[3]!))!.source).toBeNull();
		expect(await events.findForReplay(otherProjectId, ids[0]!)).toBeNull();
	});

	describe('받은 내용', () => {
		const content = { path: '/orders/7', query: 'x=1', source_ip: '198.51.100.1', headers: { 'x-v': '2' }, body: Buffer.from([0xff, 0x00, 0x7b]) };
		const createEncrypted = (overrides: object = {}) =>
			prisma.event.create({
				data: { project_id: projectId, source_id: null, idempotency_key: `k:${randomUUID()}`, method: 'POST', content_type: 'application/octet-stream', size: 3, received_at: new Date('2026-10-10T00:00:00Z'), ...encryptEventContent(cipher, content), ...overrides },
			});

		it('list·find·findBody·findForReplay가 복호화해 평문으로 준다. 목록·상세에 body가 없다', async () => {
			const id = (await createEncrypted()).id;
			try {
				const listed = await events.list(projectId, {}, null, 100, NONE);
				const plain = { path: '/orders/7', query: 'x=1', source_ip: '198.51.100.1', headers: { 'x-v': '2' } };
				expect(listed[0]).toMatchObject({ id, ...plain });
				expect(listed[0]).not.toHaveProperty('body');

				const detail = await events.find(projectId, id);
				expect(detail).toMatchObject(plain);
				expect(detail).not.toHaveProperty('body');

				expect((await events.findBody(projectId, id))!.body.equals(content.body)).toBe(true);

				const replay = await events.findForReplay(projectId, id);
				expect(replay!.event).toMatchObject(plain);
				expect(replay!.event.body.equals(content.body)).toBe(true);
			} finally {
				await prisma.event.delete({ where: { id } });
			}
		});

		it('암호문이 변조됐으면 list·find·findBody·findForReplay가 던진다', async () => {
			const headersBroken = (await createEncrypted({ headers: new Uint8Array(randomBytes(40)) })).id;
			const bodyBroken = (await createEncrypted({ body: new Uint8Array(randomBytes(40)) })).id;
			try {
				await expect(events.list(projectId, {}, null, 100, NONE)).rejects.toThrow();
				await expect(events.find(projectId, headersBroken)).rejects.toThrow();
				await expect(events.findForReplay(projectId, headersBroken)).rejects.toThrow();
				await expect(events.findBody(projectId, bodyBroken)).rejects.toThrow();
				await expect(events.findForReplay(projectId, bodyBroken)).rejects.toThrow();
			} finally {
				await prisma.event.deleteMany({ where: { id: { in: [headersBroken, bodyBroken] } } });
			}
		});
	});

	it('storeReplay — 받은 내용은 암호화해 넣고, 응답 event는 평문이다', async () => {
		const stored = await events.storeReplay({
			project_id: projectId,
			source_id: sourceId,
			idempotency_key: `replay:${ids[0]}:2`,
			method: 'PUT',
			path: '/a',
			query: 'q=1',
			source_ip: '203.0.113.7',
			verified: true,
			headers: { 'x-v': '1' },
			body: BODY,
			content_type: 'application/json',
			connections: [{ id: connectionId, destination_id: destinationId }],
		});
		expect(stored.event).toMatchObject({ path: '/a', query: 'q=1', source_ip: '203.0.113.7', headers: { 'x-v': '1' } });
		expect(stored.event).not.toHaveProperty('body');

		const raw = await prisma.event.findUniqueOrThrow({ where: { id: stored.event.id } });
		const plain = { path: Buffer.from('/a'), query: Buffer.from('q=1'), source_ip: Buffer.from('203.0.113.7'), headers: Buffer.from(JSON.stringify({ 'x-v': '1' })), body: BODY };
		for (const [key, bytes] of Object.entries(plain)) expect(Buffer.from(raw[key as keyof typeof plain]!).equals(bytes)).toBe(false);
		expect(decryptEventContent(cipher, raw)).toEqual({ path: '/a', query: 'q=1', source_ip: '203.0.113.7', headers: { 'x-v': '1' } });
		expect(cipher.decryptBytes(raw.body).equals(BODY)).toBe(true);
	});

	it('storeReplay — event와 연결마다 delivery(pending)를 만든다', async () => {
		const stored = await events.storeReplay({
			project_id: projectId,
			source_id: sourceId,
			idempotency_key: `replay:${ids[0]}:1`,
			method: 'PUT',
			path: '/a',
			query: 'q=1',
			source_ip: '203.0.113.7',
			verified: true,
			headers: { 'x-v': '1' },
			body: BODY,
			content_type: 'application/json',
			connections: [{ id: connectionId, destination_id: destinationId }],
		});
		expect(stored.event).toMatchObject({ project_id: projectId, source_id: sourceId, size: BODY.length, verified: true });
		expect(stored.event).not.toHaveProperty('body');
		expect(stored.delivery_ids).toHaveLength(1);
		expect(await prisma.delivery.findUnique({ where: { id: stored.delivery_ids[0]! } })).toMatchObject({ event_id: stored.event.id, destination_id: destinationId, connection_id: connectionId, status: 'pending' });
	});
});
