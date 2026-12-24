import { QueryClientProvider } from '@tanstack/react-query';
import { SplashScreen, Stack } from 'expo-router';
import { useEffect } from 'react';
import { queryClient } from '@/api/query-client';
import { restoreSession, useSession } from '@/auth/session';

// 저장된 토큰을 읽는 동안 스플래시를 유지한다
void SplashScreen.preventAutoHideAsync();

// 보호 라우팅: 로그인 상태면 탭, 아니면 로그인 화면(ADR 0009)
export default function RootLayout() {
	const status = useSession();

	useEffect(() => {
		void restoreSession();
	}, []);
	useEffect(() => {
		if (status !== 'loading') void SplashScreen.hideAsync();
	}, [status]);

	if (status === 'loading') return null;
	const signedIn = status === 'signedIn';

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
