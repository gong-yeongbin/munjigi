import { useSyncExternalStore } from 'react';
import { setUnauthorizedHandler } from '@/shared/api/client';
import { queryClient } from '@/shared/api/query-client';
import { googleSignOut } from './google';
import { clearProjectId, clearToken, getToken, setToken } from '@/shared/api/token';

// 로그인 상태. 보호 라우팅(_layout.tsx)이 이 값으로 로그인 화면과 탭을 나눈다.
// 401 처리가 컴포넌트 밖(axios)에서도 바꿔야 해서 React 상태가 아니라 모듈 저장소로 둔다
export type SessionStatus = 'loading' | 'signedIn' | 'signedOut';

let status: SessionStatus = 'loading';
const listeners = new Set<() => void>();

function set(next: SessionStatus) {
	status = next;
	for (const listener of listeners) listener();
}

const subscribe = (listener: () => void) => {
	listeners.add(listener);
	return () => listeners.delete(listener);
};

export const useSession = (): SessionStatus => useSyncExternalStore(subscribe, () => status);

// 앱을 켤 때 한 번. 만료는 미리 보지 않는다(401로 알게 된다)
export async function restoreSession(): Promise<void> {
	set((await getToken()) ? 'signedIn' : 'signedOut');
}

export async function signIn(token: string): Promise<void> {
	await setToken(token);
	set('signedIn');
}

// 로그아웃 버튼과 401이 같이 쓴다. 이미 로그아웃이면 다시 하지 않는다(401이 여러 개 와도 한 번)
export async function signOut(): Promise<void> {
	if (status === 'signedOut') return;
	set('signedOut');
	queryClient.clear();
	await Promise.all([clearToken(), clearProjectId(), googleSignOut()]);
}

setUnauthorizedHandler(signOut);
