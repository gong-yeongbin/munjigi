import { revokeGoogle } from './google';

describe('revokeGoogle', () => {
	afterEach(() => {
		delete window.google;
	});

	// 구글 스크립트 대신 window.google을 가짜로 둔다. revoke는 바로 끝났다고 알린다
	const fakeGoogle = (initialize = vi.fn()) => {
		const id = { initialize, renderButton: vi.fn(), revoke: vi.fn((_hint: string, done: () => void) => done()) };
		window.google = { accounts: { id } };
		return id;
	};

	it('클라이언트 ID로 초기화한 뒤 그 이메일의 연결을 끊는다', async () => {
		const id = fakeGoogle();
		await revokeGoogle('client-123', 'a@example.com');
		expect(id.initialize).toHaveBeenCalledWith(expect.objectContaining({ client_id: 'client-123' }));
		expect(id.revoke).toHaveBeenCalledWith('a@example.com', expect.any(Function));
	});

	it('클라이언트 ID가 없으면(로컬 개발용 토큰) 아무것도 하지 않는다', async () => {
		const id = fakeGoogle();
		await revokeGoogle(undefined, 'a@example.com');
		expect(id.revoke).not.toHaveBeenCalled();
	});

	it('구글 쪽이 실패해도 오류를 던지지 않는다(탈퇴는 이미 끝났다)', async () => {
		fakeGoogle(
			vi.fn(() => {
				throw new Error('gis');
			})
		);
		await expect(revokeGoogle('client-123', 'a@example.com')).resolves.toBeUndefined();
	});
});
