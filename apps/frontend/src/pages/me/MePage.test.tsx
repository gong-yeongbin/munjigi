import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { setToken } from '@/auth/token';
import { server } from '@/test/msw';
import { renderApp } from '@/test/render';

describe('MePage', () => {
	beforeEach(() => {
		localStorage.clear();
		setToken('jwt');
	});

	it('내 이름·이메일·플랜·가입일을 보여주고 로그아웃한다', async () => {
		renderApp('/app/me');
		expect(await screen.findByText('seed@munjigi.local')).toBeDefined();
		expect(screen.getByText('시드')).toBeDefined();
		expect(screen.getByText('Pro')).toBeDefined();
		expect(screen.queryByText('로그인')).toBeNull();
		await userEvent.setup().click(screen.getByRole('button', { name: '로그아웃' }));
		expect(await screen.findByRole('button', { name: /Google 계정으로 로그인/ })).toBeDefined();
	});

	it('조회가 실패하면 오류를 보여준다', async () => {
		server.use(http.get('/api/users/me', () => HttpResponse.json({ code: 'user_not_found', message: '유저가 없습니다.' }, { status: 404 })));
		renderApp('/app/me');
		expect(await screen.findByText('유저가 없습니다.')).toBeDefined();
	});

	it('계정 삭제는 이메일을 똑같이 입력해야 버튼이 켜지고, 지우면 토큰을 지우고 랜딩으로 간다', async () => {
		let deleted = 0;
		server.use(
			http.delete('/api/users/me', () => {
				deleted++;
				return new HttpResponse(null, { status: 204 });
			})
		);
		const user = userEvent.setup();
		renderApp('/app/me');
		await user.click(await screen.findByRole('button', { name: '계정 삭제' }));
		const confirm = screen.getByRole('button', { name: '삭제' });
		expect((confirm as HTMLButtonElement).disabled).toBe(true);
		await user.type(screen.getByLabelText('이메일 확인'), 'seed@munjigi');
		expect((confirm as HTMLButtonElement).disabled).toBe(true);
		await user.type(screen.getByLabelText('이메일 확인'), '.local');
		expect((confirm as HTMLButtonElement).disabled).toBe(false);
		await user.click(confirm);
		expect(await screen.findByRole('heading', { level: 1, name: /웹훅을 안전하게 받아/ })).toBeDefined();
		expect(deleted).toBe(1);
		expect(localStorage.getItem('munjigi.token')).toBeNull();
		expect(await screen.findByText('계정을 삭제했습니다.')).toBeDefined();
	});

	it('그대로 두기를 누르면 지우지 않는다', async () => {
		let deleted = 0;
		server.use(
			http.delete('/api/users/me', () => {
				deleted++;
				return new HttpResponse(null, { status: 204 });
			})
		);
		const user = userEvent.setup();
		renderApp('/app/me');
		await user.click(await screen.findByRole('button', { name: '계정 삭제' }));
		await user.click(screen.getByRole('button', { name: '그대로 두기' }));
		expect(deleted).toBe(0);
		expect(localStorage.getItem('munjigi.token')).toBe('jwt');
	});

	it('구독 중이라 서버가 거부하면 메시지를 보여 주고 로그인을 유지한다', async () => {
		server.use(http.delete('/api/users/me', () => HttpResponse.json({ code: 'subscription_conflict', message: '구독을 먼저 해지하세요.' }, { status: 409 })));
		const user = userEvent.setup();
		renderApp('/app/me');
		await user.click(await screen.findByRole('button', { name: '계정 삭제' }));
		await user.type(screen.getByLabelText('이메일 확인'), 'seed@munjigi.local');
		await user.click(screen.getByRole('button', { name: '삭제' }));
		expect(await screen.findByText('구독을 먼저 해지하세요.')).toBeDefined();
		expect(localStorage.getItem('munjigi.token')).toBe('jwt');
	});
});
