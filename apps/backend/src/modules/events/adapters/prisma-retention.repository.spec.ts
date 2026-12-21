import { randomBytes, randomUUID } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import type { Plan } from '@prisma/client';
import { PrismaService } from '@/infra/prisma/prisma.service';
import { newSlug } from '@/modules/sources/domain/slug';
import { RetentionRunner } from '../retention.runner';
import { PrismaRetentionRepository } from './prisma-retention.repository';

const DAY = 24 * 60 * 60 * 1_000;

// adapter는 docker compose의 postgres 위에서 통합으로 본다(`pnpm docker:up && pnpm db:deploy` 선행)
describe('PrismaRetentionRepository (통합)', () => {
	const prisma = new PrismaService(new ConfigService({ DATABASE_URL: process.env.DATABASE_URL }));
	const retention = new PrismaRetentionRepository(prisma);
	const runner = new RetentionRunner(retention);
	// 보존 삭제는 플랜 전체를 대상으로 하므로 실제 지금 시각으로 돌리면 같은 DB의 다른 테스트가 만든 오래된 event까지 지운다
	// (고정 날짜를 쓰는 테스트가 그렇게 깨졌다). 아무 데이터도 없는 먼 과거를 "지금"으로 삼아 이 테스트의 행만 걸리게 한다
	const now = new Date('2000-03-01T00:00:00Z');
	const orgs: number[] = [];

	// 플랜별 조직 하나에 project·source·destination·연결을 만들고, daysAgo일 전에 받은 event(delivery·attempt 포함)와 거부 기록을 하나씩 만든다
	// 받은 내용(암호문 컬럼)은 지울 때 보지 않으므로 아무 바이트면 된다
	async function setup(plan: Plan, daysAgo: number[]) {
		const enc = () => new Uint8Array(randomBytes(30));
		const org = await prisma.user.create({ data: { email: `u-${Date.now().toString(36)}${Math.random().toString(36).slice(2)}@test.munjigi.local`, name: `retention ${plan}`, plan } });
		orgs.push(org.id);
		const project = await prisma.project.create({ data: { user_id: org.id, name: 'p' } });
		const source = await prisma.source.create({ data: { project_id: project.id, slug: newSlug(), name: 's' } });
		const destination = await prisma.destination.create({ data: { project_id: project.id, name: 'd', url: 'https://example.com' } });
		const events = new Map<number, bigint>();
		for (const days of daysAgo) {
			const received_at = new Date(now.getTime() - days * DAY);
			const event = await prisma.event.create({ data: { project_id: project.id, source_id: source.id, idempotency_key: `k:${randomUUID()}`, path: enc(), query: enc(), source_ip: enc(), headers: enc(), body: enc(), size: 2, received_at } });
			const delivery = await prisma.delivery.create({ data: { event_id: event.id, destination_id: destination.id, status: 'succeeded', attempt: 1 } });
			await prisma.delivery_attempt.create({ data: { delivery_id: delivery.id, attempt_no: 1, trigger: 'initial', status_code: 200, duration_ms: 1, response_body: enc() } });
			await prisma.rejected_request.create({ data: { project_id: project.id, source_id: source.id, reason: 'no_connection', headers: enc(), size: 2, received_at } });
			events.set(days, event.id);
		}
		return { project: project.id, events };
	}
	const count = (project: number) =>
		Promise.all([
			prisma.event.count({ where: { project_id: project } }),
			prisma.delivery.count({ where: { event: { project_id: project } } }),
			prisma.delivery_attempt.count({ where: { delivery: { event: { project_id: project } } } }),
			prisma.rejected_request.count({ where: { project_id: project } }),
		]);

	afterAll(async () => {
		await prisma.project.deleteMany({ where: { user_id: { in: orgs } } });
		await prisma.user.deleteMany({ where: { id: { in: orgs } } });
		await prisma.$disconnect();
	});

	it('pro(보존 7일) 조직의 8일 전 이벤트는 지우고 7일 전 것은 남긴다. delivery·attempt·거부 기록도 같이 간다. free는 3일, business는 30일', async () => {
		const pro = await setup('pro', [8, 6]);
		const free = await setup('free', [4, 2]);
		const business = await setup('business', [31, 29]);

		const deleted = await runner.run(now);
		// 같은 DB의 다른 오래된 행이 섞일 수 있어 "최소 이만큼"으로 본다
		expect(deleted.pro).toBeGreaterThanOrEqual(2);
		expect(deleted.free).toBeGreaterThanOrEqual(2);
		expect(deleted.business).toBeGreaterThanOrEqual(2);

		expect(await count(pro.project)).toEqual([1, 1, 1, 1]);
		expect(await prisma.event.findUnique({ where: { id: pro.events.get(8)! } })).toBeNull();
		expect(await prisma.event.findUnique({ where: { id: pro.events.get(6)! } })).not.toBeNull();
		expect(await count(free.project)).toEqual([1, 1, 1, 1]);
		expect(await prisma.event.findUnique({ where: { id: free.events.get(4)! } })).toBeNull();
		expect(await count(business.project)).toEqual([1, 1, 1, 1]);
		expect(await prisma.event.findUnique({ where: { id: business.events.get(31)! } })).toBeNull();
	});

	it('limit만큼만 지우고 지운 수를 준다', async () => {
		const { project } = await setup('free', [10, 10, 10]);
		const cutoff = new Date(now.getTime() - 3 * DAY);
		expect(await retention.deleteExpiredEvents('free', cutoff, 2)).toBe(2);
		expect(await prisma.event.count({ where: { project_id: project } })).toBe(1);
		expect(await retention.deleteExpiredRejections('free', cutoff, 2)).toBe(2);
		expect(await prisma.rejected_request.count({ where: { project_id: project } })).toBe(1);
	});
});
