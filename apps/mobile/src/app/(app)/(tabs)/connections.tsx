import { router } from 'expo-router';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { errorMessage } from '@/shared/api/client';
import { type Connection, describeRetry } from '@/features/connections/api';
import { useProject } from '@/features/projects/project';
import { useConnections } from '@/features/connections/useConnections';
import { usePullToRefresh, useRefreshOnFocus } from '@/shared/lib/useRefreshOnFocus';

// 연결 탭. 소스 → 목적지 연결 목록(최대 200개 한 번에). 카드를 누르면 상세, "새 연결"로 만든다
export default function Connections() {
	const project = useProject();
	const projectId = project.current?.id;
	const { query, sourcesQuery, destinationsQuery, sourceName, destinationName } = useConnections(projectId);
	const pull = usePullToRefresh(query.refetch);
	// 이름이 비지 않게 소스·목적지 목록도 같이 다시 부른다. 상세·새 연결 화면은 자동 새로고침하지 않는다
	useRefreshOnFocus([query, sourcesQuery, destinationsQuery]);

	const message = () => {
		if (project.loading) return '불러오는 중';
		if (projectId === undefined) return '프로젝트를 먼저 만드세요.';
		if (query.isPending) return '불러오는 중';
		if (pull.showsError(query)) return errorMessage(query.error);
		return '연결이 없습니다. 소스와 목적지를 만든 뒤 이어 주세요.';
	};

	return (
		<View style={styles.container}>
			<View style={styles.head}>
				<Text style={styles.title}>연결</Text>
				<Pressable accessibilityRole="button" accessibilityState={{ disabled: projectId === undefined }} disabled={projectId === undefined} style={[styles.button, projectId === undefined && styles.disabled]} onPress={() => router.push('/connections/new')}>
					<Text>새 연결</Text>
				</Pressable>
			</View>
			<FlatList<Connection>
				testID="connection-list"
				data={query.data ?? []}
				keyExtractor={(c) => String(c.id)}
				refreshControl={<RefreshControl refreshing={pull.pulling} onRefresh={pull.pull} />}
				ListEmptyComponent={
					<View>
						<Text style={styles.empty}>{message()}</Text>
						{query.isSuccess && (
							<View style={styles.links}>
								<Pressable accessibilityRole="link" style={styles.link} onPress={() => router.push('/sources')}>
									<Text style={styles.linkText}>소스</Text>
								</Pressable>
								<Pressable accessibilityRole="link" style={styles.link} onPress={() => router.push('/destinations')}>
									<Text style={styles.linkText}>목적지</Text>
								</Pressable>
							</View>
						)}
					</View>
				}
				renderItem={({ item: c }) => (
					<Pressable accessibilityRole="button" style={styles.card} onPress={() => router.push({ pathname: '/connections/[id]', params: { id: String(c.id) } })}>
						<Text testID={`connection-line1-${c.id}`} style={styles.strong}>
							{sourceName(c.source_id)} → {destinationName(c.destination_id)}
						</Text>
						<Text testID={`connection-line2-${c.id}`} style={styles.meta}>
							{[describeRetry(c), c.paused_at ? '일시 정지' : '보내는 중', `#${c.id}`].join(' · ')}
						</Text>
					</Pressable>
				)}
			/>
		</View>
	);
}

const styles = StyleSheet.create({
	container: { flex: 1, padding: 16, gap: 12 },
	head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
	title: { fontSize: 24, fontWeight: '700' },
	button: { borderWidth: 1, borderColor: '#ccc', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 6 },
	disabled: { opacity: 0.4 },
	empty: { textAlign: 'center', color: '#666', paddingVertical: 32 },
	links: { flexDirection: 'row', justifyContent: 'center', gap: 16 },
	link: { alignSelf: 'center' },
	linkText: { color: '#208AEF' },
	card: { backgroundColor: '#fff', borderRadius: 8, padding: 12, marginBottom: 8, gap: 4 },
	strong: { fontWeight: '600' },
	meta: { color: '#666', fontSize: 13 },
});
