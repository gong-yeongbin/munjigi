import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router';
import type { ComponentProps } from 'react';
import type { ColorValue } from 'react-native';
import { ProjectProvider } from '@/auth/project';
import { ProjectHeader } from '@/components/ProjectHeader';

type IconProps = ComponentProps<typeof Ionicons>;
type IconName = IconProps['name'];
function icon(name: IconName) {
	return function TabIcon({ color, size }: { color: ColorValue; size: number }) {
		return <Ionicons testID={`tab-icon-${name}`} name={name} color={color as IconProps['color']} size={size} />;
	};
}

// 아래 탭 4개(ADR 0009). 헤더 가운데는 모든 탭에서 프로젝트 선택
export default function TabsLayout() {
	return (
		<ProjectProvider>
			<Tabs screenOptions={{ headerTitle: () => <ProjectHeader />, headerTitleAlign: 'center' }}>
				<Tabs.Screen name="index" options={{ title: '이벤트', tabBarIcon: icon('pulse-outline') }} />
				<Tabs.Screen name="deliveries" options={{ title: '전달', tabBarIcon: icon('paper-plane-outline') }} />
				<Tabs.Screen name="connections" options={{ title: '연결', tabBarIcon: icon('git-network-outline') }} />
				<Tabs.Screen name="more" options={{ title: '더보기', tabBarIcon: icon('ellipsis-horizontal') }} />
			</Tabs>
		</ProjectProvider>
	);
}
