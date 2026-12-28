import { GoogleSignin } from '@react-native-google-signin/google-signin';
import { GoogleSignInError, googleEnabled, googleIdToken, googleRevoke, googleSignOut } from '@/features/auth/google';

const signIn = jest.mocked(GoogleSignin.signIn);

describe('구글 로그인 모듈', () => {
	beforeEach(() => {
		process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID = 'web-client';
		jest.clearAllMocks();
	});
	afterEach(() => {
		delete process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
	});

	it('client ID가 있으면 쓸 수 있고, 웹 client ID로 configure한다', async () => {
		expect(googleEnabled()).toBe(true);
		expect(await googleIdToken()).toBe('google-id-token');
		expect(GoogleSignin.configure).toHaveBeenCalledWith({ webClientId: 'web-client', iosClientId: undefined });
	});

	it('iOS client ID가 있으면 같이 configure한다', async () => {
		process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID = 'ios-client';
		await googleIdToken();
		expect(GoogleSignin.configure).toHaveBeenCalledWith({ webClientId: 'web-client', iosClientId: 'ios-client' });
		delete process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;
	});

	it('client ID가 없으면 쓸 수 없고 signOut도 모듈을 부르지 않는다', async () => {
		delete process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
		expect(googleEnabled()).toBe(false);
		await googleSignOut();
		expect(GoogleSignin.configure).not.toHaveBeenCalled();
		expect(GoogleSignin.signOut).not.toHaveBeenCalled();
	});

	it('사용자가 닫으면 null', async () => {
		signIn.mockResolvedValueOnce({ type: 'cancelled', data: null });
		expect(await googleIdToken()).toBeNull();
	});

	it('idToken이 없거나 구글 쪽이 실패하면 GoogleSignInError', async () => {
		signIn.mockResolvedValueOnce({ type: 'success', data: { idToken: null } } as never);
		await expect(googleIdToken()).rejects.toBeInstanceOf(GoogleSignInError);
		signIn.mockRejectedValueOnce(new Error('PLAY_SERVICES_NOT_AVAILABLE'));
		await expect(googleIdToken()).rejects.toBeInstanceOf(GoogleSignInError);
		signIn.mockRejectedValueOnce('문자열 오류');
		await expect(googleIdToken()).rejects.toBeInstanceOf(GoogleSignInError);
	});

	it('signOut은 client ID가 있으면 부르고, 실패는 무시한다', async () => {
		await googleSignOut();
		expect(GoogleSignin.signOut).toHaveBeenCalledTimes(1);
		jest.mocked(GoogleSignin.signOut).mockRejectedValueOnce(new Error('x'));
		await expect(googleSignOut()).resolves.toBeUndefined();
	});

	it('revoke는 client ID가 있으면 revokeAccess를 부르고 실패는 무시, 없으면 모듈을 부르지 않는다', async () => {
		await googleRevoke();
		expect(GoogleSignin.revokeAccess).toHaveBeenCalledTimes(1);
		jest.mocked(GoogleSignin.revokeAccess).mockRejectedValueOnce(new Error('x'));
		await expect(googleRevoke()).resolves.toBeUndefined();
		delete process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
		jest.clearAllMocks();
		await googleRevoke();
		expect(GoogleSignin.revokeAccess).not.toHaveBeenCalled();
	});
});
