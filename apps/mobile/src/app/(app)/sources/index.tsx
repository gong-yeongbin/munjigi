import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { errorMessage } from '@/shared/api/client';
import { listSources, type Source } from '@/features/sources/api';
import { useProject } from '@/features/projects/project';
import { Button } from '@/shared/ui/Button';

// 소스 목록(더보기 → 소스). 웹훅을 받는 주소, 소스마다 하나. 카드를 누르면 상세, "새 소스"로 만든다
export default function Sources() {
	const project = useProject();
	const projectId = project.current?.id;
	const query = useQuery({ queryKey: ['sources', projectId], queryFn: () => listSources(projectId!), enabled: projectId !== undefined });

	const message = () => {
		if (project.loading) return '불러오는 중';
		if (projectId === undefined) return '프로젝트를 먼저 만드세요.';
		if (query.isPending) return '불러오는 중';
		if (query.isError) return errorMessage(query.error);
		return '소스가 없습니다. 소스를 만들면 웹훅을 받을 주소가 발급됩니다.';
	};

	return (
		<View style={styles.container}>
			<View style={styles.head}>
				<Button label="새 소스" disabled={projectId === undefined} onPress={() => router.push('/sources/new')} />
			</View>
			<FlatList<Source>
				testID="source-list"
				data={query.data ?? []}
				keyExtractor={(s) => String(s.id)}
				refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()} />}
				ListEmptyComponent={<Text style={styles.empty}>{message()}</Text>}
				renderItem={({ item: s }) => (
					<Pressable accessibilityRole="button" style={styles.card} onPress={() => router.push({ pathname: '/sources/[id]', params: { id: String(s.id) } })}>
						<Text testID={`source-line1-${s.id}`} style={styles.strong}>
							{s.name}
						</Text>
						<Text testID={`source-line2-${s.id}`} style={styles.meta}>
							{[`/in/${s.slug}`, s.signature_config ? `서명 켜짐 · ${s.signature_config.header}` : '서명 꺼짐', `#${s.id}`].join(' · ')}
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
