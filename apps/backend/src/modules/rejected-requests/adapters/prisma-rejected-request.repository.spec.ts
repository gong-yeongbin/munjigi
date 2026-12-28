import { randomBytes } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import type { RejectionReason } from '@prisma/client';
import { CipherService } from '@/infra/cipher/cipher.service';
import { encryptJson } from '@/infra/cipher/encrypted-column';
import { PrismaService } from '@/infra/prisma/prisma.service';
import { newSlug } from '@/modules/sources/domain/slug';
import { PrismaRejectedRequestRepository } from './prisma-rejected-request.repository';

// adapter는 docker compose의 postgres 위에서 통합으로 본다(`pnpm docker:up && pnpm db:deploy` 선행).
describe('PrismaRejectedRequestRepository (통합)', () => {
	const config = new ConfigService({ DATABASE_URL: process.env.DATABASE_URL, ENCRYPTION_KEY: process.env.ENCRYPTION_KEY });
	const prisma = new PrismaService(config);
	const cipher = new CipherService(config);
	const rejections = new PrismaRejectedRequestRepository(prisma, cipher);
	// 만료 기준. 이보다 먼저 받은 것이 없어 만료된 것이 없다
	const NONE = new Date(0);
	let userId: number;
	let projectId: number;
	let otherProjectId: number;
	let sourceA: number;
	let sourceB: number;

	// 인그레스처럼 헤더를 암호화해 넣는다
	const record = (project_id: number, source_id: number, reason: RejectionReason) =>
		prisma.rejected_request.create({ data: { project_id, source_id, reason, headers: encryptJson(cipher, { 'x-signature': 'bad' }), size: 11 } });

	beforeAll(async () => {
		userId = (await prisma.user.create({ data: { email: `rejected-${Date.now()}@test.munjigi.local`, name: 'rejected 테스트', plan: 'pro' } })).id;
		projectId = (await prisma.project.create({ data: { user_id: userId, name: 'a' } })).id;
		otherProjectId = (await prisma.project.create({ data: { user_id: userId, name: 'b' } })).id;
		const source = async (project: number) => (await prisma.source.create({ data: { project_id: project, slug: newSlug(), name: 's' } })).id;
		[sourceA, sourceB] = [await source(projectId), await source(projectId)];

		await record(projectId, sourceA, 'signature_mismatch');
		await record(projectId, sourceA, 'no_connection');
		await record(projectId, sourceB, 'signature_mismatch');
		await record(otherProjectId, await source(otherProjectId), 'signature_mismatch');
	});

	afterAll(async () => {
		// source·rejected_request는 project를 지우면 같이 지워진다(FK cascade)
		await prisma.project.deleteMany({ where: { user_id: userId } });
		await prisma.user.delete({ where: { id: userId } });
		await prisma.$disconnect();
	});

	it('list — 그 project의 것만 id 내림차순, cursor보다 작은 것부터', async () => {
		const all = await rejections.list(projectId, {}, null, 100, NONE);
		expect(all).toHaveLength(3);
		expect(all.map((r) => r.id)).toEqual([...all.map((r) => r.id)].sort((x, y) => Number(y - x)));
		expect(all[0]).toMatchObject({ project_id: projectId, headers: { 'x-signature': 'bad' }, size: 11 });

		expect((await rejections.list(projectId, {}, all[0]!.id, 100, NONE)).map((r) => r.id)).toEqual(all.slice(1).map((r) => r.id));
		expect(await rejections.list(projectId, {}, null, 2, NONE)).toHaveLength(2);
	});

	it('list — source_id·reason으로 거른다', async () => {
		expect(await rejections.list(projectId, { source_id: sourceA }, null, 100, NONE)).toHaveLength(2);
		expect(await rejections.list(projectId, { reason: 'signature_mismatch' }, null, 100, NONE)).toHaveLength(2);
		expect((await rejections.list(projectId, { source_id: sourceA, reason: 'no_connection' }, null, 100, NONE)).map((r) => r.reason)).toEqual(['no_connection']);
	});

	it('list — expiredBefore보다 먼저 받은 것은 헤더를 복호화하지 않고 {}로 비워 expired로 준다. findPlan은 주인의 플랜', async () => {
		const all = await rejections.list(projectId, {}, null, 100, NONE);
		expect(all.every((r) => !r.expired)).toBe(true);
		const expired = await rejections.list(projectId, {}, null, 100, new Date(Date.now() + 60_000));
		expect(expired.map((r) => [r.expired, r.headers])).toEqual(all.map(() => [true, {}]));
		expect(expired[0]).toMatchObject({ reason: all[0]!.reason, size: 11 });
		expect(await rejections.findPlan(projectId)).toBe('pro');
	});

	it('count — list와 같은 조건으로 그 project의 것만 센다', async () => {
		expect(await rejections.count(projectId, {})).toBe(3);
		expect(await rejections.count(projectId, { source_id: sourceA })).toBe(2);
		expect(await rejections.count(projectId, { reason: 'signature_mismatch' })).toBe(2);
	});

	it('list — 헤더 암호문이 변조됐으면 던진다', async () => {
		const broken = await prisma.rejected_request.create({ data: { project_id: projectId, source_id: sourceA, reason: 'signature_missing', headers: new Uint8Array(randomBytes(40)), size: 3 } });
		try {
			await expect(rejections.list(projectId, {}, null, 100, NONE)).rejects.toThrow();
		} finally {
			await prisma.rejected_request.delete({ where: { id: broken.id } });
		}
	});

	it('소스를 지워도 기록은 남고 source_id가 비워진다', async () => {
		await prisma.source.delete({ where: { id: sourceB } });
		const all = await rejections.list(projectId, {}, null, 100, NONE);
		expect(all).toHaveLength(3);
		expect(all.filter((r) => r.source_id === null)).toHaveLength(1);
	});
});
