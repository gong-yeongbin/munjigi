import { createTestApp, errorOf, type TestApp } from './support';

describe('users (e2e)', () => {
	let t: TestApp;

	beforeAll(async () => {
		t = await createTestApp();
	});

	afterAll(() => t.close());

	describe('GET /users/me', () => {
		it('로그인한 user를 돌려준다', async () => {
			const { token, user_id, profile } = await t.login();

			const response = await t.http().get('/users/me').set('Authorization', `Bearer ${token}`).expect(200);

			const user = await t.prisma.user.findUniqueOrThrow({ where: { id: user_id } });
			expect(response.body).toEqual({
				id: user_id,
				email: profile.email,
				name: profile.name,
				avatar_url: profile.picture,
				plan: 'free',
				is_admin: false,
				created_at: user.created_at.toISOString(),
				updated_at: user.updated_at.toISOString(),
			});
		});

		it('토큰이 없으면 401 unauthenticated', async () => {
			const response = await t.http().get('/users/me').expect(401);
			expect(errorOf(response).code).toBe('unauthenticated');
		});
	});

	describe('DELETE /users/me', () => {
		it('계정과 프로젝트·identity를 지우고 204. 같은 토큰은 이후 401, 같은 구글 계정으로 다시 로그인하면 새 계정', async () => {
			const { token, user_id, profile } = await t.login();
			const auth = { Authorization: `Bearer ${token}` };
			const project = await t.http().post('/projects').set(auth).send({ name: 'gone' }).expect(201);
			const projectId = (project.body as { id: number }).id;

			await t.http().delete('/users/me').set(auth).expect(204);

			expect(await t.prisma.user.count({ where: { id: user_id } })).toBe(0);
			expect(await t.prisma.user_identity.count({ where: { user_id } })).toBe(0);
			expect(await t.prisma.project.count({ where: { id: projectId } })).toBe(0);
			// 서명은 맞는 토큰이지만 계정이 없다. project 경로도 404가 아니라 401
			for (const path of ['/users/me', '/projects', `/projects/${projectId}/sources`]) {
				const response = await t.http().get(path).set(auth).expect(401);
				expect(errorOf(response).code).toBe('unauthenticated');
			}

			const again = await t.http().post('/auth/google').send({ id_token: `google:${profile.sub.slice('sub-'.length)}` }).expect(200);
			const fresh = await t.prisma.user.findUniqueOrThrow({ where: { email: profile.email }, select: { id: true } });
			expect(fresh.id).not.toBe(user_id);
			await t.http().get('/users/me').set('Authorization', `Bearer ${(again.body as { access_token: string }).access_token}`).expect(200);
		});

		it('남의 계정은 건드리지 않는다', async () => {
			const me = await t.login();
			const other = await t.login();

			await t.http().delete('/users/me').set('Authorization', `Bearer ${me.token}`).expect(204);

			expect(await t.prisma.user.count({ where: { id: other.user_id } })).toBe(1);
			await t.http().get('/users/me').set('Authorization', `Bearer ${other.token}`).expect(200);
		});

		it('구독 중이면 409 subscription_conflict이고 지우지 않는다', async () => {
			const { token, user_id } = await t.login();
			const start = new Date('2026-12-01T00:00:00Z');
			await t.prisma.subscription.create({
				data: { user_id, plan: 'pro', status: 'active', customer_key: `e2e-${user_id}`, billing_key_enc: 'x', card_issuer_code: '00', card_number_masked: '1234', current_period_start: start, current_period_end: start },
			});
			try {
				const response = await t.http().delete('/users/me').set('Authorization', `Bearer ${token}`).expect(409);
				expect(errorOf(response).code).toBe('subscription_conflict');
				expect(await t.prisma.user.count({ where: { id: user_id } })).toBe(1);
			} finally {
				await t.prisma.subscription.deleteMany({ where: { user_id } });
			}
		});

		it('토큰이 없으면 401 unauthenticated', async () => {
			const response = await t.http().delete('/users/me').expect(401);
			expect(errorOf(response).code).toBe('unauthenticated');
		});
	});
});
