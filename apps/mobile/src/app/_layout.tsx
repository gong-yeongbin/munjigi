import { QueryClientProvider } from '@tanstack/react-query';
import { SplashScreen, Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { queryClient } from '@/shared/api/query-client';
import { restoreSession, useSession } from '@/features/auth/session';
import { Splash } from '@/features/auth/Splash';

const SPLASH_MS = 2000;

// 저장된 토큰을 읽는 동안 스플래시를 유지한다
void SplashScreen.preventAutoHideAsync();

// 보호 라우팅: 로그인 상태면 탭, 아니면 로그인 화면(ADR 0009)
export default function RootLayout() {
	const status = useSession();
	const [splash, setSplash] = useState(true);

	useEffect(() => {
		void restoreSession();
	}, []);
	useEffect(() => {
		if (status === 'loading') return;
		void SplashScreen.hideAsync();
		// 소개는 로그아웃 상태로 켰을 때 한 번만 보인다. 로그인 상태면 바로 끝내서 나중에 로그아웃해도 나오지 않는다(ADR 0010)
		const timer = setTimeout(() => setSplash(false), status === 'signedIn' ? 0 : SPLASH_MS);
		return () => clearTimeout(timer);
	}, [status]);

	if (status === 'loading') return null;
	const signedIn = status === 'signedIn';
	if (splash && !signedIn) return <Splash />;

	return (
		<QueryClientProvider client={queryClient}>
			<Stack screenOptions={{ headerShown: false }}>
				<Stack.Protected guard={signedIn}>
					<Stack.Screen name="(app)" />
				</Stack.Protected>
				<Stack.Protected guard={!signedIn}>
					<Stack.Screen name="login" />
				</Stack.Protected>
				{/* 요금은 로그인 전후 모두에서 연다 */}
				<Stack.Screen name="pricing" options={{ headerShown: true, title: '요금', headerBackTitle: '뒤로' }} />
			</Stack>
		</QueryClientProvider>
	);
}
