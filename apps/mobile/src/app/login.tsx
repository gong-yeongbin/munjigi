import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { loginWithGoogle } from '@/features/auth/api';
import { errorMessage } from '@/shared/api/client';
import { GoogleSignInError, googleEnabled, googleIdToken } from '@/features/auth/google';
import { signIn } from '@/features/auth/session';

// 로그인. 성공하면 보호 라우팅이 탭으로 옮긴다.
// 구글 client ID가 없는 로컬·Expo Go에서는 EXPO_PUBLIC_DEV_TOKEN(시드 유저)으로 들어가는 개발용 버튼
export default function Login() {
	const insets = useSafeAreaInsets();
	const [error, setError] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);

	const google = async () => {
		setBusy(true);
		setError(null);
		try {
			const idToken = await googleIdToken();
			if (idToken === null) return;
			await signIn(await loginWithGoogle(idToken));
		} catch (e) {
			setError(e instanceof GoogleSignInError ? '구글 로그인에 실패했습니다.' : errorMessage(e));
		} finally {
			setBusy(false);
		}
	};
	const dev = () => void signIn(process.env.EXPO_PUBLIC_DEV_TOKEN || 'dev');

	return (
		<ScrollView style={styles.screen} contentContainerStyle={[styles.container, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }]}>
			<View style={styles.body}>
				<Text style={styles.logo}>munjigi</Text>
				<Text style={styles.muted}>구글 계정으로 바로 시작할 수 있습니다.</Text>
			</View>
			{error && <Text style={styles.error}>{error}</Text>}
			{googleEnabled() ? (
				<Pressable accessibilityRole="button" disabled={busy} style={styles.button} onPress={() => void google()}>
					<Text style={styles.buttonText}>Google로 계속</Text>
				</Pressable>
			) : (
				<Pressable accessibilityRole="button" style={styles.button} onPress={dev}>
					<Text style={styles.buttonText}>개발용 로그인</Text>
				</Pressable>
			)}
		</ScrollView>
	);
}

const styles = StyleSheet.create({
	screen: { backgroundColor: '#fff' },
	container: { flexGrow: 1, paddingHorizontal: 24, gap: 16 },
	body: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
	logo: { color: '#208AEF', fontSize: 36, fontWeight: '700' },
	muted: { color: '#666', fontSize: 16, textAlign: 'center' },
	button: { borderWidth: 1, borderColor: '#ccc', borderRadius: 12, paddingVertical: 16, alignItems: 'center' },
	buttonText: { fontSize: 17, fontWeight: '600' },
	error: { color: '#d33', textAlign: 'center' },
});
