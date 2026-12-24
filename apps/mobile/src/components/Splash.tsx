import { StyleSheet, Text, View } from 'react-native';

const FEATURES = ['받는 즉시 저장', '실패하면 자동 재시도', '언제든 다시 보내기'] as const;

// 앱을 켰을 때 로그인 화면 전에 잠깐 보이는 소개(ADR 0010). 배경은 네이티브 스플래시(app.json)와 같은 색이라 이어져 보인다
export function Splash() {
	return (
		<View style={styles.container}>
			<Text style={styles.logo}>munjigi</Text>
			<Text style={styles.title}>{'웹훅을 안전하게 받아\n끝까지 전달합니다'}</Text>
			<View style={styles.features}>
				{FEATURES.map((feature) => (
					<Text key={feature} style={styles.feature}>
						✓ {feature}
					</Text>
				))}
			</View>
		</View>
	);
}

const styles = StyleSheet.create({
	container: { flex: 1, backgroundColor: '#208AEF', alignItems: 'center', justifyContent: 'center', gap: 24, padding: 24 },
	logo: { color: '#fff', fontSize: 36, fontWeight: '700' },
	title: { color: '#fff', fontSize: 26, fontWeight: '700', lineHeight: 36, textAlign: 'center' },
	features: { gap: 12 },
	feature: { color: '#fff', fontSize: 17 },
});
