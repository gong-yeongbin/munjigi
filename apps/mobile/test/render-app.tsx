import { act } from '@testing-library/react-native';
import { renderRouter } from 'expo-router/testing-library';
import type { ComponentType } from 'react';
import RootLayout from '@/app/_layout';
import AppLayout from '@/app/(app)/_layout';
import Connections from '@/app/(app)/(tabs)/connections';
import Deliveries from '@/app/(app)/(tabs)/deliveries';
import Events from '@/app/(app)/(tabs)/index';
import TabsLayout from '@/app/(app)/(tabs)/_layout';
import More from '@/app/(app)/(tabs)/more';
import ConnectionScreen from '@/app/(app)/connections/[id]';
import NewConnection from '@/app/(app)/connections/new';
import SourceScreen from '@/app/(app)/sources/[id]';
import Sources from '@/app/(app)/sources/index';
import NewSource from '@/app/(app)/sources/new';
import DestinationScreen from '@/app/(app)/destinations/[id]';
import Destinations from '@/app/(app)/destinations/index';
import NewDestination from '@/app/(app)/destinations/new';
import MeScreen from '@/app/(app)/me';
import Settings from '@/app/(app)/settings';
import UsageScreen from '@/app/(app)/usage';
import DeliveryScreen from '@/app/(app)/deliveries/[id]';
import EventScreen from '@/app/(app)/events/[id]';
import Login from '@/app/login';
import Pricing from '@/app/pricing';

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
			pricing: Pricing,
			'(app)/_layout': AppLayout,
			'(app)/(tabs)/_layout': TabsLayout,
			'(app)/(tabs)/index': Events,
			'(app)/(tabs)/deliveries': Deliveries,
			'(app)/(tabs)/connections': Connections,
			'(app)/(tabs)/more': More,
			'(app)/events/[id]': EventScreen,
			'(app)/deliveries/[id]': DeliveryScreen,
			'(app)/connections/new': NewConnection,
			'(app)/connections/[id]': ConnectionScreen,
			'(app)/sources/index': Sources,
			'(app)/sources/new': NewSource,
			'(app)/sources/[id]': SourceScreen,
			'(app)/destinations/index': Destinations,
			'(app)/destinations/new': NewDestination,
			'(app)/destinations/[id]': DestinationScreen,
			'(app)/settings': Settings,
			'(app)/usage': UsageScreen,
			'(app)/me': MeScreen,
		},
		initialUrl,
	);
