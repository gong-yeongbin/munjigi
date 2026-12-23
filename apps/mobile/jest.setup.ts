import { queryClient } from './src/api/query-client';
import { server, API } from './test/server';

process.env.EXPO_PUBLIC_API_URL = API;
// 실패 응답 테스트가 재시도(기본 3번, 백오프)를 기다리지 않게
queryClient.setDefaultOptions({ queries: { retry: false } });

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
	},
}));

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
	server.resetHandlers();
	(jest.requireMock('expo-secure-store') as { __store: Map<string, string> }).__store.clear();
});
afterAll(() => server.close());
