import { randomBytes, randomUUID } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import type { DeliveryStatus } from '@prisma/client';
import { CipherService } from '@/infra/cipher/cipher.service';
import { encryptEventContent, encryptText } from '@/infra/cipher/encrypted-column';
import { PrismaService } from '@/infra/prisma/prisma.service';
import { newSlug } from '@/modules/sources/domain/slug';
import { PrismaDeliveryApiRepository } from './prisma-delivery-api.repository';

// adapter는 docker compose의 postgres 위에서 통합으로 본다(`pnpm docker:up && pnpm db:deploy` 선행)
describe('PrismaDeliveryApiRepository (통합)', () => {
	const config = new ConfigService({ DATABASE_URL: process.env.DATABASE_URL, ENCRYPTION_KEY: process.env.ENCRYPTION_KEY });
	const prisma = new PrismaService(config);
	const cipher = new CipherService(config);
	const deliveries = new PrismaDeliveryApiRepository(prisma, cipher);
	// 만료 기준. 이보다 먼저 만든 것이 없어 만료된 것이 없다
	const NONE = new Date(0);
	let userId: number;
	let projectId: number;
	let otherProjectId: number;
	let destinationA: number;
	let destinationB: number;

	async function create(project: number, status: DeliveryStatus, destination = destinationA, created_at = new Date()) {
		const event = await prisma.event.create({ data: { project_id: project, idempotency_key: `k:${randomUUID()}`, ...encryptEventContent(cipher, { path: '', query: '', source_ip: null, headers: {}, body: Buffer.alloc(2) }), size: 2 } });
		return prisma.delivery.create({ data: { event_id: event.id, destination_id: destination, status, attempt: status === 'pending' ? 0 : 1, next_attempt_at: status === 'failed' ? new Date() : null, created_at } });
	}
	const status = async (id: bigint) => (await prisma.delivery.findUniqueOrThrow({ where: { id } })).status;

	beforeAll(async () => {
		userId = (await prisma.user.create({ data: { email: `u-${Date.now().toString(36)}${Math.random().toString(36).slice(2)}@test.munjigi.local`, name: 'delivery api 테스트', plan: 'pro' } })).id;
		projectId = (await prisma.project.create({ data: { user_id: userId, name: 'a' } })).id;
		otherProjectId = (await prisma.project.create({ data: { user_id: userId, name: 'b' } })).id;
		destinationA = (await prisma.destination.create({ data: { project_id: projectId, name: 'a', url: 'https://example.com/a' } })).id;
		destinationB = (await prisma.destination.create({ data: { project_id: projectId, name: 'b', url: 'https://example.com/b' } })).id;
	});

	afterAll(async () => {
		await prisma.project.deleteMany({ where: { user_id: userId } });
		await prisma.user.deleteMany({ where: { id: userId } });
		await prisma.$disconnect();
	});

	it('list·find — 그 project의 것만 id 내림차순. status·destination_id·event_id로 거르고 시도 기록을 같이 준다', async () => {
		const failed = await create(projectId, 'failed');
		const dead = await create(projectId, 'dead', destinationB);
		await create(otherProjectId, 'dead');
		await prisma.delivery_attempt.create({ data: { delivery_id: failed.id, attempt_no: 1, trigger: 'initial', status_code: 503, duration_ms: 3 } });

		// 건수는 list와 같은 조건. 다른 project의 dead는 세지 않는다
		expect(await deliveries.count(projectId, {})).toBe(2);
		expect(await deliveries.count(projectId, { status: 'dead' })).toBe(1);
		expect(await deliveries.count(projectId, { destination_id: destinationA })).toBe(1);
		expect(await deliveries.count(projectId, { event_id: failed.event_id })).toBe(1);

		const all = await deliveries.list(projectId, {}, null, 100);
		expect(all.map((d) => d.id)).toEqual([dead.id, failed.id]);
		expect((await deliveries.list(projectId, {}, dead.id, 100)).map((d) => d.id)).toEqual([failed.id]);
		expect((await deliveries.list(projectId, { status: 'dead' }, null, 100)).map((d) => d.id)).toEqual([dead.id]);
		expect((await deliveries.list(projectId, { destination_id: destinationA }, null, 100)).map((d) => d.id)).toEqual([failed.id]);
		expect((await deliveries.list(projectId, { event_id: failed.event_id }, null, 100)).map((d) => d.id)).toEqual([failed.id]);

		const detail = await deliveries.find(projectId, failed.id);
		expect(detail!.attempts.map((a) => a.status_code)).toEqual([503]);
		expect(await deliveries.find(otherProjectId, failed.id)).toBeNull();
	});

	it('find — 시도의 응답 본문을 복호화해 준다. 응답이 없는 시도는 null이다', async () => {
		const failed = await create(projectId, 'failed');
		const attempt = (attempt_no: number, data: object) => prisma.delivery_attempt.create({ data: { delivery_id: failed.id, attempt_no, trigger: 'automatic', duration_ms: 3, ...data } });
		await attempt(1, { status_code: 503, response_body: encryptText(cipher, 'busy') });
		await attempt(2, { error: 'timeout' });

		const detail = await deliveries.find(projectId, failed.id);
		expect(detail!.attempts.map((a) => [a.attempt_no, a.status_code, a.error, a.response_body])).toEqual([
			[1, 503, null, 'busy'],
			[2, null, 'timeout', null],
		]);
	});

	it('find — 응답 본문 암호문이 변조됐으면 던진다', async () => {
		const failed = await create(projectId, 'failed');
		await prisma.delivery_attempt.create({ data: { delivery_id: failed.id, attempt_no: 1, trigger: 'initial', status_code: 503, duration_ms: 3, response_body: new Uint8Array(randomBytes(40)) } });
		await expect(deliveries.find(projectId, failed.id)).rejects.toThrow();
	});

	it('markRetry — pending이 아니면 pending으로 돌린다. pending이면 그대로, 타 project면 not_found', async () => {
		const dead = await create(projectId, 'dead');
		expect(await deliveries.markRetry(projectId, dead.id, NONE)).toMatchObject({ id: dead.id, status: 'pending', next_attempt_at: null, attempt: 1 });
		expect(await deliveries.markRetry(projectId, dead.id, NONE)).toBe('pending');
		expect(await deliveries.markRetry(otherProjectId, dead.id, NONE)).toBe('not_found');
	});

	it('markRetry·findHeld — expiredBefore보다 먼저 만든 것은 돌리지 않고 expired, held도 null', async () => {
		const old = new Date('2026-10-01T00:00:00Z');
		const cutoff = new Date('2026-10-02T00:00:00Z');
		const dead = await create(projectId, 'dead', destinationA, old);
		expect(await deliveries.markRetry(projectId, dead.id, cutoff)).toBe('expired');
		expect(await status(dead.id)).toBe('dead');
		const held = await create(projectId, 'held', destinationA, old);
		expect(await deliveries.findHeld(projectId, held.id, cutoff)).toBeNull();
		expect(await deliveries.findHeld(projectId, held.id, old)).toEqual({ paused: false });
		// 다른 held·canceled 일괄 재시도 테스트가 고르지 않게 성공으로 닫는다
		await prisma.delivery.update({ where: { id: held.id }, data: { status: 'succeeded' } });
	});

	it('findHeld·findOwner — held인 것만 알려 주고, 연결이 멈춰 있거나 project가 정지돼 있으면 paused다. 주인의 플랜을 준다', async () => {
		const source = await prisma.source.create({ data: { project_id: projectId, slug: newSlug(), name: 's' } });
		const connection = await prisma.connection.create({ data: { source_id: source.id, destination_id: destinationA, paused_at: new Date() } });
		const held = await create(projectId, 'held');
		await prisma.delivery.update({ where: { id: held.id }, data: { connection_id: connection.id } });
		const loose = await create(projectId, 'held');
		const dead = await create(projectId, 'dead');

		expect(await deliveries.findHeld(projectId, held.id, NONE)).toEqual({ paused: true });
		// 연결이 없는(지워진) 것은 멈춰 있지 않다
		expect(await deliveries.findHeld(projectId, loose.id, NONE)).toEqual({ paused: false });
		expect(await deliveries.findHeld(projectId, dead.id, NONE)).toBeNull();
		expect(await deliveries.findHeld(otherProjectId, held.id, NONE)).toBeNull();

		// held 일괄 재시도는 지금 보낼 수 있는 것만 고른다
		expect(await deliveries.markBulkRetry(projectId, { status: 'held' }, 10)).toEqual([loose.id]);
		expect(await status(held.id)).toBe('held');

		await prisma.connection.update({ where: { id: connection.id }, data: { paused_at: null } });
		expect(await deliveries.findHeld(projectId, held.id, NONE)).toEqual({ paused: false });
		await prisma.project.update({ where: { id: projectId }, data: { suspended_at: new Date() } });
		expect(await deliveries.findHeld(projectId, held.id, NONE)).toEqual({ paused: true });
		expect(await deliveries.markBulkRetry(projectId, { status: 'held' }, 10)).toEqual([]);
		await prisma.project.update({ where: { id: projectId }, data: { suspended_at: null } });
		expect(await deliveries.markBulkRetry(projectId, { status: 'held' }, 10)).toEqual([held.id]);

		expect(await deliveries.findOwner(projectId)).toEqual({ user_id: userId, plan: 'pro' });
	});

	it('markBulkRetry — 조건에 맞는 것만 limit개(id 오름차순) pending으로 돌리고 id를 준다', async () => {
		const old = await create(projectId, 'canceled', destinationA, new Date('2026-01-01T00:00:00Z'));
		const a = await create(projectId, 'canceled');
		const b = await create(projectId, 'canceled');
		const c = await create(projectId, 'canceled');
		const other = await create(projectId, 'canceled', destinationB);
		await create(otherProjectId, 'canceled');

		const filter = { status: 'canceled' as const, destination_id: destinationA, created_after: new Date('2026-06-01T00:00:00Z') };
		expect(await deliveries.markBulkRetry(projectId, filter, 2)).toEqual([a.id, b.id]);
		expect(await deliveries.markBulkRetry(projectId, filter, 10)).toEqual([c.id]);
		expect(await deliveries.markBulkRetry(projectId, filter, 10)).toEqual([]);
		expect(await status(old.id)).toBe('canceled');
		expect(await status(other.id)).toBe('canceled');
	});

	it('cancel — pending·failed·held만 canceled로. 끝난 것은 closed, 타 project는 not_found', async () => {
		const failed = await create(projectId, 'failed');
		expect(await deliveries.cancel(projectId, failed.id)).toMatchObject({ id: failed.id, status: 'canceled', next_attempt_at: null });
		expect(await deliveries.cancel(projectId, failed.id)).toBe('closed');
		expect(await deliveries.cancel(projectId, (await create(projectId, 'succeeded')).id)).toBe('closed');
		expect(await deliveries.cancel(otherProjectId, failed.id)).toBe('not_found');
	});
});
