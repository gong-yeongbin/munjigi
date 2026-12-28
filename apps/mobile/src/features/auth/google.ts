// 네이티브 구글 로그인. 웹 client ID를 넣어 토큰 audience가 웹과 같다(ADR 0009, 백엔드 그대로).
// iOS는 GoogleService-Info.plist가 없어 iOS client ID도 넘긴다(ADR 0012). Android는 이 값을 쓰지 않는다.
// 모듈은 client ID가 있을 때만 불러온다. Expo Go에는 이 네이티브 모듈이 없어서 미리 불러오면 앱이 죽는다
export class GoogleSignInError extends Error {}

const webClientId = () => process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
export const googleEnabled = (): boolean => Boolean(webClientId());

type Google = typeof import('@react-native-google-signin/google-signin');

function load(): Google {
	// 지연 로드. 동적 import()는 jest(vm 모듈 플래그 없음)에서 돌지 않아 require로 둔다
	// eslint-disable-next-line @typescript-eslint/no-require-imports
	const google = require('@react-native-google-signin/google-signin') as Google;
	google.GoogleSignin.configure({ webClientId: webClientId(), iosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID });
	return google;
}

// 사용자가 고른 계정의 ID 토큰. 사용자가 닫으면 null
export async function googleIdToken(): Promise<string | null> {
	try {
		const { GoogleSignin } = load();
		await GoogleSignin.hasPlayServices();
		const response = await GoogleSignin.signIn();
		if (response.type === 'cancelled') return null;
		if (!response.data.idToken) throw new Error('idToken 없음');
		return response.data.idToken;
	} catch (error) {
		throw new GoogleSignInError(error instanceof Error ? error.message : String(error));
	}
}

// 다음 로그인 때 계정을 다시 고르게 한다. 실패해도 로그아웃은 이어간다
export async function googleSignOut(): Promise<void> {
	if (!googleEnabled()) return;
	try {
		await load().GoogleSignin.signOut();
	} catch {
		// 무시
	}
}

// 탈퇴할 때 구글 계정 쪽 연결(서드 파티 앱 목록의 munjigi)을 끊는다. 서버는 구글 토큰을 갖고 있지 않아 기기에서 한다.
// 탈퇴는 이미 끝났으니 실패해도 무시한다
export async function googleRevoke(): Promise<void> {
	if (!googleEnabled()) return;
	try {
		await load().GoogleSignin.revokeAccess();
	} catch {
		// 무시
	}
}
