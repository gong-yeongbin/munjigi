import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { App } from './App';
import { setToken } from './auth/token';
import { renderApp, withQuery } from './test/render';

describe('App', () => {
	it('/ 는 랜딩이다', () => {
		localStorage.clear();
		render(withQuery(
			<MemoryRouter initialEntries={['/']}>
				<App scope="all" />
			</MemoryRouter>)
		);
		expect(screen.getByRole('heading', { level: 1, name: /웹훅을 안전하게 받아/ })).toBeDefined();
	});

	it('/login 은 로그인이다', () => {
		localStorage.clear();
		render(withQuery(
			<MemoryRouter initialEntries={['/login']}>
				<App scope="all" />
			</MemoryRouter>)
		);
		expect(screen.getByRole('button', { name: /Google 계정으로 로그인/ })).toBeDefined();
	});

	it('/developers 는 준비 중이다. 상단 메뉴에는 없다', () => {
		localStorage.clear();
		render(withQuery(
			<MemoryRouter initialEntries={['/developers']}>
				<App scope="all" />
			</MemoryRouter>)
		);
		expect(screen.getByText('준비 중입니다.')).toBeDefined();
		expect(screen.queryByRole('link', { name: '개발자' })).toBeNull();
		expect(screen.getByRole('link', { name: '문서' }).getAttribute('href')).toBe('/docs');
	});
});

// 정식 주소(canonical)는 www + 경로. head에 늘 하나만
describe('canonical', () => {
	const canonicals = () => [...document.head.querySelectorAll('link[rel="canonical"]')].map((l) => l.getAttribute('href'));
	beforeEach(() => localStorage.clear());

	it('/ 는 www 루트다', () => {
		renderApp('/');
		expect(canonicals()).toEqual(['https://www.munjigi.dev/']);
	});

	it('/pricing 은 자기 경로다. 쿼리는 넣지 않는다', () => {
		const { unmount } = renderApp('/pricing');
		expect(canonicals()).toEqual(['https://www.munjigi.dev/pricing']);
		unmount();
		renderApp('/pricing?ref=x');
		expect(canonicals()).toEqual(['https://www.munjigi.dev/pricing']);
	});

	it('경로를 옮기면 새 경로 하나만 남는다', async () => {
		renderApp('/');
		await userEvent.click(within(screen.getByRole('banner')).getByRole('link', { name: '요금' }));
		expect(canonicals()).toEqual(['https://www.munjigi.dev/pricing']);
	});

	it('landing 범위에서 닫힌 경로는 / 로 바뀐 뒤 / 를 가리킨다', () => {
		renderApp('/pricing', { scope: 'landing' });
		expect(screen.getByRole('heading', { level: 1, name: /웹훅을 안전하게 받아/ })).toBeDefined();
		expect(canonicals()).toEqual(['https://www.munjigi.dev/']);
	});

	it('admin 범위는 내 정보를 읽는 동안 아무것도 그리지 않고, 읽은 뒤 하나', async () => {
		setToken('jwt');
		renderApp('/', { scope: 'admin' });
		expect(canonicals()).toEqual([]);
		expect(await screen.findByRole('heading', { level: 1, name: /웹훅을 안전하게 받아/ })).toBeDefined();
		expect(canonicals()).toEqual(['https://www.munjigi.dev/']);
	});
});
