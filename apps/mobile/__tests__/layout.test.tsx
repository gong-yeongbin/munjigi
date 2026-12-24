import { useQueryClient } from '@tanstack/react-query';
import { screen } from '@testing-library/react-native';
import { renderRoutes } from '../test/render-app';
import { Text } from 'react-native';
import { queryClient } from '@/shared/api/query-client';
import RootLayout from '@/app/_layout';

// 레이아웃 안의 화면이 공용 QueryClient(로그아웃·401이 비우는 그 인스턴스)를 받는지 본다
function Probe() {
	return <Text>{useQueryClient() === queryClient ? 'shared-client' : 'other'}</Text>;
}

describe('루트 레이아웃', () => {
	it('화면에 공용 QueryClient를 제공한다', async () => {
		await renderRoutes({ _layout: RootLayout, login: Probe, '(tabs)/index': Probe }, '/login');
		expect(await screen.findByText('shared-client')).toBeOnTheScreen();
	});
});
