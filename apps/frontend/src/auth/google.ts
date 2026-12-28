// 구글 로그인(Google Identity Services). 스크립트를 한 번 받아 버튼을 그리고, 사용자가 고르면 ID 토큰을 준다.
// 그 토큰을 백엔드 POST /auth/google에 넘기면 우리 JWT가 온다
type CredentialResponse = { credential: string };
type GoogleId = {
	initialize(options: { client_id: string; callback: (response: CredentialResponse) => void; ux_mode?: 'popup' }): void;
	renderButton(parent: HTMLElement, options: { theme?: 'outline' | 'filled_blue'; size?: 'large'; text?: 'signin_with' | 'continue_with'; width?: number; locale?: string }): void;
	revoke(hint: string, done: () => void): void;
};
declare global {
	interface Window {
		google?: { accounts: { id: GoogleId } };
	}
}

const SCRIPT = 'https://accounts.google.com/gsi/client';
let loading: Promise<GoogleId> | null = null;

export function loadGoogle(): Promise<GoogleId> {
	if (window.google) return Promise.resolve(window.google.accounts.id);
	loading ??= new Promise((resolve, reject) => {
		const script = document.createElement('script');
		script.src = SCRIPT;
		script.async = true;
		script.onload = () => (window.google ? resolve(window.google.accounts.id) : reject(new Error('구글 로그인 스크립트를 불러오지 못했습니다.')));
		script.onerror = () => reject(new Error('구글 로그인 스크립트를 불러오지 못했습니다.'));
		document.head.appendChild(script);
	});
	return loading;
}

// parent 안에 구글 버튼을 그린다. 사용자가 계정을 고르면 onToken(ID 토큰)
export async function renderGoogleButton(parent: HTMLElement, clientId: string, onToken: (idToken: string) => void): Promise<void> {
	const id = await loadGoogle();
	id.initialize({ client_id: clientId, callback: ({ credential }) => onToken(credential), ux_mode: 'popup' });
	id.renderButton(parent, { theme: 'outline', size: 'large', text: 'continue_with', width: 336, locale: 'ko' });
}

// 탈퇴할 때 구글 계정 쪽 연결(서드 파티 앱 목록의 munjigi)을 끊는다. 서버는 구글 토큰을 갖고 있지 않아 브라우저에서 한다.
// 클라이언트 ID가 없는 로컬(개발용 토큰)이거나 스크립트·네트워크가 실패해도 탈퇴는 이미 끝났으니 오류를 던지지 않는다
export async function revokeGoogle(clientId: string | undefined, email: string): Promise<void> {
	if (!clientId) return;
	try {
		const id = await loadGoogle();
		id.initialize({ client_id: clientId, callback: () => undefined });
		await new Promise<void>((resolve) => id.revoke(email, resolve));
	} catch {
		// 위 주석대로 무시한다
	}
}
