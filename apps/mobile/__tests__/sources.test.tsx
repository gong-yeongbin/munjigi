import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { http, HttpResponse } from 'msw';
import { Alert, type AlertButton, Share } from 'react-native';
import { createSource, deleteSource, ingressUrl, listSources, rotateSourceSlug, updateSource } from '@/features/sources/api';
import { getToken } from '@/shared/api/token';
import { signOut } from '@/features/auth/session';
import { setupDeliveries } from '../test/deliveries';
import { params, pullToRefresh, record, restoreClock } from '../test/events';
import { renderApp } from '../test/render-app';
import { server, url } from '../test/server';

type Over = Record<string, unknown>;
const signature = { header: 'x-hub-signature-256', encoding: 'hex', secret_encoding: 'utf8', prefix: 'sha256=', signed_payload: '{body}', tolerance_sec: 300 };
const source = (id: number, over: Over = {}) => ({ id, project_id: 1, slug: `slug-${id}`, name: 'stripe', signature_config: null, created_at: '', updated_at: '', ...over });
const list = (data: unknown[]) => HttpResponse.json({ data, next_cursor: null });

beforeEach(setupDeliveries);
afterEach(async () => {
	await signOut();
	restoreClock();
	jest.mocked(Alert.alert).mockRestore?.();
	jest.mocked(Share.share).mockRestore?.();
});

// 쓰기 요청의 메서드·경로·본문 기록
function writes(respond: (method: string) => Response = () => HttpResponse.json(source(3))) {
	const seen: { method: string; path: string; body: unknown }[] = [];
	const handle = async ({ request }: { request: Request }) => {
		const text = await request.text();
		seen.push({ method: request.method, path: new URL(request.url).pathname, body: text ? JSON.parse(text) : undefined });
		return respond(request.method);
	};
	server.use(http.all(url('/projects/:id/sources/*'), handle), http.post(url('/projects/:id/sources'), handle));
	return seen;
}
const button = (name: string) => screen.getByRole('button', { name });
const alertButtons = () => jest.mocked(Alert.alert).mock.calls.at(-1)![2] as [AlertButton, AlertButton];

async function openDetail(over: Over = {}) {
	const calls = record('/projects/:id/sources', () => list([source(3, over)]));
	const result = await renderApp('/sources');
	await fireEvent.press(await screen.findByText('stripe'));
	await waitFor(() => expect(result.getPathname()).toBe('/sources/3'));
	await screen.findByText('받는 주소');
	return { result, calls };
}

describe('소스 API', () => {
	it('백엔드 경로·본문 그대로, 받는 주소는 API 주소 + /in/slug', async () => {
		const seen = writes();
		const gets = record('/projects/:id/sources', () => list([source(3)]));
		expect(await listSources(1)).toEqual([source(3)]);
		expect(params(gets[0])).toEqual({ limit: '200' });
		const body = { name: 'a', signing_secret: null, signature_config: null };
		await createSource(1, body);
		await updateSource(1, 3, body);
		await rotateSourceSlug(1, 3);
		await deleteSource(1, 3);
		expect(seen.map((s) => `${s.method} ${s.path}`)).toEqual(['POST /projects/1/sources', 'PATCH /projects/1/sources/3', 'POST /projects/1/sources/3/rotate-slug', 'DELETE /projects/1/sources/3']);
		expect(seen[0]?.body).toEqual(body);
		expect(ingressUrl('abc')).toBe('http://api.test/in/abc');
	});
});

describe('소스 목록', () => {
	it('더보기 → 소스, 200개 한 번, 카드 두 줄, 당기면 다시 읽는다', async () => {
		const calls = record('/projects/:id/sources', () => list([source(3), source(4, { name: 'github', signature_config: signature })]));
		const result = await renderApp('/more');
		await fireEvent.press(await screen.findByRole('button', { name: '소스' }));
		await waitFor(() => expect(result.getPathname()).toBe('/sources'));
		expect(await screen.findByTestId('source-line2-3')).toHaveTextContent('/in/slug-3 · 서명 꺼짐 · #3', { exact: true });
		expect(screen.getByTestId('source-line1-4')).toHaveTextContent('github', { exact: true });
		expect(screen.getByTestId('source-line2-4')).toHaveTextContent('/in/slug-4 · 서명 켜짐 · x-hub-signature-256 · #4', { exact: true });
		expect(headerTitles()).toContain('소스');
		const before = calls.length;
		expect(calls.map(params).at(-1)).toEqual({ limit: '200' });
		await pullToRefresh('source-list');
		await waitFor(() => expect(calls.length).toBe(before + 1));
	});

	it('빈 목록 문구, 새 소스 켜짐', async () => {
		server.use(http.get(url('/projects/:id/sources'), () => list([])));
		await renderApp('/sources');
		expect(await screen.findByText('소스가 없습니다. 소스를 만들면 웹훅을 받을 주소가 발급됩니다.')).toBeOnTheScreen();
		expect(button('새 소스')).toBeEnabled();
	});

	it('읽지 못하면 오류 문구', async () => {
		server.use(http.get(url('/projects/:id/sources'), () => HttpResponse.json({ code: 'x', message: '소스를 읽지 못했습니다.' }, { status: 500 })));
		await renderApp('/sources');
		expect(await screen.findByText('소스를 읽지 못했습니다.')).toBeOnTheScreen();
		expect(await getToken()).toBe('jwt');
	});

	it('프로젝트가 없으면 문구, 새 소스 꺼짐, 상세도 프로젝트 문구', async () => {
		server.use(http.get(url('/projects'), () => list([])));
		await renderApp('/sources');
		expect(await screen.findByText('프로젝트를 먼저 만드세요.')).toBeOnTheScreen();
		expect(button('새 소스')).toBeDisabled();
		// 가려진 목록 화면에도 같은 문구가 있어 상세 화면 것까지 둘이어야 한다
		await act(() => router.push('/sources/3'));
		await waitFor(() => expect(screen.getAllByText('프로젝트를 먼저 만드세요.', { includeHiddenElements: true })).toHaveLength(2));
	});

	it('연결 탭 빈 목록의 소스 링크', async () => {
		const result = await renderApp('/connections');
		await fireEvent.press(await screen.findByRole('link', { name: '소스' }));
		await waitFor(() => expect(result.getPathname()).toBe('/sources'));
	});

	it('연결을 읽지 못하면 소스 링크가 없다', async () => {
		server.use(http.get(url('/projects/:id/connections'), () => HttpResponse.json({ code: 'x', message: '연결을 읽지 못했습니다.' }, { status: 500 })));
		await renderApp('/connections');
		expect(await screen.findByText('연결을 읽지 못했습니다.')).toBeOnTheScreen();
		expect(screen.queryByRole('link', { name: '소스' })).toBeNull();
	});
});

describe('소스 상세', () => {
	it('제목은 이름, 받는 주소와 공유', async () => {
		const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction', activityType: undefined });
		await openDetail();
		expect(headerTitles()).toContain('stripe');
		expect(screen.getByTestId('ingress-url')).toHaveTextContent('http://api.test/in/slug-3', { exact: true });
		expect(screen.getByText('업체 웹훅 설정에 이 주소를 넣습니다. POST·PUT·PATCH·DELETE를 받고, 뒤에 경로·쿼리를 붙여도 됩니다.')).toBeOnTheScreen();
		await fireEvent.press(button('공유'));
		expect(share).toHaveBeenCalledWith({ message: 'http://api.test/in/slug-3' });
	});

	it('목록을 읽지 못하면 상세도 오류 문구', async () => {
		server.use(http.get(url('/projects/:id/sources'), () => HttpResponse.json({ code: 'x', message: '소스를 읽지 못했습니다.' }, { status: 500 })));
		await renderApp('/sources/3');
		expect(await screen.findByText('소스를 읽지 못했습니다.')).toBeOnTheScreen();
	});


	it('없는 소스면 문구', async () => {
		await renderApp('/sources/99');
		expect(await screen.findByText('소스를 찾을 수 없습니다.')).toBeOnTheScreen();
	});

	it('주소 새로 발급: 확인을 거치고, 새 주소를 보인다', async () => {
		jest.spyOn(Alert, 'alert');
		const seen = writes();
		let rotated = false;
		record('/projects/:id/sources', () => list([source(3, rotated ? { slug: 'new-slug' } : {})]));
		await renderApp('/sources/3');
		await fireEvent.press(await screen.findByRole('button', { name: '주소 새로 발급' }));
		expect(Alert.alert).toHaveBeenCalledWith('주소를 새로 발급할까요?', '옛 주소로 오는 요청은 바로 404가 됩니다. 업체 설정을 새 주소로 바꿔야 합니다.', [
			expect.objectContaining({ text: '그대로 두기', style: 'cancel' }),
			expect.objectContaining({ text: '새로 발급' }),
		]);
		alertButtons()[0].onPress?.();
		expect(seen).toHaveLength(0);
		rotated = true;
		await act(async () => alertButtons()[1].onPress?.());
		await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith('새 주소를 발급했습니다. 옛 주소는 바로 404입니다. 업체 설정을 바꾸세요.'));
		expect(seen.map((s) => `${s.method} ${s.path}`)).toEqual(['POST /projects/1/sources/3/rotate-slug']);
		await waitFor(() => expect(screen.getByTestId('ingress-url')).toHaveTextContent('http://api.test/in/new-slug'));
	});

	it('새로 발급 실패는 오류 Alert', async () => {
		jest.spyOn(Alert, 'alert');
		writes(() => new HttpResponse(null, { status: 500 }));
		await openDetail();
		await fireEvent.press(button('주소 새로 발급'));
		await act(async () => alertButtons()[1].onPress?.());
		await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith('요청에 실패했습니다.'));
	});

	it('서명 끈 채 저장하면 키·설정 null, 이름은 trim', async () => {
		jest.spyOn(Alert, 'alert');
		const seen = writes();
		await openDetail();
		expect(screen.getByLabelText('이름')).toHaveDisplayValue('stripe');
		expect(screen.getByText('끄면 이 주소로 오는 요청을 전부 받습니다. 토스 결제·포트원 V1처럼 서명이 없는 업체는 끄세요.')).toBeOnTheScreen();
		await fireEvent.changeText(screen.getByLabelText('이름'), '  ');
		expect(button('저장')).toBeDisabled();
		await fireEvent.changeText(screen.getByLabelText('이름'), ' 결제 ');
		await fireEvent.press(button('저장'));
		await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith('저장했습니다.'));
		expect(seen).toEqual([{ method: 'PATCH', path: '/projects/1/sources/3', body: { name: '결제', signing_secret: null, signature_config: null } }]);
	});

	it('서명을 켜면 키·헤더가 있어야 저장, 빈 선택 칸은 빠진다', async () => {
		jest.spyOn(Alert, 'alert');
		const seen = writes();
		await openDetail({ signature_config: signature });
		expect(screen.getByLabelText('업체 서명을 검증한다')).toHaveProp('value', true);
		expect(screen.getByText('(저장된 키는 볼 수 없어 다시 넣습니다)')).toBeOnTheScreen();
		expect(screen.getByLabelText('서명 헤더')).toHaveDisplayValue('x-hub-signature-256');
		expect(screen.getByLabelText('허용 오차(초)').props.keyboardType).toBe('number-pad');
		expect(button('저장')).toBeDisabled();
		await fireEvent.changeText(screen.getByLabelText('서명 키'), ' key ');
		expect(button('저장')).toBeEnabled();
		for (const out of ['0', '3601']) {
			await fireEvent.changeText(screen.getByLabelText('허용 오차(초)'), out);
			expect(button('저장')).toBeDisabled();
		}
		await fireEvent.changeText(screen.getByLabelText('허용 오차(초)'), '3600');
		expect(button('저장')).toBeEnabled();
		await fireEvent.changeText(screen.getByLabelText('허용 오차(초)'), '1.5');
		expect(button('저장')).toBeDisabled();
		await fireEvent.changeText(screen.getByLabelText('허용 오차(초)'), '60');
		await fireEvent.changeText(screen.getByLabelText('서명 앞 문자열'), '');
		await fireEvent.changeText(screen.getByLabelText('서명 대상'), ' ');
		await fireEvent.changeText(screen.getByLabelText('시각 헤더'), ' x-ts ');
		await fireEvent.changeText(screen.getByLabelText('이벤트 ID 헤더'), 'x-id');
		await fireEvent.press(screen.getAllByRole('button', { name: 'base64' })[0]!);
		await fireEvent.press(screen.getAllByRole('button', { name: 'base64' })[1]!);
		await fireEvent.press(button('저장'));
		await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith('저장했습니다.'));
		expect(seen[0]?.body).toEqual({
			name: 'stripe',
			signing_secret: 'key',
			signature_config: { header: 'x-hub-signature-256', encoding: 'base64', secret_encoding: 'base64', signed_payload: '{body}', tolerance_sec: 60, timestamp_header: 'x-ts', event_id_header: 'x-id' },
		});
	});

	it('저장 실패는 오류 Alert', async () => {
		jest.spyOn(Alert, 'alert');
		writes(() => HttpResponse.json({ code: 'validation_failed', message: '이름이 너무 깁니다.' }, { status: 400 }));
		await openDetail();
		await fireEvent.press(button('저장'));
		await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith('이름이 너무 깁니다.'));
	});

	it('삭제: 확인을 거치고, 지우면 목록으로', async () => {
		jest.spyOn(Alert, 'alert');
		const seen = writes(() => new HttpResponse(null, { status: 204 }));
		let gone = false;
		record('/projects/:id/sources', () => list(gone ? [] : [source(3)]));
		const result = await renderApp('/sources');
		await fireEvent.press(await screen.findByText('stripe'));
		await fireEvent.press(await screen.findByRole('button', { name: '소스 삭제' }));
		expect(Alert.alert).toHaveBeenCalledWith('이 소스를 지울까요?', '이 주소로 오는 웹훅은 더 받지 않고, 이어진 연결도 지워집니다. 이미 받은 이벤트는 남습니다.', [
			expect.objectContaining({ text: '그대로 두기', style: 'cancel' }),
			expect.objectContaining({ text: '지우기', style: 'destructive' }),
		]);
		alertButtons()[0].onPress?.();
		expect(seen).toHaveLength(0);
		gone = true;
		await act(async () => alertButtons()[1].onPress?.());
		await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith('소스를 지웠습니다. 받은 이벤트는 "삭제된 소스"로 남습니다.'));
		expect(seen.map((s) => `${s.method} ${s.path}`)).toEqual(['DELETE /projects/1/sources/3']);
		await waitFor(() => expect(result.getPathname()).toBe('/sources'));
		expect(await screen.findByText('소스가 없습니다. 소스를 만들면 웹훅을 받을 주소가 발급됩니다.')).toBeOnTheScreen();
	});

	it('삭제 실패는 오류 Alert, 화면 유지', async () => {
		jest.spyOn(Alert, 'alert');
		writes(() => HttpResponse.json({ code: 'x', message: '지울 수 없습니다.' }, { status: 409 }));
		const { result } = await openDetail();
		await fireEvent.press(button('소스 삭제'));
		await act(async () => alertButtons()[1].onPress?.());
		await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith('지울 수 없습니다.'));
		expect(result.getPathname()).toBe('/sources/3');
	});
});

describe('새 소스', () => {
	it('만들면 Alert 후 그 소스 상세로, 받는 주소가 보인다', async () => {
		jest.spyOn(Alert, 'alert');
		const seen = writes(() => HttpResponse.json(source(8, { name: '토스' })));
		let made = false;
		record('/projects/:id/sources', () => list(made ? [source(8, { name: '토스' })] : []));
		const result = await renderApp('/sources');
		await fireEvent.press(await screen.findByRole('button', { name: '새 소스' }));
		await waitFor(() => expect(result.getPathname()).toBe('/sources/new'));
		expect(headerTitles()).toContain('새 소스');
		expect(button('만들기')).toBeDisabled();
		await fireEvent.changeText(screen.getByLabelText('이름'), '토스');
		await fireEvent(screen.getByLabelText('업체 서명을 검증한다'), 'valueChange', true);
		expect(screen.getByText('(저장하면 다시 볼 수 없습니다)')).toBeOnTheScreen();
		expect(button('만들기')).toBeDisabled();
		await fireEvent(screen.getByLabelText('업체 서명을 검증한다'), 'valueChange', false);
		made = true;
		await fireEvent.press(button('만들기'));
		await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith('소스를 만들었습니다. 받는 주소를 업체 설정에 넣으세요.'));
		expect(seen).toEqual([{ method: 'POST', path: '/projects/1/sources', body: { name: '토스', signing_secret: null, signature_config: null } }]);
		await waitFor(() => expect(result.getPathname()).toBe('/sources/8'));
		expect(await screen.findByTestId('ingress-url')).toHaveTextContent('http://api.test/in/slug-8');
	});

	it('만들기 실패는 오류 Alert, 화면 유지', async () => {
		jest.spyOn(Alert, 'alert');
		writes(() => HttpResponse.json({ code: 'x', message: '만들 수 없습니다.' }, { status: 400 }));
		const result = await renderApp('/sources/new');
		await fireEvent.changeText(await screen.findByLabelText('이름'), 'a');
		await fireEvent.press(button('만들기'));
		await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith('만들 수 없습니다.'));
		expect(result.getPathname()).toBe('/sources/new');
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
