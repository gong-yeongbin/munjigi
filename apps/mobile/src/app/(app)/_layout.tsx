import { Stack } from 'expo-router';
import { ProjectProvider } from '@/features/projects/project';

// 로그인한 동안의 화면. 탭과 그 위로 겹쳐 여는 상세가 같은 프로젝트 상태를 본다.
// 로그아웃하면 이 레이아웃이 내려가 선택 상태도 사라진다
export default function AppLayout() {
	return (
		<ProjectProvider>
			<Stack>
				<Stack.Screen name="(tabs)" options={{ headerShown: false }} />
				<Stack.Screen name="events/[id]" options={{ title: '이벤트', headerBackTitle: '뒤로' }} />
				<Stack.Screen name="deliveries/[id]" options={{ title: '전달', headerBackTitle: '뒤로' }} />
				<Stack.Screen name="connections/new" options={{ title: '새 연결', headerBackTitle: '뒤로' }} />
				<Stack.Screen name="connections/[id]" options={{ title: '연결', headerBackTitle: '뒤로' }} />
				<Stack.Screen name="sources/index" options={{ title: '소스', headerBackTitle: '뒤로' }} />
				<Stack.Screen name="sources/new" options={{ title: '새 소스', headerBackTitle: '뒤로' }} />
				<Stack.Screen name="sources/[id]" options={{ title: '소스', headerBackTitle: '뒤로' }} />
				<Stack.Screen name="destinations/index" options={{ title: '목적지', headerBackTitle: '뒤로' }} />
				<Stack.Screen name="destinations/new" options={{ title: '새 목적지', headerBackTitle: '뒤로' }} />
				<Stack.Screen name="destinations/[id]" options={{ title: '목적지', headerBackTitle: '뒤로' }} />
				<Stack.Screen name="settings" options={{ title: '프로젝트 설정', headerBackTitle: '뒤로' }} />
				<Stack.Screen name="usage" options={{ title: '사용량', headerBackTitle: '뒤로' }} />
				<Stack.Screen name="me" options={{ title: '내 정보', headerBackTitle: '뒤로' }} />
			</Stack>
		</ProjectProvider>
	);
}
