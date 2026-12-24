import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { errorMessage } from '@/shared/api/client';
import { type Destination, listDestinations } from '@/features/destinations/api';
import { useProject } from '@/features/projects/project';
import { Button } from '@/shared/ui/Button';

// 목적지 목록(더보기 → 목적지). 웹훅을 보낼 고객 서버. 카드를 누르면 상세, "새 목적지"로 만든다
export default function Destinations() {
	const project = useProject();
	const projectId = project.current?.id;
	const query = useQuery({ queryKey: ['destinations', projectId], queryFn: () => listDestinations(projectId!), enabled: projectId !== undefined });

	const message = () => {
		if (project.loading) return '불러오는 중';
		if (projectId === undefined) return '프로젝트를 먼저 만드세요.';
		if (query.isPending) return '불러오는 중';
		if (query.isError) return errorMessage(query.error);
		return '목적지가 없습니다. 웹훅을 받을 고객 서버 주소를 등록하세요.';
	};

	return (
		<View style={styles.container}>
			<View style={styles.head}>
				<Button label="새 목적지" disabled={projectId === undefined} onPress={() => router.push('/destinations/new')} />
			</View>
			<FlatList<Destination>
				testID="destination-list"
				data={query.data ?? []}
				keyExtractor={(d) => String(d.id)}
				refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()} />}
				ListEmptyComponent={<Text style={styles.empty}>{message()}</Text>}
				renderItem={({ item: d }) => (
					<Pressable accessibilityRole="button" style={styles.card} onPress={() => router.push({ pathname: '/destinations/[id]', params: { id: String(d.id) } })}>
						<Text testID={`destination-line1-${d.id}`} style={styles.strong}>
							{d.name}
						</Text>
						<Text testID={`destination-line2-${d.id}`} style={styles.meta}>
							{[d.url, `동시 ${d.concurrency}`, `타임아웃 ${d.timeout_ms / 1000}초`, `#${d.id}`].join(' · ')}
						</Text>
					</Pressable>
				)}
			/>
		</View>
	);
}

const styles = StyleSheet.create({
	container: { flex: 1, padding: 16, gap: 12 },
	head: { flexDirection: 'row', justifyContent: 'flex-end' },
	empty: { textAlign: 'center', color: '#666', paddingVertical: 32 },
	card: { backgroundColor: '#fff', borderRadius: 8, padding: 12, marginBottom: 8, gap: 4 },
	strong: { fontWeight: '600' },
	meta: { color: '#666', fontSize: 13 },
});
