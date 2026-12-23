import { StyleSheet, Text, View } from 'react-native';

// 첫 화면. 실제 화면은 2단계부터
export default function Index() {
	return (
		<View style={styles.container}>
			<Text style={styles.title}>munjigi</Text>
		</View>
	);
}

const styles = StyleSheet.create({
	container: { flex: 1, alignItems: 'center', justifyContent: 'center' },
	title: { fontSize: 32, fontWeight: '700' },
});
