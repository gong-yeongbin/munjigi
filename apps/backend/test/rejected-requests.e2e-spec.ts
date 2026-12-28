import { createHmac, randomBytes } from 'node:crypto';
import { Logger } from '@nestjs/common';
import { CipherService } from '@/infra/cipher/cipher.service';
import { encryptJson } from '@/infra/cipher/encrypted-column';
import type { RejectedRequestPageDto } from '@/modules/rejected-requests/dto/rejected-request.dto';
import { newSlug } from '@/modules/sources/domain/slug';
import { createTestApp, errorOf, type LoggedIn, type TestApp } from './support';

describe('rejected-requests (e2e)', () => {
	let t: TestApp;
	let owner: LoggedIn;
	let outsider: LoggedIn;
	let projectId: number;
	let otherProjectId: number;
	// 서명 검증이 켜진 소스, 연결이 없는 소스
	let signed: { id: number; slug: string };
	let lonely: { id: number; slug: string };
	const SECRET = 'whsec_e2e';

	const auth = (who: LoggedIn) => ({ Authorization: `Bearer ${who.token}` });
	const path = (project: number, query = '') => `/projects/${project}/rejected-requests${query}`;
	const list = async (query = '', as = owner) => (await t.http().get(path(projectId, query)).set(auth(as)).expect(200)).body as RejectedRequestPageDto;
	const send = (slug: string, body: string) => t.http().post(`/in/${slug}`).set('Content-Type', 'application/json').send(body);

	beforeAll(async () => {
		t = await createTestApp();
		[owner, outsider] = [await t.login(), await t.login()];
		await t.prisma.user.update({ where: { id: owner.user_id }, data: { plan: 'pro' } });
		projectId = (await t.prisma.project.create({ data: { user_id: owner.user_id, name: 'shop' } })).id;
		otherProjectId = (await t.prisma.project.create({ data: { user_id: owner.user_id, name: 'blog' } })).id;

		lonely = await t.prisma.source.create({ data: { project_id: projectId, slug: newSlug(), name: 'lonely' }, select: { id: true, slug: true } });
		signed = await t.prisma.source.create({ data: { project_id: projectId, slug: newSlug(), name: 'signed' }, select: { id: true, slug: true } });
		const destination = await t.prisma.destination.create({ data: { project_id: projectId, name: 'd', url: 'https://example.com/hook' } });
		await t.prisma.connection.create({ data: { source_id: signed.id, destination_id: destination.id } });
		await t
			.http()
			.patch(`/projects/${projectId}/sources/${signed.id}`)
			.set(auth(owner))
			.send({ signing_secret: SECRET, signature_config: { header: 'X-Signature' } })
			.expect(200);

		// 실제 수신 경로로 거부를 만든다: 서명 불일치, 서명 헤더 없음, 연결 없음
		await send(signed.slug, '{"n":1}').set('X-Signature', 'deadbeef').expect(401);
		await send(signed.slug, '{"n":2}').expect(401);
		await send(lonely.slug, '{"n":3}').expect(409);
	});

	afterAll(() => t.close());

	it('거부된 요청을 최근 것부터 준다. 사유·헤더·크기가 있고 본문은 없다.', async () => {
		const page = await list('', owner);

		expect(page.next_cursor).toBeNull();
		expect(page.total).toBe(3);
		expect(page.data.map((r) => [r.source_id, r.reason])).toEqual([
			[lonely.id, 'no_connection'],
			[signed.id, 'signature_missing'],
			[signed.id, 'signature_mismatch'],
		]);
		const mismatch = page.data[2]!;
		expect(mismatch).toMatchObject({ project_id: projectId, size: 7, headers: { 'x-signature': 'deadbeef', 'content-type': 'application/json' } });
		expect(typeof mismatch.id).toBe('string');
		expect(mismatch).not.toHaveProperty('body');
		for (const row of page.data) expect(Object.keys(row).sort()).toEqual(['expired', 'headers', 'id', 'project_id', 'reason', 'received_at', 'size', 'source_id']);
	});

	it('헤더를 복호화하지 못하면 500 internal_error. 로그를 남긴다', async () => {
		const broken = await t.prisma.rejected_request.create({ data: { project_id: projectId, source_id: signed.id, reason: 'signature_mismatch', headers: new Uint8Array(randomBytes(40)), size: 2 } });
		const error = vi.spyOn(Logger.prototype, 'error');
		try {
			const response = await t.http().get(path(projectId)).set(auth(owner)).expect(500);
			expect(response.body).toEqual({ code: 'internal_error', message: '서버 오류가 발생했습니다.' });
			expect(error.mock.calls.some(([entry]) => (entry as { user_id?: number }).user_id === owner.user_id && (entry as { err?: unknown }).err instanceof Error)).toBe(true);
		} finally {
			error.mockRestore();
			await t.prisma.rejected_request.delete({ where: { id: broken.id } });
		}
	});

	it('서명이 맞아 받은 요청은 목록에 없다', async () => {
		const body = '{"n":4}';
		await send(signed.slug, body).set('X-Signature', createHmac('sha256', SECRET).update(body).digest('hex')).expect(200);
		expect((await list()).data).toHaveLength(3);
	});

	it('source_id·reason으로 거른다. 총 건수도 같은 필터로 센다. 모르는 reason은 400', async () => {
		const bySource = await list(`?source_id=${signed.id}`);
		expect(bySource.data.map((r) => r.reason)).toEqual(['signature_missing', 'signature_mismatch']);
		expect(bySource.total).toBe(2);
		const byReason = await list('?reason=no_connection');
		expect(byReason.data.map((r) => r.source_id)).toEqual([lonely.id]);
		expect(byReason.total).toBe(1);
		expect(await list(`?source_id=${lonely.id}&reason=signature_mismatch`)).toEqual({ data: [], next_cursor: null, total: 0 });

		const bad = await t.http().get(path(projectId, '?reason=whatever')).set(auth(owner)).expect(400);
		expect(errorOf(bad)).toMatchObject({ code: 'validation_failed', details: [{ field: 'reason' }] });
	});

	it('목록 커서로 두 페이지 순회 후 next_cursor null. 총 건수는 첫 쪽에만 있고 커서 쪽은 null', async () => {
		const first = await list('?limit=2');
		const second = await list(`?limit=2&cursor=${first.next_cursor}`);

		expect([...first.data, ...second.data].map((r) => r.reason)).toEqual(['no_connection', 'signature_missing', 'signature_mismatch']);
		expect(second.next_cursor).toBeNull();
		expect(first.total).toBe(3);
		expect(second.data).toHaveLength(1);
		expect(second.total).toBeNull();
	});

	it('Swagger 목록 응답에 total(nullable)이 있다', async () => {
		const schemas = ((await t.http().get('/docs-json').expect(200)).body as { components: { schemas: Record<string, { properties: Record<string, unknown> }> } }).components.schemas;
		expect(Object.keys(schemas.RejectedRequestDto!.properties).filter((k) => k.endsWith('_enc'))).toEqual([]);
		const properties = schemas.RejectedRequestPageDto!.properties;
		expect(Object.keys(properties)).toEqual(['data', 'next_cursor', 'total']);
		expect(properties.total).toMatchObject({ type: 'number', nullable: true });
	});

	it('다른 project에서는 보이지 않고, 남의 project는 404, 토큰이 없으면 401', async () => {
		const other = (await t.http().get(path(otherProjectId)).set(auth(owner)).expect(200)).body as RejectedRequestPageDto;
		expect(other).toEqual({ data: [], next_cursor: null, total: 0 });

		await t.http().get(path(projectId)).set(auth(outsider)).expect(404);
		await t.http().get(path(projectId)).expect(401);
	});

	it('소스를 지워도 기록은 남고 source_id가 null이 된다', async () => {
		await t.http().delete(`/projects/${projectId}/sources/${lonely.id}`).set(auth(owner)).expect(204);

		const page = await list('?reason=no_connection');
		expect(page.data.map((r) => r.source_id)).toEqual([null]);
	});

	it('플랜 보존일이 지난 것은 목록에 expired로 남기고 헤더를 비운다', async () => {
		// pro는 7일. 8일 전에 받은 것
		const received_at = new Date(Date.now() - 8 * 24 * 60 * 60 * 1_000);
		const old = await t.prisma.rejected_request.create({ data: { project_id: projectId, source_id: signed.id, reason: 'signature_missing', headers: encryptJson(t.app.get(CipherService), { 'x-old': '1' }), size: 4, received_at } });
		try {
			const page = await list('');
			expect(page.data.find((r) => String(r.id) === String(old.id))).toMatchObject({ reason: 'signature_missing', headers: {}, size: 4, expired: true });
			expect(page.data.filter((r) => String(r.id) !== String(old.id)).every((r) => !r.expired)).toBe(true);
		} finally {
			await t.prisma.rejected_request.delete({ where: { id: old.id } });
		}
	});
});
