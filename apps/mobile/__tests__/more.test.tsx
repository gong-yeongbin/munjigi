import { GoogleSignin } from '@react-native-google-signin/google-signin';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { http, HttpResponse } from 'msw';
import { Alert, type AlertButton, Linking, Share } from 'react-native';
import { deleteProject, getSigningSecret, rotateSigningSecret, updateProject } from '@/features/projects/api';
import { getUsage } from '@/features/account/usage-api';
import { getMe } from '@/features/account/api';
import { signOut } from '@/features/auth/session';
import { PLAN_LABEL } from '@/features/account/plan';
import { formatTime } from '@/shared/lib/time';
import { setupDeliveries } from '../test/deliveries';
import { restoreClock } from '../test/events';
import { renderApp } from '../test/render-app';
import { project, server, url } from '../test/server';

const list = (data: unknown[]) => HttpResponse.json({ data, next_cursor: null });
const usage = (over: Record<string, unknown> = {}) => ({ period: '202612', period_start: '2026-11-30T15:00:00.000Z', plan: 'free', included: 10000, used: 1234, projects: [{ project_id: 1, name: 'default', delivery_count: 1200 }], ...over });
const me = { id: 1, email: 'me@example.com', name: '홍길동', avatar_url: null, plan: 'pro', is_admin: false, created_at: '2026-01-02T03:04:05.000Z', updated_at: '' };

beforeEach(setupDeliveries);
afterEach(async () => {
	await signOut();
	restoreClock();
	jest.mocked(Alert.alert).mockRestore?.();
	jest.mocked(Share.share).mockRestore?.();
});

// 프로젝트 쓰기 요청 기록
function writes(respond: (method: string) => Response = () => HttpResponse.json({ signing_secret: 'new-secret' })) {
	const seen: { method: string; path: string; body: unknown }[] = [];
	const handle = async ({ request }: { request: Request }) => {
		const text = await request.text();
		seen.push({ method: request.method, path: new URL(request.url).pathname, body: text ? JSON.parse(text) : undefined });
		return respond(request.method);
	};
	server.use(http.patch(url('/projects/:id'), handle), http.delete(url('/projects/:id'), handle), http.post(url('/projects/:id/signing-secret/rotate'), handle));
	return seen;
}
const button = (name: string) => screen.getByRole('button', { name });
const alertButtons = () => jest.mocked(Alert.alert).mock.calls.at(-1)![2] as [AlertButton, AlertButton];

describe('API', () => {
	it('프로젝트·사용량·내 정보 경로 그대로', async () => {
		const seen = writes((method) => (method === 'PATCH' ? HttpResponse.json(project(1, 'b')) : method === 'DELETE' ? new HttpResponse(null, { status: 204 }) : HttpResponse.json({ signing_secret: 'r' })));
		server.use(
			http.get(url('/projects/:id/signing-secret'), () => HttpResponse.json({ signing_secret: 's' })),
			http.get(url('/users/me/usage'), () => HttpResponse.json(usage())),
			http.get(url('/users/me'), () => HttpResponse.json(me)),
		);
		expect(await updateProject(1, 'b')).toEqual(project(1, 'b'));
		await deleteProject(1);
		expect(await getSigningSecret(1)).toBe('s');
		expect(await rotateSigningSecret(1)).toBe('r');
		expect(await getUsage()).toEqual(usage());
		expect(await getMe()).toEqual(me);
		expect(seen).toEqual([
			{ method: 'PATCH', path: '/projects/1', body: { name: 'b' } },
			{ method: 'DELETE', path: '/projects/1', body: undefined },
			{ method: 'POST', path: '/projects/1/signing-secret/rotate', body: undefined },
		]);
		expect(PLAN_LABEL).toEqual({ free: 'Starter', pro: 'Pro', business: 'Business' });
	});
});

describe('더보기 메뉴', () => {
	it('순서는 소스·목적지·프로젝트 설정·사용량·내 정보·로그아웃, 누르면 그 화면과 제목', async () => {
		server.use(
			http.get(url('/users/me/usage'), () => HttpResponse.json(usage())),
			http.get(url('/users/me'), () => HttpResponse.json(me)),
		);
		const result = await renderApp('/more');
		await screen.findByText('내 정보');
		const labels = ['소스', '목적지', '프로젝트 설정', '사용량', '내 정보', '로그아웃'];
		const buttons = screen.getAllByRole('button');
		const order = labels.map((name) => buttons.indexOf(screen.getByRole('button', { name })));
		expect(order.every((i) => i >= 0)).toBe(true);
		expect(order).toEqual([...order].sort((a, b) => a - b));
		for (const [label, path, title] of [
			['프로젝트 설정', '/settings', '프로젝트 설정'],
			['사용량', '/usage', '사용량'],
			['내 정보', '/me', '내 정보'],
		] as const) {
			await act(() => router.navigate('/more'));
			await fireEvent.press(await screen.findByRole('button', { name: label }));
			await waitFor(() => expect(result.getPathname()).toBe(path));
			expect(headerTitles()).toContain(title);
		}
	});

	it('개인정보처리방침은 로그아웃 위에 있고, 누르면 웹 페이지를 브라우저로 연다', async () => {
		const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
		await renderApp('/more');
		const link = await screen.findByRole('link', { name: '개인정보처리방침' });
		const all = screen.getAllByRole(/button|link/);
		expect(all.indexOf(link)).toBeLessThan(all.indexOf(button('로그아웃')));
		await fireEvent.press(link);
		expect(open).toHaveBeenCalledWith('https://www.munjigi.dev/privacy');
		open.mockRestore();
	});
});

describe('프로젝트 설정', () => {
	it('이름: 비었거나 같으면 저장 꺼짐, 바꾸면 PATCH·Alert, 헤더 이름도 바뀐다', async () => {
		jest.spyOn(Alert, 'alert');
		let name = 'default';
		const seen = writes(() => {
			name = '결제';
			return HttpResponse.json(project(1, name));
		});
		server.use(http.get(url('/projects'), () => list([project(1, name)])));
		await renderApp('/settings');
		const input = await screen.findByLabelText('프로젝트 이름');
		expect(input).toHaveDisplayValue('default');
		expect(input).toHaveProp('maxLength', 100);
		expect(button('저장')).toBeDisabled();
		await fireEvent.changeText(input, ' default ');
		expect(button('저장')).toBeDisabled();
		await fireEvent.changeText(input, '  ');
		expect(button('저장')).toBeDisabled();
		await fireEvent.changeText(input, ' 결제 ');
		await fireEvent.press(button('저장'));
		await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith('이름을 바꿨습니다.'));
		expect(seen).toEqual([{ method: 'PATCH', path: '/projects/1', body: { name: '결제' } }]);
		await act(() => router.navigate('/'));
		expect(await screen.findByText('결제 ▾')).toBeOnTheScreen();
	});

	it('저장·키 교체는 처리 중에 꺼진다', async () => {
		jest.spyOn(Alert, 'alert');
		let release = () => {};
		const gate = new Promise<void>((r) => (release = r));
		let patches = 0;
		server.use(
			http.patch(url('/projects/:id'), async () => {
				patches += 1;
				await gate;
				return HttpResponse.json(project(1, 'b'));
			}),
			http.post(url('/projects/:id/signing-secret/rotate'), async () => {
				await gate;
				return HttpResponse.json({ signing_secret: 'n' });
			}),
		);
		await renderApp('/settings');
		await fireEvent.changeText(await screen.findByLabelText('프로젝트 이름'), 'b');
		await fireEvent.press(button('저장'));
		await waitFor(() => expect(button('저장')).toBeDisabled());
		await fireEvent.press(button('저장'));
		await fireEvent.press(button('키 교체'));
		await act(async () => alertButtons()[1].onPress?.());
		await waitFor(() => expect(button('키 교체')).toBeDisabled());
		release();
		await waitFor(() => expect(button('키 교체')).toBeEnabled());
		expect(patches).toBe(1);
	});

	it('이름 저장 실패는 오류 Alert', async () => {
		jest.spyOn(Alert, 'alert');
		writes(() => HttpResponse.json({ code: 'x', message: '이름이 너무 깁니다.' }, { status: 400 }));
		await renderApp('/settings');
		await fireEvent.changeText(await screen.findByLabelText('프로젝트 이름'), 'b');
		await fireEvent.press(button('저장'));
		await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith('이름이 너무 깁니다.'));
	});

	it('키 보기는 GET 한 번, 키를 보여 주고 공유한다', async () => {
		const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction', activityType: undefined });
		let calls = 0;
		server.use(
			http.get(url('/projects/:id/signing-secret'), () => {
				calls += 1;
				return HttpResponse.json({ signing_secret: 'whsec-abc' });
			}),
		);
		await renderApp('/settings');
		expect(await screen.findByText('목적지로 보내는 요청의 X-Munjigi-Signature는 이 키로 계산한 본문의 HMAC-SHA256(base64)입니다. 고객 서버가 이 키로 검증하면 munjigi가 보낸 요청만 받을 수 있습니다.')).toBeOnTheScreen();
		expect(screen.queryByTestId('signing-secret')).toBeNull();
		await fireEvent.press(button('키 보기'));
		expect(await screen.findByTestId('signing-secret')).toHaveTextContent('whsec-abc', { exact: true });
		expect(screen.getByTestId('signing-secret')).toHaveProp('selectable', true);
		expect(screen.queryByRole('button', { name: '키 보기' })).toBeNull();
		expect(calls).toBe(1);
		await fireEvent.press(button('공유'));
		expect(share).toHaveBeenCalledWith({ message: 'whsec-abc' });
	});

	it('키 보기 실패는 오류 Alert', async () => {
		jest.spyOn(Alert, 'alert');
		server.use(http.get(url('/projects/:id/signing-secret'), () => HttpResponse.json({ code: 'x', message: '키를 읽지 못했습니다.' }, { status: 500 })));
		await renderApp('/settings');
		await fireEvent.press(await screen.findByRole('button', { name: '키 보기' }));
		await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith('키를 읽지 못했습니다.'));
	});

	it('키 교체: 확인을 거치고, 새 키를 보이며 알린다', async () => {
		jest.spyOn(Alert, 'alert');
		const seen = writes();
		await renderApp('/settings');
		await fireEvent.press(await screen.findByRole('button', { name: '키 교체' }));
		expect(Alert.alert).toHaveBeenCalledWith('서명 키를 교체할까요?', '옛 키로 검증하는 목적지는 그 뒤 전달을 거부하게 됩니다. 목적지 쪽 키를 먼저 바꿀 준비를 하세요.', [
			expect.objectContaining({ text: '그대로 두기', style: 'cancel' }),
			expect.objectContaining({ text: '교체' }),
		]);
		alertButtons()[0].onPress?.();
		expect(seen).toHaveLength(0);
		await act(async () => alertButtons()[1].onPress?.());
		await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith('새 키를 만들었습니다. 이제부터 전달은 새 키로 서명합니다. 목적지 쪽 검증 키를 바꾸세요.'));
		expect(seen.map((s) => `${s.method} ${s.path}`)).toEqual(['POST /projects/1/signing-secret/rotate']);
		expect(screen.getByTestId('signing-secret')).toHaveTextContent('new-secret', { exact: true });
	});

	it('키 교체 실패는 오류 Alert', async () => {
		jest.spyOn(Alert, 'alert');
		writes(() => HttpResponse.json({ code: 'x', message: '교체하지 못했습니다.' }, { status: 500 }));
		await renderApp('/settings');
		await fireEvent.press(await screen.findByRole('button', { name: '키 교체' }));
		await act(async () => alertButtons()[1].onPress?.());
		await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith('교체하지 못했습니다.'));
	});

	it('삭제: 확인을 거치고, 지우면 남은 프로젝트로 바꿔 이벤트 탭으로', async () => {
		jest.spyOn(Alert, 'alert');
		let gone = false;
		const seen = writes(() => {
			gone = true;
			return new HttpResponse(null, { status: 204 });
		});
		server.use(http.get(url('/projects'), () => list(gone ? [project(2, 'beta')] : [project(1, 'alpha'), project(2, 'beta')])));
		const result = await renderApp('/settings');
		expect(await screen.findByText('소스·목적지·연결·이벤트·전달 기록이 전부 같이 지워지고 되돌릴 수 없습니다.')).toBeOnTheScreen();
		await fireEvent.press(button('이 프로젝트 삭제'));
		expect(Alert.alert).toHaveBeenCalledWith('"alpha" 프로젝트를 지울까요?', '소스·목적지·이벤트·전달 기록이 전부 지워집니다. 되돌릴 수 없습니다.', [
			expect.objectContaining({ text: '그대로 두기', style: 'cancel' }),
			expect.objectContaining({ text: '지우기', style: 'destructive' }),
		]);
		alertButtons()[0].onPress?.();
		expect(seen).toHaveLength(0);
		await act(async () => alertButtons()[1].onPress?.());
		await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith('프로젝트를 지웠습니다.'));
		expect(seen.map((s) => `${s.method} ${s.path}`)).toEqual(['DELETE /projects/1']);
		await waitFor(() => expect(result.getPathname()).toBe('/'));
		expect(await screen.findByText('beta ▾')).toBeOnTheScreen();
	});

	it('마지막 프로젝트를 지우면 프로젝트 없음 상태', async () => {
		jest.spyOn(Alert, 'alert');
		let gone = false;
		writes(() => {
			gone = true;
			return new HttpResponse(null, { status: 204 });
		});
		server.use(http.get(url('/projects'), () => list(gone ? [] : [project(1, 'default')])));
		const result = await renderApp('/settings');
		await fireEvent.press(await screen.findByRole('button', { name: '이 프로젝트 삭제' }));
		await act(async () => alertButtons()[1].onPress?.());
		await waitFor(() => expect(result.getPathname()).toBe('/'));
		expect(await screen.findByText('프로젝트를 먼저 만드세요.')).toBeOnTheScreen();
	});

	it('삭제 실패는 오류 Alert, 화면 유지', async () => {
		jest.spyOn(Alert, 'alert');
		writes(() => HttpResponse.json({ code: 'x', message: '지울 수 없습니다.' }, { status: 409 }));
		const result = await renderApp('/settings');
		await fireEvent.press(await screen.findByRole('button', { name: '이 프로젝트 삭제' }));
		await act(async () => alertButtons()[1].onPress?.());
		await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith('지울 수 없습니다.'));
		expect(result.getPathname()).toBe('/settings');
	});

	it('프로젝트가 바뀌면 이름 칸과 보여 준 키를 처음으로', async () => {
		server.use(
			http.get(url('/projects'), () => list([project(1, 'alpha'), project(2, 'beta')])),
			http.get(url('/projects/:id/signing-secret'), () => HttpResponse.json({ signing_secret: 'whsec-abc' })),
		);
		await renderApp('/more');
		await act(() => router.push('/settings'));
		await fireEvent.press(await screen.findByRole('button', { name: '키 보기' }));
		await screen.findByTestId('signing-secret');
		await fireEvent.changeText(screen.getByLabelText('프로젝트 이름'), '바꾸는 중');
		await fireEvent.press(screen.getByLabelText('프로젝트 선택', { includeHiddenElements: true }));
		await fireEvent.press(screen.getByRole('button', { name: 'beta', includeHiddenElements: true }));
		await waitFor(() => expect(screen.getByLabelText('프로젝트 이름')).toHaveDisplayValue('beta'));
		expect(screen.queryByTestId('signing-secret')).toBeNull();
		expect(button('키 보기')).toBeOnTheScreen();
	});

	it('프로젝트가 없으면 문구, 불러오는 중이면 불러오는 중', async () => {
		let release = () => {};
		const gate = new Promise<void>((r) => (release = r));
		server.use(
			http.get(url('/projects'), async () => {
				await gate;
				return list([]);
			}),
		);
		await renderApp('/settings');
		expect(await screen.findByText('불러오는 중')).toBeOnTheScreen();
		release();
		expect(await screen.findByText('프로젝트를 먼저 만드세요.')).toBeOnTheScreen();
		expect(screen.queryByLabelText('프로젝트 이름')).toBeNull();
	});
});

describe('사용량', () => {
	const open = async (over: Record<string, unknown> = {}) => {
		server.use(http.get(url('/users/me/usage'), () => HttpResponse.json(usage(over))));
		await renderApp('/usage');
		await screen.findByTestId('usage-total');
	};

	it('월·플랜·숫자·막대·프로젝트별·설명', async () => {
		await open();
		expect(screen.getByText('2026년 12월 · 한국 시각 기준 매월 1일에 새로 셉니다')).toBeOnTheScreen();
		expect(screen.getByText('Starter 플랜')).toBeOnTheScreen();
		expect(screen.getByTestId('usage-total')).toHaveTextContent('1,234 / 10,000 전달', { exact: true });
		expect(screen.getByRole('progressbar')).toHaveAccessibilityValue({ min: 0, max: 10000, now: 1234 });
		expect(screen.getByRole('progressbar').children[0]).toHaveStyle({ width: '12.34%' });
		expect(screen.getByTestId('usage-project-1')).toHaveTextContent('default1,200', { exact: true });
		expect(screen.getByText(/^위 합계는 청구 기준이고/)).toBeOnTheScreen();
	});

	it.each([
		['free, 남음', { plan: 'free', used: 1234 }, '8,766건 남았습니다. 다 쓰면 웹훅은 계속 받아 두고 전달만 보류합니다.'],
		['free, 다 씀', { plan: 'free', used: 10000 }, '이번 달 포함량을 다 썼습니다. 들어오는 웹훅은 받아 두고 전달은 보류합니다. 다음 달 1일부터 다시 전달합니다.'],
		['유료, 남음', { plan: 'pro', included: 1000000, used: 1000000 }, '0건 남았습니다. 넘으면 넘은 만큼만 종량으로 청구됩니다.'],
		['유료, 넘음', { plan: 'business', included: 1000000, used: 1234567 }, '포함량을 234,567건 넘었습니다. 넘은 만큼 10만 건당 5,000원부터 청구됩니다.'],
	])('안내 문구: %s', async (_, over, text) => {
		await open(over);
		expect(screen.getByText(text)).toBeOnTheScreen();
	});

	it('넘어도 막대는 포함량까지, 유료 플랜 이름', async () => {
		await open({ plan: 'business', included: 100, used: 150 });
		expect(screen.getByText('Business 플랜')).toBeOnTheScreen();
		expect(screen.getByRole('progressbar')).toHaveAccessibilityValue({ max: 100, now: 100 });
		expect(screen.getByRole('progressbar').children[0]).toHaveStyle({ width: '100%' });
	});

	it('프로젝트가 없으면 문구', async () => {
		await open({ projects: [] });
		expect(screen.getByText('프로젝트가 없습니다')).toBeOnTheScreen();
	});

	it('불러오는 중과 오류 문구', async () => {
		let release = () => {};
		const gate = new Promise<void>((r) => (release = r));
		server.use(
			http.get(url('/users/me/usage'), async () => {
				await gate;
				return HttpResponse.json({ code: 'x', message: '사용량을 읽지 못했습니다.' }, { status: 500 });
			}),
		);
		await renderApp('/usage');
		expect(await screen.findByText('불러오는 중')).toBeOnTheScreen();
		release();
		expect(await screen.findByText('사용량을 읽지 못했습니다.')).toBeOnTheScreen();
	});
});

describe('내 정보', () => {
	it('이름·이메일·플랜·가입, 로그아웃 버튼은 없다', async () => {
		server.use(http.get(url('/users/me'), () => HttpResponse.json(me)));
		await renderApp('/me');
		expect(await screen.findByTestId('me-이름')).toHaveTextContent('홍길동', { exact: true });
		expect(screen.getByTestId('me-이메일')).toHaveTextContent('me@example.com', { exact: true });
		expect(screen.getByTestId('me-플랜')).toHaveTextContent('Pro', { exact: true });
		expect(screen.getByTestId('me-가입')).toHaveTextContent(formatTime(me.created_at), { exact: true });
		expect(screen.queryByRole('button', { name: '로그아웃' })).toBeNull();
	});

	it('불러오는 중과 오류 문구', async () => {
		let release = () => {};
		const gate = new Promise<void>((r) => (release = r));
		server.use(
			http.get(url('/users/me'), async () => {
				await gate;
				return HttpResponse.json({ code: 'x', message: '내 정보를 읽지 못했습니다.' }, { status: 500 });
			}),
		);
		await renderApp('/me');
		expect(await screen.findByText('불러오는 중')).toBeOnTheScreen();
		release();
		expect(await screen.findByText('내 정보를 읽지 못했습니다.')).toBeOnTheScreen();
	});

	it('계정 삭제: 확인 Alert에서 삭제를 고르면 DELETE /users/me, 구글 연결을 끊고 로그인 화면으로', async () => {
		process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID = 'web-client';
		jest.spyOn(Alert, 'alert');
		let deleted = 0;
		server.use(
			http.get(url('/users/me'), () => HttpResponse.json(me)),
			http.delete(url('/users/me'), () => {
				deleted++;
				return new HttpResponse(null, { status: 204 });
			}),
		);
		try {
			await renderApp('/me');
			await fireEvent.press(await screen.findByRole('button', { name: '계정 삭제' }));
			expect(Alert.alert).toHaveBeenCalledWith('계정을 삭제할까요?', expect.any(String), expect.any(Array));
			expect(deleted).toBe(0);
			await act(() => alertButtons()[1].onPress?.());
			await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith('계정을 삭제했습니다.'));
			expect(deleted).toBe(1);
			expect(GoogleSignin.revokeAccess).toHaveBeenCalledTimes(1);
			expect(await screen.findByText('구글 계정으로 바로 시작할 수 있습니다.')).toBeOnTheScreen();
		} finally {
			delete process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
		}
	});

	it('계정 삭제: 그대로 두기는 요청하지 않고, 서버가 거부하면 오류 Alert에 로그인 유지', async () => {
		jest.spyOn(Alert, 'alert');
		let deleted = 0;
		server.use(
			http.get(url('/users/me'), () => HttpResponse.json(me)),
			http.delete(url('/users/me'), () => {
				deleted++;
				return HttpResponse.json({ code: 'subscription_conflict', message: '구독을 먼저 해지하세요.' }, { status: 409 });
			}),
		);
		await renderApp('/me');
		await fireEvent.press(await screen.findByRole('button', { name: '계정 삭제' }));
		expect(alertButtons()[0]).toMatchObject({ text: '그대로 두기', style: 'cancel' });
		expect(deleted).toBe(0);
		await act(() => alertButtons()[1].onPress?.());
		await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith('구독을 먼저 해지하세요.'));
		expect(deleted).toBe(1);
		expect(screen.getByTestId('me-이름')).toBeOnTheScreen();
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
