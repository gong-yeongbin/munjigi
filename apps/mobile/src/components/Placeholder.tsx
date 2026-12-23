import { StyleSheet, Text, View } from 'react-native';

// 탭의 빈 화면. 실제 목록은 3단계(ADR 0009)
export function Placeholder({ title }: { title: string }) {
	return (
		<View style={styles.container}>
			<Text style={styles.title}>{title}</Text>
		</View>
	);
}

const styles = StyleSheet.create({
	container: { flex: 1, alignItems: 'center', justifyContent: 'center' },
	title: { fontSize: 24, fontWeight: '700' },
});
