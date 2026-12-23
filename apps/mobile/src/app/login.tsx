import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { loginWithGoogle } from '@/api/auth';
import { errorMessage } from '@/api/client';
import { GoogleSignInError, googleEnabled, googleIdToken } from '@/auth/google';
import { signIn } from '@/auth/session';

// 로그인 화면. 성공하면 보호 라우팅이 탭으로 옮긴다.
// 구글 client ID가 없는 로컬·Expo Go에서는 EXPO_PUBLIC_DEV_TOKEN(시드 유저)으로 들어가는 개발용 버튼
export default function Login() {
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
		<View style={styles.container}>
			<Text style={styles.logo}>munjigi</Text>
			{googleEnabled() ? (
				<Pressable accessibilityRole="button" disabled={busy} style={styles.button} onPress={() => void google()}>
					<Text style={styles.buttonText}>Google로 계속</Text>
				</Pressable>
			) : (
				<Pressable accessibilityRole="button" style={styles.button} onPress={dev}>
					<Text style={styles.buttonText}>개발용 로그인</Text>
				</Pressable>
			)}
			{error && <Text style={styles.error}>{error}</Text>}
		</View>
	);
}

const styles = StyleSheet.create({
	container: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 24, padding: 24 },
	logo: { fontSize: 32, fontWeight: '700' },
	button: { borderWidth: 1, borderColor: '#ccc', borderRadius: 8, paddingVertical: 12, paddingHorizontal: 24 },
	buttonText: { fontSize: 16, fontWeight: '600' },
	error: { color: '#d33' },
});
