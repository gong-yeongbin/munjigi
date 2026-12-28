import { notifyManager } from '@tanstack/react-query';
import { queryClient } from '@/shared/api/query-client';
import { server, API } from './test/server';

process.env.EXPO_PUBLIC_API_URL = API;
// 실패 응답 테스트가 재시도(기본 3번, 백오프)를 기다리지 않게.
// 화면에서 내려간 쿼리와 끝난 mutation은 gcTime(기본 5분) 타이머를 걸어 jest가 끝나지 못한다. Infinity면 타이머를 걸지 않는다(테스트는 5분 안에 끝나고 로그아웃이 캐시를 비운다)
queryClient.setDefaultOptions({ queries: { retry: false, gcTime: Infinity }, mutations: { gcTime: Infinity } });
// Query의 변경 알림은 기본이 setTimeout(0)이다. renderRouter가 켠 가짜 타이머에 걸리면 알림이 사라져 화면이 안 바뀐다.
// 가짜 타이머가 건드리지 않는 Promise로 알린다
notifyManager.setScheduler((callback) => void Promise.resolve().then(callback));

// 보안 저장소를 메모리로 대신한다
jest.mock('expo-secure-store', () => {
	const store = new Map<string, string>();
	return {
		__store: store,
		getItemAsync: jest.fn((key: string) => Promise.resolve(store.get(key) ?? null)),
		setItemAsync: jest.fn((key: string, value: string) => {
			store.set(key, value);
			return Promise.resolve();
		}),
		deleteItemAsync: jest.fn((key: string) => {
			store.delete(key);
			return Promise.resolve();
		}),
	};
});

// 네이티브 구글 로그인. 테스트가 signIn 결과를 바꿔 끼운다
jest.mock('@react-native-google-signin/google-signin', () => ({
	GoogleSignin: {
		configure: jest.fn(),
		hasPlayServices: jest.fn(() => Promise.resolve(true)),
		signIn: jest.fn(() => Promise.resolve({ type: 'success', data: { idToken: 'google-id-token' } })),
		signOut: jest.fn(() => Promise.resolve(null)),
		revokeAccess: jest.fn(() => Promise.resolve(null)),
	},
}));

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
	server.resetHandlers();
	(jest.requireMock('expo-secure-store') as { __store: Map<string, string> }).__store.clear();
});
afterAll(() => server.close());
