import { act, fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import { router } from 'expo-router';
import { http, HttpResponse } from 'msw';
import { signOut } from '@/auth/session';
import { getToken } from '@/auth/token';
import { FAQ, INCLUDED, PLANS } from '@/components/pricing';
import { setupDeliveries } from '../test/deliveries';
import { restoreClock } from '../test/events';
import { renderApp } from '../test/render-app';
import { server, url } from '../test/server';

afterEach(async () => {
	await signOut();
	restoreClock();
});

describe('랜딩(로그인 전 첫 화면)', () => {
	beforeEach(async () => {
		await signOut();
	});

	it('제목·소개·로그인 버튼 하나·주요 기능 6개·마무리 문구', async () => {
		await renderApp();
		expect(await screen.findByText('웹훅을 안전하게 받아 끝까지 전달합니다')).toBeOnTheScreen();
		expect(screen.getByText('외부 서비스가 보내는 웹훅을 munjigi가 먼저 받아 저장하고, 내 서버가 응답하지 않으면 자동으로 재시도합니다. 모든 요청이 기록되고 언제든 다시 보낼 수 있습니다.')).toBeOnTheScreen();
		expect(screen.getAllByRole('button')).toHaveLength(1);
		expect(screen.getByRole('button', { name: '개발용 로그인' })).toBeOnTheScreen();
		expect(screen.getByText('주요 기능')).toBeOnTheScreen();
		for (const title of ['받는 즉시 저장하고 중복은 걸러냅니다', '재시도 방식은 연결마다 설정합니다', '들어오는 서명은 검증하고, 나가는 요청에는 서명을 붙입니다', '목적지가 불안정하면 잠시 멈춥니다', '실패한 전달은 다시 보낼 수 있습니다', '거부된 요청도 기록합니다'])
			expect(screen.getByText(title)).toBeOnTheScreen();
		expect(screen.getByText('프로젝트 하나로 시작합니다')).toBeOnTheScreen();
		expect(screen.getByText('구글 계정으로 로그인하면 바로 시작할 수 있습니다. 카드 등록은 필요 없습니다.')).toBeOnTheScreen();
		// 웹의 프로젝트 이름 폼은 없다
		expect(screen.queryByText('만들고 시작하기')).toBeNull();
	});

	it('요금 보기를 누르면 요금 화면, 로그인 전에도 열린다', async () => {
		const result = await renderApp();
		await fireEvent.press(await screen.findByRole('link', { name: '요금 보기' }));
		await waitFor(() => expect(result.getPathname()).toBe('/pricing'));
		expect(await screen.findByTestId('plan-Starter')).toBeOnTheScreen();
		expect(headerTitles()).toContain('요금');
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
