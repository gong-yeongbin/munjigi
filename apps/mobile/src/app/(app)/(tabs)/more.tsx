import { router } from 'expo-router';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { signOut } from '@/features/auth/session';

const MENU = [
	['소스', '/sources'],
	['목적지', '/destinations'],
	['프로젝트 설정', '/settings'],
	['사용량', '/usage'],
	['내 정보', '/me'],
	['요금 안내', '/pricing'],
] as const;

// 웹 개인정보처리방침. 스토어(Play)가 앱 안에서도 볼 수 있기를 요구해 브라우저로 연다
const PRIVACY_URL = 'https://www.munjigi.dev/privacy';

// 더보기. 소스·목적지·프로젝트 설정·사용량·내 정보·요금 안내, 개인정보처리방침과 로그아웃
export default function More() {
	return (
		<View style={styles.container}>
			<Text style={styles.title}>더보기</Text>
			{MENU.map(([label, href]) => (
				<Pressable key={href} accessibilityRole="button" style={styles.item} onPress={() => router.push(href)}>
					<Text style={styles.menu}>{label}</Text>
				</Pressable>
			))}
			<Pressable accessibilityRole="link" style={styles.item} onPress={() => void Linking.openURL(PRIVACY_URL)}>
				<Text style={styles.menu}>개인정보처리방침</Text>
			</Pressable>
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
	menu: { fontSize: 16 },
	danger: { color: '#d33', fontSize: 16 },
});
