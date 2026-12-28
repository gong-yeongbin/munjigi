import { randomUUID } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '@/infra/prisma/prisma.service';
import { PrismaUserRepository } from './prisma-user.repository';

const BYTES = new Uint8Array([1]);

// adapter는 docker compose의 postgres 위에서 통합으로 본다(`pnpm docker:up && pnpm db:deploy` 선행).
describe('PrismaUserRepository (통합)', () => {
	const prisma = new PrismaService(new ConfigService({ DATABASE_URL: process.env.DATABASE_URL }));
	const users = new PrismaUserRepository(prisma);
	const created: number[] = [];

	// user와 그 아래 전부(identity·project·source·event·usage_period)를 만든다
	async function account(): Promise<{ userId: number; projectId: number; eventId: bigint }> {
		const user = await prisma.user.create({
			data: {
				email: `${randomUUID()}@test.munjigi.local`,
				name: '테스트',
				identities: { create: { provider: 'google', provider_user_id: randomUUID() } },
				usage_periods: { create: { period_start: new Date('2026-12-01') } },
			},
		});
		created.push(user.id);
		const project = await prisma.project.create({ data: { user_id: user.id, name: 'p', sources: { create: { slug: randomUUID().replaceAll('-', '').slice(0, 20), name: 's' } } }, include: { sources: true } });
		const event = await prisma.event.create({
			data: { project_id: project.id, source_id: project.sources[0]!.id, idempotency_key: randomUUID(), method: 'POST', path: BYTES, query: BYTES, source_ip: BYTES, headers: BYTES, body: BYTES, size: 1, verified: false },
		});
		return { userId: user.id, projectId: project.id, eventId: event.id };
	}

	afterAll(async () => {
		await prisma.subscription.deleteMany({ where: { user_id: { in: created } } });
		await prisma.project.deleteMany({ where: { user_id: { in: created } } });
		await prisma.usage_period.deleteMany({ where: { user_id: { in: created } } });
		await prisma.user_identity.deleteMany({ where: { user_id: { in: created } } });
		await prisma.user.deleteMany({ where: { id: { in: created } } });
		await prisma.$disconnect();
	});

	it('id로 user 행을 찾는다', async () => {
		const { userId } = await account();
		expect(await users.findById(userId)).toMatchObject({ id: userId, name: '테스트', avatar_url: null });
	});

	it('없는 id는 null', async () => {
		expect(await users.findById(2147483647)).toBeNull();
	});

	it('deleteAccount — user와 identity·usage_period·project(아래 이벤트까지)를 지우고, 다른 user는 그대로 둔다', async () => {
		const mine = await account();
		const other = await account();

		expect(await users.deleteAccount(mine.userId)).toBe('deleted');

		expect(await prisma.user.count({ where: { id: mine.userId } })).toBe(0);
		expect(await prisma.user_identity.count({ where: { user_id: mine.userId } })).toBe(0);
		expect(await prisma.usage_period.count({ where: { user_id: mine.userId } })).toBe(0);
		expect(await prisma.project.count({ where: { id: mine.projectId } })).toBe(0);
		expect(await prisma.event.count({ where: { id: mine.eventId } })).toBe(0);

		expect(await prisma.user.count({ where: { id: other.userId } })).toBe(1);
		expect(await prisma.user_identity.count({ where: { user_id: other.userId } })).toBe(1);
		expect(await prisma.event.count({ where: { id: other.eventId } })).toBe(1);
	});

	it('deleteAccount — 없는 user는 not_found', async () => {
		expect(await users.deleteAccount(2147483647)).toBe('not_found');
	});

	it('deleteAccount — 구독 행이 있으면 subscribed이고 아무것도 지우지 않는다', async () => {
		const { userId, eventId } = await account();
		const start = new Date('2026-12-01T00:00:00Z');
		await prisma.subscription.create({
			data: { user_id: userId, plan: 'pro', status: 'active', customer_key: randomUUID(), billing_key_enc: 'x', card_issuer_code: '00', card_number_masked: '1234', current_period_start: start, current_period_end: start },
		});

		expect(await users.deleteAccount(userId)).toBe('subscribed');
		expect(await prisma.user.count({ where: { id: userId } })).toBe(1);
		expect(await prisma.event.count({ where: { id: eventId } })).toBe(1);
	});
});
