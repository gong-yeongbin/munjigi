import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { GoogleSignin } from '@react-native-google-signin/google-signin';
import { http, HttpResponse } from 'msw';
import { signOut } from '@/auth/session';
import { api } from '@/api/client';
import { queryClient } from '@/api/query-client';
import { getProjectId, getToken, setProjectId, setToken } from '@/auth/token';
import { renderApp } from '../test/render-app';
import { server, url } from '../test/server';

// 로그인 상태는 모듈 저장소라 테스트 사이에 남는다. 로그아웃 상태로 되돌린다
afterEach(async () => {
	await signOut();
	delete process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
	delete process.env.EXPO_PUBLIC_DEV_TOKEN;
});


describe('보호 라우팅', () => {
	it('토큰이 없으면 로그인 화면', async () => {
		await renderApp();
		expect(await screen.findByText('개발용 로그인')).toBeOnTheScreen();
		expect(screen.getByText('munjigi')).toBeOnTheScreen();
	});

	it('토큰이 있으면 이벤트 탭', async () => {
		await setToken('jwt');
		await renderApp();
		expect((await screen.findAllByText('이벤트')).length).toBeGreaterThan(0);
		expect(screen.getByLabelText('프로젝트 선택')).toBeOnTheScreen();
		expect(screen.queryByText('개발용 로그인')).toBeNull();
	});

	it('토큰이 있는데 로그인 화면으로 들어가면 탭으로 간다', async () => {
		await setToken('jwt');
		await renderApp('/login');
		expect(await screen.findByLabelText('프로젝트 선택')).toBeOnTheScreen();
		expect(screen.queryByText('개발용 로그인')).toBeNull();
	});

	it('API가 401을 주면 로그인 화면으로 간다', async () => {
		server.use(http.get(url('/projects'), () => HttpResponse.json({ code: 'UNAUTHORIZED', message: 'x' }, { status: 401 })));
		await setToken('expired');
		await renderApp();
		expect(await screen.findByText('개발용 로그인')).toBeOnTheScreen();
		expect(await getToken()).toBeNull();
	});

	it('탭이 뜬 뒤 요청이 401이면 토큰·선택 프로젝트·캐시를 지우고 로그인 화면, 요청은 거부', async () => {
		await setToken('jwt');
		await setProjectId('1');
		await renderApp();
		await screen.findByText('default ▾');
		expect(queryClient.getQueryData(['projects'])).toBeDefined();
		server.use(http.get(url('/me'), () => HttpResponse.json({ code: 'unauthenticated', message: 'x' }, { status: 401 })));
		await expect(api.get('/me')).rejects.toBeInstanceOf(Error);
		expect(await screen.findByText('개발용 로그인')).toBeOnTheScreen();
		expect(screen.queryByText('전달')).toBeNull();
		expect(await getToken()).toBeNull();
		expect(await getProjectId()).toBeNull();
		expect(queryClient.getQueryData(['projects'])).toBeUndefined();
	});

	it.each([403, 500])('%i 오류는 토큰과 선택 프로젝트를 두고 탭에 머문다', async (status) => {
		await setToken('jwt');
		await setProjectId('1');
		await renderApp();
		await screen.findByText('default ▾');
		server.use(http.get(url('/me'), () => HttpResponse.json({ code: 'x', message: 'x' }, { status })));
		await expect(api.get('/me')).rejects.toBeInstanceOf(Error);
		expect(screen.getByText('전달')).toBeOnTheScreen();
		expect(await getToken()).toBe('jwt');
		expect(await getProjectId()).toBe('1');
	});
});

describe('로그인 화면', () => {
	it('client ID가 없으면 개발용 로그인: EXPO_PUBLIC_DEV_TOKEN을 저장하고 탭으로', async () => {
		process.env.EXPO_PUBLIC_DEV_TOKEN = 'seed-jwt';
		jest.mocked(GoogleSignin.configure).mockClear();
		await renderApp();
		await fireEvent.press(await screen.findByText('개발용 로그인'));
		expect(await screen.findByLabelText('프로젝트 선택')).toBeOnTheScreen();
		expect(await getToken()).toBe('seed-jwt');
		expect(screen.queryByText('Google로 계속')).toBeNull();
		expect(GoogleSignin.configure).not.toHaveBeenCalled(); // 구글 모듈을 쓰지 않았다
	});

	it('개발용 토큰이 없으면 dev', async () => {
		await renderApp();
		await fireEvent.press(await screen.findByText('개발용 로그인'));
		await waitFor(async () => expect(await getToken()).toBe('dev'));
	});

	it('client ID가 있으면 Google로 계속: 성공하면 받은 JWT를 저장하고 탭으로', async () => {
		process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID = 'web-client';
		await renderApp();
		expect(screen.queryByText('개발용 로그인')).toBeNull();
		await fireEvent.press(await screen.findByText('Google로 계속'));
		expect(await screen.findByLabelText('프로젝트 선택')).toBeOnTheScreen();
		expect(await getToken()).toBe('jwt-google');
		expect(GoogleSignin.configure).toHaveBeenCalledWith({ webClientId: 'web-client' });
	});

	it('사용자가 구글 창을 닫으면 오류 없이 로그인 화면에 남는다', async () => {
		process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID = 'web-client';
		jest.mocked(GoogleSignin.signIn).mockResolvedValueOnce({ type: 'cancelled', data: null });
		await renderApp();
		await fireEvent.press(await screen.findByText('Google로 계속'));
		await waitFor(() => expect(GoogleSignin.signIn).toHaveBeenCalled());
		expect(screen.getByText('Google로 계속')).toBeOnTheScreen();
		// 랜딩 기능 문구에도 '실패'가 있어 오류 문구 두 가지를 콕 집어 본다
		for (const message of ['구글 로그인에 실패했습니다.', '요청에 실패했습니다.']) expect(screen.queryByText(message)).toBeNull();
		expect(await getToken()).toBeNull();
	});

	it('구글 쪽이 실패하면 구글 로그인 실패 문구', async () => {
		process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID = 'web-client';
		jest.mocked(GoogleSignin.signIn).mockRejectedValueOnce(new Error('PLAY_SERVICES_NOT_AVAILABLE'));
		await renderApp();
		await fireEvent.press(await screen.findByText('Google로 계속'));
		expect(await screen.findByText('구글 로그인에 실패했습니다.')).toBeOnTheScreen();
	});

	it('로그인 요청이 401이면 로그인 화면에 머물고 그 message를 보여 준다', async () => {
		process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID = 'web-client';
		server.use(http.post(url('/auth/google'), () => HttpResponse.json({ code: 'unauthenticated', message: '구글 토큰이 유효하지 않습니다.' }, { status: 401 })));
		await renderApp();
		await fireEvent.press(await screen.findByText('Google로 계속'));
		expect(await screen.findByText('구글 토큰이 유효하지 않습니다.')).toBeOnTheScreen();
		expect(screen.getAllByText('Google로 계속')).toHaveLength(1);
		expect(await getToken()).toBeNull();
	});
});

describe('하단 탭', () => {
	it('네 탭이 Ionicons 아이콘과 함께 보이고, 누르면 그 화면 제목과 헤더의 프로젝트 이름이 보인다', async () => {
		await setToken('jwt');
		await renderApp();
		await screen.findByText('default ▾');
		// 탭 바는 아이콘을 활성·비활성 두 벌 그린다. 아이콘 종류가 넷이면 된다
		expect(new Set(screen.getAllByTestId(/^tab-icon-/).map((icon) => icon.props.testID))).toEqual(new Set(['tab-icon-pulse-outline', 'tab-icon-paper-plane-outline', 'tab-icon-git-network-outline', 'tab-icon-ellipsis-horizontal']));
		// 하단 탭은 연 화면을 가린 채 마운트해 둔다. 보이는 헤더는 늘 하나이고, 가려진 것까지 세면 탭을 새로 열 때마다 하나씩 늘어야 네 탭 모두에 헤더가 있다
		expect(screen.getAllByText('default ▾')).toHaveLength(1);
		for (const [title, headers] of [['전달', 2], ['연결', 3], ['더보기', 4], ['이벤트', 4]] as const) {
			await fireEvent.press(screen.getByRole('button', { name: new RegExp(title) }));
			await waitFor(() => expect(screen.getAllByText(title).length).toBeGreaterThanOrEqual(2));
			expect(screen.getAllByText('default ▾')).toHaveLength(1);
			expect(screen.getAllByText('default ▾', { includeHiddenElements: true })).toHaveLength(headers);
		}
	});

	it('더보기의 로그아웃은 토큰을 지우고 로그인 화면으로', async () => {
		await setToken('jwt');
		await renderApp();
		await screen.findByLabelText('프로젝트 선택');
		await fireEvent.press(screen.getByRole('button', { name: /더보기/ }));
		await fireEvent.press(await screen.findByText('로그아웃'));
		expect(await screen.findByText('개발용 로그인')).toBeOnTheScreen();
		expect(await getToken()).toBeNull();
	});
});
