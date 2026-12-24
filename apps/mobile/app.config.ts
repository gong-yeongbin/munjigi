import type { ConfigContext, ExpoConfig } from 'expo/config';

const GOOGLE_PLUGIN = '@react-native-google-signin/google-signin';

// app.json을 받아 구글 로그인 플러그인에 iOS URL scheme을 넣는다(ADR 0012).
// scheme은 iOS client ID를 뒤집은 값이라, ID를 eas.json env 한 곳에만 두려고 여기서 만든다.
// ID가 없으면 app.json 그대로다(Android 빌드는 이 값이 필요 없다)
export default ({ config }: ConfigContext): ExpoConfig => {
	const iosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;
	if (!iosClientId) return config as ExpoConfig;
	const iosUrlScheme = `com.googleusercontent.apps.${iosClientId.replace(/\.apps\.googleusercontent\.com$/, '')}`;
	const plugins = (config.plugins ?? []).map((plugin) => (plugin === GOOGLE_PLUGIN ? [GOOGLE_PLUGIN, { iosUrlScheme }] : plugin));
	return { ...config, plugins } as ExpoConfig;
};
