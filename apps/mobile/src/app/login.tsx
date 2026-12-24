import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { loginWithGoogle } from '@/api/auth';
import { errorMessage } from '@/api/client';
import { GoogleSignInError, googleEnabled, googleIdToken } from '@/auth/google';
import { signIn } from '@/auth/session';

// 웹 랜딩 pages/landing/LandingPage.tsx의 주요 기능(글만, 화면 조각은 웹 전용이라 뺐다)
const FEATURES = [
	{ title: '받는 즉시 저장하고 중복은 걸러냅니다', body: '같은 웹훅이 두 번 들어와도 이벤트는 하나만 만듭니다. 외부 서비스가 준 이벤트 ID가 있으면 그 값으로, 없으면 요청 내용의 해시로 중복을 판단합니다.' },
	{ title: '재시도 방식은 연결마다 설정합니다', body: '고정 간격과 2배씩 늘리는 방식 중에서 고르고, 간격과 횟수를 정합니다. 기본값은 5분부터 2배씩 늘려 9회, 약 1.8일 동안 시도합니다. 목적지가 Retry-After 헤더를 보내면 그 값을 우선합니다.' },
	{ title: '들어오는 서명은 검증하고, 나가는 요청에는 서명을 붙입니다', body: '소스마다 서명 헤더와 인코딩, 서명 대상을 설정해 두면 HMAC-SHA256으로 검증합니다. 목적지로 전달할 때는 프로젝트 서명 키로 다시 서명하므로 받는 쪽에서도 출처를 확인할 수 있습니다.' },
	{ title: '목적지가 불안정하면 잠시 멈춥니다', body: '목적지별로 동시 요청 수를 제한하고, 5회 연속 실패하면 60초 동안 전송을 멈춥니다. 연결을 일시 정지하면 그동안 들어온 웹훅은 보류해 두고, 필요한 것만 골라 직접 다시 보낼 수 있습니다.' },
	{ title: '실패한 전달은 다시 보낼 수 있습니다', body: '전달 한 건만 다시 시도할 수도 있고, 조건으로 골라 한 번에 최대 1,000건까지 재시도할 수도 있습니다. 이벤트를 리플레이하면 새 이벤트로 현재 연결된 모든 목적지에 전달합니다.' },
	{ title: '거부된 요청도 기록합니다', body: '서명이 맞지 않거나 연결이 없어 받지 않은 요청도 사유와 헤더를 함께 남깁니다. 웹훅이 들어오지 않을 때 원인을 바로 확인할 수 있습니다.' },
] as const;

// 로그인 전 첫 화면(랜딩, ADR 0009). 서비스 소개·주요 기능·로그인 버튼·요금 링크. 성공하면 보호 라우팅이 탭으로 옮긴다.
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
		<ScrollView contentContainerStyle={styles.container}>
			<Text style={styles.logo}>munjigi</Text>
			<Text style={styles.title}>웹훅을 안전하게 받아 끝까지 전달합니다</Text>
			<Text style={styles.muted}>외부 서비스가 보내는 웹훅을 munjigi가 먼저 받아 저장하고, 내 서버가 응답하지 않으면 자동으로 재시도합니다. 모든 요청이 기록되고 언제든 다시 보낼 수 있습니다.</Text>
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

			<Text style={styles.heading}>주요 기능</Text>
			{FEATURES.map((f) => (
				<View key={f.title} style={styles.card}>
					<Text style={styles.strong}>{f.title}</Text>
					<Text style={styles.muted}>{f.body}</Text>
				</View>
			))}

			<Text style={styles.heading}>프로젝트 하나로 시작합니다</Text>
			<Text style={styles.muted}>구글 계정으로 로그인하면 바로 시작할 수 있습니다. 카드 등록은 필요 없습니다.</Text>
			<Pressable accessibilityRole="link" onPress={() => router.push('/pricing')}>
				<Text style={styles.link}>요금 보기</Text>
			</Pressable>
		</ScrollView>
	);
}

const styles = StyleSheet.create({
	container: { padding: 24, paddingTop: 64, gap: 16 },
	logo: { fontSize: 32, fontWeight: '700' },
	title: { fontSize: 28, fontWeight: '700', lineHeight: 36 },
	heading: { fontSize: 22, fontWeight: '700', marginTop: 24 },
	card: { backgroundColor: '#f4f4f4', borderRadius: 8, padding: 16, gap: 6 },
	strong: { fontWeight: '600' },
	muted: { color: '#666', lineHeight: 20 },
	button: { alignSelf: 'flex-start', borderWidth: 1, borderColor: '#ccc', borderRadius: 8, paddingVertical: 12, paddingHorizontal: 24 },
	buttonText: { fontSize: 16, fontWeight: '600' },
	link: { color: '#208AEF', fontSize: 16 },
	error: { color: '#d33' },
});
