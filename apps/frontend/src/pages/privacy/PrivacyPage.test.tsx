import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { CONTACT_EMAIL, PrivacyPage } from './PrivacyPage';

describe('PrivacyPage', () => {
	it('제목, 11개 절, 보존 기간, 연락처 메일 링크를 보여준다', () => {
		render(
			<MemoryRouter>
				<PrivacyPage />
			</MemoryRouter>
		);
		expect(screen.getByRole('heading', { level: 1, name: '개인정보처리방침' })).toBeDefined();
		expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(11);
		expect(screen.getByText(/Starter 3일, Pro 7일/)).toBeDefined();
		expect(screen.getByText(/서버 로그: 14일 뒤/)).toBeDefined();
		const mails = screen.getAllByRole('link', { name: CONTACT_EMAIL });
		expect(mails.length).toBeGreaterThan(0);
		for (const mail of mails) expect(mail.getAttribute('href')).toBe(`mailto:${CONTACT_EMAIL}`);
	});

	it('공개 화면 푸터에서 개인정보처리방침으로 간다', () => {
		render(
			<MemoryRouter>
				<PrivacyPage />
			</MemoryRouter>
		);
		expect(screen.getByRole('link', { name: '개인정보처리방침' }).getAttribute('href')).toBe('/privacy');
	});

	it('탈퇴 방법을 담은 절에 #delete-account가 붙어 있다(Play 계정 삭제 요청 URL)', () => {
		const { container } = render(
			<MemoryRouter>
				<PrivacyPage />
			</MemoryRouter>
		);
		const section = container.querySelector('#delete-account');
		expect(section?.querySelector('h2')?.textContent).toBe('6. 이용자의 권리');
		expect(section?.textContent).toMatch(/“계정 삭제”로 직접/);
	});
});
