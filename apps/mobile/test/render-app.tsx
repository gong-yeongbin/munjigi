import { act } from '@testing-library/react-native';
import { renderRouter } from 'expo-router/testing-library';
import type { ComponentType } from 'react';
import RootLayout from '@/app/_layout';
import Connections from '@/app/(tabs)/connections';
import Deliveries from '@/app/(tabs)/deliveries';
import Events from '@/app/(tabs)/index';
import TabsLayout from '@/app/(tabs)/_layout';
import More from '@/app/(tabs)/more';
import Login from '@/app/login';

// renderRouter는 가짜 타이머를 켠다. MSW 응답·SecureStore 대기가 멈추지 않게 진짜 타이머로 되돌린다
export async function renderRoutes(routes: Record<string, ComponentType>, initialUrl = '/') {
	const result = await renderRouter(routes, { initialUrl });
	// 렌더 중 가짜 타이머에 걸린 작업(Query 알림 등)을 먼저 흘려보낸다
	await act(() => jest.runOnlyPendingTimers());
	jest.useRealTimers();
	return result;
}

// 실제 라우트 파일로 앱 전체를 띄운다
export const renderApp = (initialUrl = '/') =>
	renderRoutes(
		{
			_layout: RootLayout,
			login: Login,
			'(tabs)/_layout': TabsLayout,
			'(tabs)/index': Events,
			'(tabs)/deliveries': Deliveries,
			'(tabs)/connections': Connections,
			'(tabs)/more': More,
		},
		initialUrl,
	);
