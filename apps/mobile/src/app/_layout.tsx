import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';

// 서버 상태는 TanStack Query(ADR 0009). 앱 전체가 QueryClient 하나를 쓴다
const queryClient = new QueryClient();

export default function RootLayout() {
	return (
		<QueryClientProvider client={queryClient}>
			<Stack />
		</QueryClientProvider>
	);
}
