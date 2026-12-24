import { http, HttpResponse } from 'msw';
import { loginWithGoogle } from '@/features/auth/api';
import { createProject, listProjects } from '@/features/projects/api';
import { project, server, url } from '../test/server';

describe('API 함수', () => {
	it('loginWithGoogle: POST /auth/google {id_token}, project_name 없이 보내고 access_token을 돌려준다', async () => {
		let body: unknown;
		server.use(
			http.post(url('/auth/google'), async ({ request }) => {
				body = await request.json();
				return HttpResponse.json({ access_token: 'jwt-1' });
			}),
		);
		expect(await loginWithGoogle('id-1')).toBe('jwt-1');
		expect(body).toEqual({ id_token: 'id-1' });
	});

	it('listProjects: limit=200으로 읽어 data를 돌려준다', async () => {
		let limit: string | null = null;
		server.use(
			http.get(url('/projects'), ({ request }) => {
				limit = new URL(request.url).searchParams.get('limit');
				return HttpResponse.json({ data: [project(3, 'a')], next_cursor: null });
			}),
		);
		expect(await listProjects()).toEqual([project(3, 'a')]);
		expect(limit).toBe('200');
	});

	it('createProject: POST /projects {name}', async () => {
		let body: unknown;
		server.use(
			http.post(url('/projects'), async ({ request }) => {
				body = await request.json();
				return HttpResponse.json(project(9, 'new'));
			}),
		);
		expect(await createProject('new')).toEqual(project(9, 'new'));
		expect(body).toEqual({ name: 'new' });
	});
});
