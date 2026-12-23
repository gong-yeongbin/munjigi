import { QueryClient, useQueryClient } from '@tanstack/react-query';
import { screen } from '@testing-library/react-native';
import { renderRouter } from 'expo-router/testing-library';
import { Text } from 'react-native';
import RootLayout from '@/app/_layout';

// 레이아웃 안의 화면이 QueryClient를 받는지 본다
function Probe() {
	const client = useQueryClient();
	return <Text>{client instanceof QueryClient ? 'query-client' : 'none'}</Text>;
}

describe('루트 레이아웃', () => {
	it('화면에 QueryClientProvider를 제공한다', async () => {
		await renderRouter({ _layout: RootLayout, index: Probe });
		expect(await screen.findByText('query-client')).toBeOnTheScreen();
	});
});
