import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { setToken } from '@/auth/token';
import { server, SOURCES } from '@/test/msw';
import { renderApp } from '@/test/render';

const user = () => userEvent.setup();

describe('SourcesPage', () => {
	beforeEach(() => {
		localStorage.clear();
		setToken('jwt');
	});

	it('소스를 이름·받는 주소·서명 검증으로 보여주고 주소를 복사한다', async () => {
		server.use(http.get('/api/projects/10/sources', () => HttpResponse.json({ data: [SOURCES[0], { ...SOURCES[0], id: 8, name: '깃허브', slug: 'zzz', signature_config: { header: 'x-hub-signature-256', prefix: 'sha256=' } }], next_cursor: null })));
		renderApp('/app/sources');
		expect(await screen.findByText('토스 결제')).toBeDefined();
		expect(screen.getByText('/in/abcdefghij0123456789')).toBeDefined();
		expect(screen.getByText('꺼짐')).toBeDefined();
		expect(screen.getByText('켜짐 · x-hub-signature-256')).toBeDefined();
		// user-event가 가짜 클립보드를 넣어 준다
		await user().click(screen.getByRole('button', { name: '토스 결제 주소 복사' }));
		expect(await navigator.clipboard.readText()).toBe('http://localhost:3000/api/in/abcdefghij0123456789');
		expect(await screen.findByText('복사됨')).toBeDefined();
	});

	it('새 소스: 서명 검증을 켜면 키·헤더가 필수이고, 만들면 상세가 열린다', async () => {
		const posted: unknown[] = [];
		server.use(
			http.post('/api/projects/10/sources', async ({ request }) => {
				posted.push(await request.json());
				return HttpResponse.json({ ...SOURCES[0], id: 9, name: '포트원', slug: 'newslug', signature_config: { header: 'webhook-signature' } }, { status: 201 });
			}),
			http.get('/api/projects/10/sources', () => HttpResponse.json({ data: posted.length ? [SOURCES[0], { ...SOURCES[0], id: 9, name: '포트원', slug: 'newslug', signature_config: { header: 'webhook-signature' } }] : SOURCES, next_cursor: null }))
		);
		renderApp('/app/sources');
		await screen.findByText('토스 결제');
		const u = user();
		await u.click(screen.getByRole('button', { name: '새 소스' }));
		const dialog = await screen.findByRole('dialog');
		const submit = within(dialog).getByRole('button', { name: '만들기' });
		await u.type(within(dialog).getByLabelText('이름'), '포트원');
		expect(submit.hasAttribute('disabled')).toBe(false);
		await u.click(within(dialog).getByRole('checkbox', { name: '업체 서명을 검증한다' }));
		expect(submit.hasAttribute('disabled')).toBe(true);
		await u.type(within(dialog).getByLabelText(/서명 키/), 'whsec_abc');
		await u.type(within(dialog).getByLabelText('서명 헤더'), 'webhook-signature');
		await u.type(within(dialog).getByLabelText('이벤트 ID 헤더'), 'webhook-id');
		await u.click(within(dialog).getByRole('combobox', { name: '키 인코딩' }));
		await u.click(await screen.findByRole('option', { name: 'base64' }));
		await u.click(submit);
		expect(await screen.findByText(/소스를 만들었습니다/)).toBeDefined();
		expect(posted[0]).toEqual({ name: '포트원', signing_secret: 'whsec_abc', signature_config: { header: 'webhook-signature', encoding: 'hex', secret_encoding: 'base64', signed_payload: '{body}', tolerance_sec: 300, event_id_header: 'webhook-id' } });
		// 만든 소스의 상세가 열려 받는 주소를 보여준다
		const sheet = await screen.findByRole('dialog');
		expect(within(sheet).getByLabelText('받는 주소').getAttribute('value')).toBe('http://localhost:3000/api/in/newslug');
	});

	it.each([
		['앞뒤 공백은 잘라 보낸다', ' sha256= ', 'sha256='],
		['공백뿐이면 보내지 않는다', '   ', undefined],
	])('새 소스: 서명 앞 문자열 — %s', async (_name, typed, expected) => {
		const posted: { signature_config: Record<string, unknown> }[] = [];
		server.use(
			http.post('/api/projects/10/sources', async ({ request }) => {
				posted.push((await request.json()) as (typeof posted)[number]);
				return HttpResponse.json({ ...SOURCES[0], id: 9, name: '포트원', slug: 'newslug', signature_config: { header: 'webhook-signature' } }, { status: 201 });
			})
		);
		renderApp('/app/sources');
		await screen.findByText('토스 결제');
		const u = user();
		await u.click(screen.getByRole('button', { name: '새 소스' }));
		const dialog = await screen.findByRole('dialog');
		await u.type(within(dialog).getByLabelText('이름'), '포트원');
		await u.click(within(dialog).getByRole('checkbox', { name: '업체 서명을 검증한다' }));
		await u.type(within(dialog).getByLabelText(/서명 키/), 'whsec_abc');
		await u.type(within(dialog).getByLabelText('서명 헤더'), 'webhook-signature');
		await u.type(within(dialog).getByLabelText('서명 앞 문자열'), typed);
		await u.click(within(dialog).getByRole('button', { name: '만들기' }));
		await waitFor(() => expect(posted).toHaveLength(1));
		const config = posted[0]!.signature_config;
		expect('prefix' in config).toBe(expected !== undefined);
		expect(config.prefix).toBe(expected);
	});

	it('상세: 서명을 끄고 저장하면 둘 다 null로 보낸다. 주소 새로 발급·삭제는 확인 뒤', async () => {
		const patched: unknown[] = [];
		server.use(
			http.patch('/api/projects/10/sources/7', async ({ request }) => {
				patched.push(await request.json());
				return HttpResponse.json(SOURCES[0]);
			}),
			http.post('/api/projects/10/sources/7/rotate-slug', () => HttpResponse.json({ ...SOURCES[0], slug: 'rotated' })),
			http.delete('/api/projects/10/sources/7', () => new HttpResponse(null, { status: 204 }))
		);
		renderApp('/app/sources?id=7');
		const u = user();
		const sheet = await screen.findByRole('dialog');
		await u.click(within(sheet).getByRole('button', { name: '저장' }));
		expect(await screen.findByText('저장했습니다.')).toBeDefined();
		expect(patched[0]).toEqual({ name: '토스 결제', signing_secret: null, signature_config: null });

		await u.click(within(sheet).getByRole('button', { name: '주소 새로 발급' }));
		await u.click(await screen.findByRole('button', { name: '새로 발급' }));
		expect(await screen.findByText(/새 주소를 발급했습니다/)).toBeDefined();

		await u.click(within(sheet).getByRole('button', { name: '소스 삭제' }));
		await u.click(await screen.findByRole('button', { name: '지우기' }));
		expect(await screen.findByText(/소스를 지웠습니다/)).toBeDefined();
		await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
	});

	it('만들기가 실패하면 백엔드 메시지를 보여준다', async () => {
		server.use(http.post('/api/projects/10/sources', () => HttpResponse.json({ code: 'plan_limit', message: '현재 플랜은 프로젝트마다 소스를 3개까지 만들 수 있습니다.' }, { status: 403 })));
		renderApp('/app/sources');
		await screen.findByText('토스 결제');
		const u = user();
		await u.click(screen.getByRole('button', { name: '새 소스' }));
		const dialog = await screen.findByRole('dialog');
		await u.type(within(dialog).getByLabelText('이름'), '넷째');
		await u.click(within(dialog).getByRole('button', { name: '만들기' }));
		expect(await screen.findByText(/소스를 3개까지/)).toBeDefined();
	});

	it('서명이 켜진 소스를 고치면 앞 문자열·시각 헤더·허용 오차가 같이 간다. 실패는 메시지로', async () => {
		const patched: unknown[] = [];
		server.use(
			http.get('/api/projects/10/sources', () => HttpResponse.json({ data: [{ ...SOURCES[0], id: 8, name: '깃허브', slug: 'zzz', signature_config: { header: 'x-hub-signature-256', prefix: 'sha256=' } }], next_cursor: null })),
			http.patch('/api/projects/10/sources/8', async ({ request }) => {
				patched.push(await request.json());
				return patched.length === 1 ? HttpResponse.json({ code: 'validation_failed', message: '요청이 올바르지 않습니다.' }, { status: 400 }) : HttpResponse.json(SOURCES[0]);
			}),
			http.post('/api/projects/10/sources/8/rotate-slug', () => HttpResponse.json({ code: 'source_not_found', message: '소스가 없습니다.' }, { status: 404 })),
			http.delete('/api/projects/10/sources/8', () => HttpResponse.json({ code: 'source_not_found', message: '지울 소스가 없습니다.' }, { status: 404 }))
		);
		renderApp('/app/sources?id=8');
		const u = user();
		const sheet = await screen.findByRole('dialog');
		expect(within(sheet).getByLabelText('서명 앞 문자열').getAttribute('value')).toBe('sha256=');
		expect(within(sheet).getByRole('button', { name: '저장' }).hasAttribute('disabled')).toBe(true);
		await u.type(within(sheet).getByLabelText(/서명 키/), 'secret2');
		await u.type(within(sheet).getByLabelText('시각 헤더'), 'x-timestamp');
		await u.clear(within(sheet).getByLabelText('허용 오차(초)'));
		await u.type(within(sheet).getByLabelText('허용 오차(초)'), '60');
		await u.clear(within(sheet).getByLabelText('서명 대상'));
		await u.type(within(sheet).getByLabelText('서명 대상'), '{{header:x-timestamp}.{{body}');
		await u.click(within(sheet).getByRole('combobox', { name: '서명 인코딩' }));
		await u.click(await screen.findByRole('option', { name: 'base64' }));
		await u.click(within(sheet).getByRole('button', { name: '저장' }));
		expect(await screen.findByText('요청이 올바르지 않습니다.')).toBeDefined();
		expect(patched[0]).toEqual({ name: '깃허브', signing_secret: 'secret2', signature_config: { header: 'x-hub-signature-256', encoding: 'base64', secret_encoding: 'utf8', signed_payload: '{header:x-timestamp}.{body}', tolerance_sec: 60, prefix: 'sha256=', timestamp_header: 'x-timestamp' } });

		await u.click(within(sheet).getByRole('button', { name: '주소 새로 발급' }));
		await u.click(await screen.findByRole('button', { name: '새로 발급' }));
		expect(await screen.findByText('소스가 없습니다.')).toBeDefined();
		await u.click(within(sheet).getByRole('button', { name: '소스 삭제' }));
		await u.click(await screen.findByRole('button', { name: '지우기' }));
		expect(await screen.findByText('지울 소스가 없습니다.')).toBeDefined();
	});

	describe('서명 키 만들기', () => {
		const HEX64 = /^[0-9a-f]{64}$/;
		const SIGNED = { ...SOURCES[0], id: 8, name: '깃허브', slug: 'zzz', signature_config: { header: 'x-hub-signature-256' } };
		const valueOf = (scope: HTMLElement) => (within(scope).getByLabelText(/서명 키/) as HTMLInputElement).value;
		// 앞 테스트의 토스트가 화면에 남아 있어 개수의 변화로 본다
		const toasts = (text: RegExp) => screen.queryAllByText(text).length;
		// 새 소스 창을 열고 서명 검증을 켠다
		const openNew = async (u: ReturnType<typeof user>) => {
			renderApp('/app/sources');
			await screen.findByText('토스 결제');
			await u.click(screen.getByRole('button', { name: '새 소스' }));
			const dialog = await screen.findByRole('dialog');
			await u.click(within(dialog).getByRole('checkbox', { name: '업체 서명을 검증한다' }));
			return dialog;
		};

		it('누르면 64자 hex로 칸을 채우고(있던 값도 덮어씀) 클립보드에 복사한다. 누를 때마다 바뀐다', async () => {
			const u = user();
			const dialog = await openNew(u);
			const field = within(dialog).getByLabelText(/서명 키/);
			expect(field.getAttribute('placeholder')).toBe('업체가 발급한 키, 없으면 키 만들기');
			expect(within(dialog).getByText('(저장하면 다시 볼 수 없습니다)')).toBeDefined();
			expect(within(dialog).queryByText('(저장된 키는 볼 수 없어 다시 넣습니다)')).toBeNull();

			await u.type(field, 'whsec_abc');
			await u.click(within(dialog).getByRole('button', { name: '키 만들기' }));
			const first = valueOf(dialog);
			expect(first).toMatch(HEX64);
			expect(screen.queryByRole('alertdialog')).toBeNull();
			expect(await navigator.clipboard.readText()).toBe(first);

			await u.click(within(dialog).getByRole('button', { name: '키 만들기' }));
			expect(valueOf(dialog)).toMatch(HEX64);
			expect(valueOf(dialog)).not.toBe(first);
			expect(await navigator.clipboard.readText()).toBe(valueOf(dialog));
		});

		it('폼을 제출하지 않고, 만들기를 누르면 그 키가 utf8 키 인코딩으로 간다', async () => {
			const posted: { signing_secret: string; signature_config: { secret_encoding: string } }[] = [];
			server.use(
				http.post('/api/projects/10/sources', async ({ request }) => {
					posted.push((await request.json()) as (typeof posted)[number]);
					return HttpResponse.json({ ...SOURCES[0], id: 9, name: '배포 알림', slug: 'newslug', signature_config: { header: 'x-signature' } }, { status: 201 });
				})
			);
			const u = user();
			const dialog = await openNew(u);
			await u.type(within(dialog).getByLabelText('이름'), '배포 알림');
			await u.type(within(dialog).getByLabelText(/서명 키/), 'whsec_abc');
			await u.type(within(dialog).getByLabelText('서명 헤더'), 'x-signature');
			const created = toasts(/소스를 만들었습니다/);
			await u.click(within(dialog).getByRole('button', { name: '키 만들기' }));
			const key = valueOf(dialog);
			// 제출되지 않았다: 요청도 토스트도 없고 창은 열린 채다
			await new Promise((resolve) => setTimeout(resolve, 50));
			expect(posted).toHaveLength(0);
			expect(toasts(/소스를 만들었습니다/)).toBe(created);
			expect(screen.getByRole('dialog')).toBe(dialog);
			expect(within(dialog).getByRole('button', { name: '만들기' }).hasAttribute('disabled')).toBe(false);

			await u.click(within(dialog).getByRole('button', { name: '만들기' }));
			await waitFor(() => expect(toasts(/소스를 만들었습니다/)).toBe(created + 1));
			expect(posted).toHaveLength(1);
			expect(posted[0]!.signing_secret).toBe(key);
			expect(posted[0]!.signature_config.secret_encoding).toBe('utf8');
		});

		it('복사가 실패하거나 클립보드가 없어도 칸은 채워진다', async () => {
			const u = user();
			const dialog = await openNew(u);
			const spy = vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('denied'));
			try {
				await u.click(within(dialog).getByRole('button', { name: '키 만들기' }));
				expect(valueOf(dialog)).toMatch(HEX64);
			} finally {
				spy.mockRestore();
			}

			const clipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
			Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
			try {
				const before = valueOf(dialog);
				await u.click(within(dialog).getByRole('button', { name: '키 만들기' }));
				expect(valueOf(dialog)).toMatch(HEX64);
				expect(valueOf(dialog)).not.toBe(before);
			} finally {
				if (clipboard) Object.defineProperty(navigator, 'clipboard', clipboard);
			}
		});

		it('수정 화면에서도 만들 수 있고 PATCH로 간다. 라벨은 기존 문구', async () => {
			const patched: { signing_secret: string; signature_config: { header: string; secret_encoding: string } }[] = [];
			server.use(
				http.get('/api/projects/10/sources', () => HttpResponse.json({ data: [SIGNED], next_cursor: null })),
				http.patch('/api/projects/10/sources/8', async ({ request }) => {
					patched.push((await request.json()) as (typeof patched)[number]);
					return HttpResponse.json(SIGNED);
				})
			);
			renderApp('/app/sources?id=8');
			const u = user();
			const sheet = await screen.findByRole('dialog');
			expect(within(sheet).getByText('(저장된 키는 볼 수 없어 다시 넣습니다)')).toBeDefined();
			expect(within(sheet).queryByText('(저장하면 다시 볼 수 없습니다)')).toBeNull();
			await u.click(within(sheet).getByRole('button', { name: '키 만들기' }));
			const first = valueOf(sheet);
			await u.click(within(sheet).getByRole('button', { name: '키 만들기' }));
			const key = valueOf(sheet);
			expect(first).toMatch(HEX64);
			expect(key).toMatch(HEX64);
			expect(key).not.toBe(first);

			const saved = toasts(/저장했습니다/);
			await u.click(within(sheet).getByRole('button', { name: '저장' }));
			await waitFor(() => expect(toasts(/저장했습니다/)).toBe(saved + 1));
			expect(patched).toHaveLength(1);
			expect(patched[0]!.signing_secret).toBe(key);
			expect(patched[0]!.signature_config).toMatchObject({ header: 'x-hub-signature-256', secret_encoding: 'utf8' });
		});

		it('서명 검증을 끄면 키 만들기 버튼이 없고 키·설정은 null로 간다', async () => {
			const posted: unknown[] = [];
			server.use(
				http.post('/api/projects/10/sources', async ({ request }) => {
					posted.push(await request.json());
					return HttpResponse.json({ ...SOURCES[0], id: 9, name: '넷째', slug: 'newslug' }, { status: 201 });
				})
			);
			renderApp('/app/sources');
			await screen.findByText('토스 결제');
			const u = user();
			await u.click(screen.getByRole('button', { name: '새 소스' }));
			const dialog = await screen.findByRole('dialog');
			expect(within(dialog).queryByRole('button', { name: '키 만들기' })).toBeNull();
			await u.type(within(dialog).getByLabelText('이름'), '넷째');
			await u.click(within(dialog).getByRole('button', { name: '만들기' }));
			await waitFor(() => expect(posted).toHaveLength(1));
			expect(posted[0]).toEqual({ name: '넷째', signing_secret: null, signature_config: null });
		});
	});

});
