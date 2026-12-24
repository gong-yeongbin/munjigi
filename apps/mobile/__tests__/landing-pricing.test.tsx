import { act, fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import { router } from 'expo-router';
import { renderRouter } from 'expo-router/testing-library';
import { http, HttpResponse } from 'msw';
import RootLayout from '@/app/_layout';
import Login from '@/app/login';
import { signOut } from '@/features/auth/session';
import { getToken } from '@/shared/api/token';
import { FAQ, INCLUDED, PLANS } from '@/features/pricing/pricing';
import { setupDeliveries } from '../test/deliveries';
import { restoreClock } from '../test/events';
import { renderApp } from '../test/render-app';
import { server, url } from '../test/server';

afterEach(async () => {
	await signOut();
	restoreClock();
});

describe('스플래시', () => {
	const title = '웹훅을 안전하게 받아\n끝까지 전달합니다';

	it('로그아웃 상태로 켜면 소개를 2초 보여 주고 로그인 화면으로 넘어간다', async () => {
		await signOut();
		// renderRouter가 켠 가짜 타이머로 2초를 직접 흘린다
		await renderRouter({ _layout: RootLayout, login: Login }, { initialUrl: '/login' });
		expect(screen.getByText(title)).toBeOnTheScreen();
		for (const feature of ['받는 즉시 저장', '실패하면 자동 재시도', '언제든 다시 보내기']) expect(screen.getByText(`✓ ${feature}`)).toBeOnTheScreen();
		expect(screen.queryByRole('button')).toBeNull();
		await act(() => jest.advanceTimersByTime(1900));
		expect(screen.getByText(title)).toBeOnTheScreen();
		await act(() => jest.advanceTimersByTime(100));
		expect(screen.queryByText(title)).toBeNull();
		expect(screen.getByRole('button', { name: '개발용 로그인' })).toBeOnTheScreen();
		// 로그인 화면에는 요금 링크가 없다
		expect(screen.queryByRole('link')).toBeNull();
		jest.useRealTimers();
	});

	it('로그인 상태로 켰다가 로그아웃하면 소개 없이 바로 로그인 화면', async () => {
		await setupDeliveries();
		await renderApp();
		await screen.findByLabelText('프로젝트 선택');
		await act(() => signOut());
		expect(screen.queryByText(title)).toBeNull();
		expect(await screen.findByRole('button', { name: '개발용 로그인' })).toBeOnTheScreen();
	});
});

describe('요금', () => {
	beforeEach(async () => {
		await signOut();
	});

	it('플랜 카드 두 개·준비 중·공통 포함, 버튼과 외부 링크는 없다', async () => {
		await renderApp('/pricing');
		expect(await screen.findByText('월 요금에 포함된 전달 건수를 넘으면 사용한 만큼만 추가로 과금됩니다.')).toBeOnTheScreen();
		const starter = screen.getByTestId('plan-Starter');
		expect(starter).toHaveTextContent(/^Starter0원 \/ 월월 10,000건 전달초과하면 전달 보류프로젝트 1개소스·목적지 각 3개목적지당 초당 5건 전달보존 3일$/);
		const pro = screen.getByTestId('plan-Pro');
		expect(pro).toHaveTextContent(/^Pro49,900원 \/ 월월 10,000건 전달초과분 10만 건당 5,000원부터프로젝트 무제한소스·목적지 무제한목적지당 초당 5건 전달보존 7일준비 중$/);
		expect(within(starter).queryByText('준비 중')).toBeNull();
		const included = screen.getByTestId('included');
		expect(within(included).getByText('모든 플랜 공통')).toBeOnTheScreen();
		for (const item of INCLUDED) expect(within(included).getByText(`✓ ${item}`)).toBeOnTheScreen();
		// 눌리는 것은 FAQ 질문뿐(결제·플랜 변경·시작하기 없음, 외부 링크 없음)
		expect(screen.getAllByRole('button')).toHaveLength(FAQ.length);
		expect(screen.queryByRole('link')).toBeNull();
		expect(screen.queryByText('시작하기')).toBeNull();
		expect(PLANS.map((p) => p.price)).toEqual(['0원', '49,900원']);
	});

	it('자주 묻는 질문: 첫 질문은 열려 있고, 하나만 열리며 다시 누르면 닫힌다', async () => {
		await renderApp('/pricing');
		const question = (i: number) => screen.getByRole('button', { name: FAQ[i]!.q });
		expect(await screen.findByText('자주 묻는 질문')).toBeOnTheScreen();
		expect(question(0)).toBeExpanded();
		expect(screen.getByText(FAQ[0]!.a)).toBeOnTheScreen();
		for (const i of [1, 2, 3, 4]) expect(question(i)).toBeCollapsed();
		expect(screen.queryByText(FAQ[1]!.a)).toBeNull();
		await fireEvent.press(question(1));
		expect(question(1)).toBeExpanded();
		expect(question(0)).toBeCollapsed();
		expect(screen.getByText(FAQ[1]!.a)).toBeOnTheScreen();
		expect(screen.queryByText(FAQ[0]!.a)).toBeNull();
		await fireEvent.press(question(1));
		expect(question(1)).toBeCollapsed();
		for (const item of FAQ) expect(screen.queryByText(item.a)).toBeNull();
	});
});

describe('로그인 뒤 요금으로 가는 길', () => {
	beforeEach(setupDeliveries);

	it('더보기 메뉴는 … 내 정보·요금 안내·로그아웃, 요금 안내를 누르면 요금', async () => {
		const result = await renderApp('/more');
		await screen.findByText('요금 안내');
		const buttons = screen.getAllByRole('button');
		const order = ['내 정보', '요금 안내', '로그아웃'].map((name) => buttons.indexOf(screen.getByRole('button', { name })));
		expect(order[0]! + 1).toBe(order[1]);
		expect(order[1]! + 1).toBe(order[2]);
		await fireEvent.press(screen.getByRole('button', { name: '요금 안내' }));
		await waitFor(() => expect(result.getPathname()).toBe('/pricing'));
		expect(await screen.findByTestId('plan-Pro')).toBeOnTheScreen();
		expect(headerTitles()).toContain('요금');
		expect(await getToken()).toBe('jwt');
		await act(() => router.back());
		await waitFor(() => expect(result.getPathname()).toBe('/more'));
	});

	it('사용량 안내 문구 뒤 요금 링크', async () => {
		server.use(http.get(url('/users/me/usage'), () => HttpResponse.json({ period: '202612', period_start: '', plan: 'free', included: 10000, used: 1, projects: [] })));
		const result = await renderApp('/usage');
		await fireEvent.press(await screen.findByRole('link', { name: '요금' }));
		await waitFor(() => expect(result.getPathname()).toBe('/pricing'));
	});
});

// 네이티브 스택 헤더는 jest에서 글자로 그려지지 않는다. 헤더 설정(RNSScreenStackHeaderConfig)의 title을 모은다
type Host = { type: unknown; props: Record<string, unknown>; children: (Host | string)[] };
function headerTitles(): string[] {
	const titles: string[] = [];
	const walk = (node: Host | string) => {
		if (typeof node === 'string') return;
		if (node.type === 'RNSScreenStackHeaderConfig' && typeof node.props.title === 'string') titles.push(node.props.title);
		node.children.forEach(walk);
	};
	walk(screen.root as unknown as Host);
	return titles;
}

describe('로그인한 채 요금을 바로 열면', () => {
	beforeEach(setupDeliveries);

	it('탭 바 없이 요금만 보이고 로그인은 유지된다', async () => {
		const result = await renderApp('/pricing');
		expect(await screen.findByTestId('plan-Starter')).toBeOnTheScreen();
		expect(result.getPathname()).toBe('/pricing');
		expect(screen.queryAllByTestId(/^tab-icon-/)).toHaveLength(0);
		expect(await getToken()).toBe('jwt');
	});
});
