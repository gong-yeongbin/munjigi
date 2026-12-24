import type { ConfigContext, ExpoConfig } from 'expo/config';
import appConfig from '../app.config';

const base = { name: 'munjigi', slug: 'munjigi', plugins: ['expo-router', '@react-native-google-signin/google-signin'] } as ExpoConfig;
const run = () => appConfig({ config: base } as ConfigContext);

describe('app.config', () => {
	afterEach(() => {
		delete process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;
	});

	it('iOS client ID가 없으면 app.json 그대로', () => {
		expect(run()).toBe(base);
	});

	it('iOS client ID를 뒤집어 구글 로그인 플러그인의 iosUrlScheme으로 넣는다', () => {
		process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID = '123-abc.apps.googleusercontent.com';
		expect(run().plugins).toEqual(['expo-router', ['@react-native-google-signin/google-signin', { iosUrlScheme: 'com.googleusercontent.apps.123-abc' }]]);
	});

	it('app.json에 plugins가 없으면 빈 배열', () => {
		process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID = '123-abc.apps.googleusercontent.com';
		expect(appConfig({ config: { name: 'munjigi', slug: 'munjigi' } } as ConfigContext).plugins).toEqual([]);
	});
});
