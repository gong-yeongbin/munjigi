import { Pressable, StyleSheet, Text, View } from 'react-native';
import { signOut } from '@/auth/session';

// 더보기. 나머지 메뉴(소스·목적지·프로젝트 설정·사용량·내 정보·요금 안내)는 3단계
export default function More() {
	return (
		<View style={styles.container}>
			<Text style={styles.title}>더보기</Text>
			<Pressable accessibilityRole="button" style={styles.item} onPress={() => void signOut()}>
				<Text style={styles.danger}>로그아웃</Text>
			</Pressable>
		</View>
	);
}

const styles = StyleSheet.create({
	container: { flex: 1, padding: 20, gap: 12 },
	title: { fontSize: 24, fontWeight: '700' },
	item: { paddingVertical: 12 },
	danger: { color: '#d33', fontSize: 16 },
});
