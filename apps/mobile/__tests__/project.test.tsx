import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { http, HttpResponse } from 'msw';
import { signOut } from '@/features/auth/session';
import { getProjectId, setProjectId, setToken } from '@/shared/api/token';
import { renderApp } from '../test/render-app';
import { project, server, url } from '../test/server';

const projects = (...list: ReturnType<typeof project>[]) => http.get(url('/projects'), () => HttpResponse.json({ data: list, next_cursor: null }));
const header = () => screen.findByLabelText('프로젝트 선택');

beforeEach(async () => {
	await setToken('jwt');
});
afterEach(async () => {
	await signOut();
});

describe('지금 프로젝트', () => {
	it('기억한 ID의 프로젝트를 헤더에 보인다', async () => {
		server.use(projects(project(1, 'alpha'), project(2, 'beta')));
		await setProjectId('2');
		await renderApp();
		expect(await screen.findByText('beta ▾')).toBeOnTheScreen();
	});

	it('기억한 ID가 없거나 사라졌으면 첫 프로젝트', async () => {
		server.use(projects(project(1, 'alpha'), project(2, 'beta')));
		await setProjectId('99');
		await renderApp();
		expect(await screen.findByText('alpha ▾')).toBeOnTheScreen();
	});

	it('목록을 읽는 중이면 …, 비었으면 프로젝트 없음', async () => {
		// 응답을 테스트가 풀어 줄 때까지 붙잡는다(타이머를 쓰지 않게)
		let release = () => {};
		const gate = new Promise<void>((resolve) => (release = resolve));
		server.use(
			http.get(url('/projects'), async () => {
				await gate;
				return HttpResponse.json({ data: [], next_cursor: null });
			}),
		);
		await renderApp();
		expect(await screen.findByText('… ▾')).toBeOnTheScreen();
		release();
		expect(await screen.findByText('프로젝트 없음 ▾')).toBeOnTheScreen();
	});

	it('목록 읽기가 실패하면 헤더는 프로젝트, 시트에 오류 문구', async () => {
		server.use(http.get(url('/projects'), () => HttpResponse.json({}, { status: 500 })));
		await renderApp();
		expect(await screen.findByText('프로젝트 ▾')).toBeOnTheScreen();
		await fireEvent.press(await header());
		expect(await screen.findByText('프로젝트 목록을 불러오지 못했습니다.')).toBeOnTheScreen();
	});
});

describe('프로젝트 시트', () => {
	it('고르면 헤더가 바뀌고 시트가 닫히며 ID를 저장한다', async () => {
		server.use(projects(project(1, 'alpha'), project(2, 'beta')));
		await renderApp();
		await screen.findByText('alpha ▾');
		await fireEvent.press(await header());
		await fireEvent.press(await screen.findByText('beta'));
		expect(await screen.findByText('beta ▾')).toBeOnTheScreen();
		expect(screen.queryByText('새 프로젝트')).toBeNull();
		await waitFor(async () => expect(await getProjectId()).toBe('2'));
	});

	it('빈 이름(공백만)은 만들 수 없다', async () => {
		await renderApp();
		await fireEvent.press(await header());
		await fireEvent.changeText(await screen.findByLabelText('새 프로젝트 이름'), '   ');
		expect(screen.getByRole('button', { name: '만들기' })).toBeDisabled();
	});

	it('새 프로젝트: trim한 이름으로 만들고 그 프로젝트를 고른다', async () => {
		let list = [project(1, 'default')];
		let body: unknown;
		server.use(
			http.get(url('/projects'), () => HttpResponse.json({ data: list, next_cursor: null })),
			http.post(url('/projects'), async ({ request }) => {
				body = await request.json();
				const created = project(5, 'shop');
				list = [...list, created];
				return HttpResponse.json(created);
			}),
		);
		await renderApp();
		await screen.findByText('default ▾');
		await fireEvent.press(await header());
		await fireEvent.changeText(await screen.findByLabelText('새 프로젝트 이름'), '  shop ');
		await fireEvent.press(screen.getByRole('button', { name: '만들기' }));
		expect(await screen.findByText('shop ▾')).toBeOnTheScreen();
		expect(body).toEqual({ name: 'shop' });
		await waitFor(async () => expect(await getProjectId()).toBe('5'));
	});

	it('만들기가 실패하면 백엔드 message를 보여 준다', async () => {
		server.use(http.post(url('/projects'), () => HttpResponse.json({ code: 'LIMIT', message: '프로젝트 상한에 도달했습니다.' }, { status: 403 })));
		await renderApp();
		await fireEvent.press(await header());
		await fireEvent.changeText(await screen.findByLabelText('새 프로젝트 이름'), 'x');
		await fireEvent.press(screen.getByRole('button', { name: '만들기' }));
		expect(await screen.findByText('프로젝트 상한에 도달했습니다.')).toBeOnTheScreen();
	});

	it('바깥을 누르면 닫힌다', async () => {
		await renderApp();
		await fireEvent.press(await header());
		await fireEvent.press(await screen.findByLabelText('닫기'));
		await waitFor(() => expect(screen.queryByText('새 프로젝트')).toBeNull());
	});
});
