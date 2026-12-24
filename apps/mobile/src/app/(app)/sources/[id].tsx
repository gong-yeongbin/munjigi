import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Alert, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { errorMessage } from '@/shared/api/client';
import { deleteSource, ingressUrl, listSources, rotateSourceSlug, type Source, type SourceBody, updateSource } from '@/features/sources/api';
import { useProject } from '@/features/projects/project';
import { Button } from '@/shared/ui/Button';
import { SourceForm } from '@/features/sources/SourceForm';

// 소스 하나(웹의 오른쪽 시트 대신 다음 화면). 받는 주소(공유·새로 발급), 이름·서명 수정, 삭제. 목록 캐시에서 찾는다
export default function SourceScreen() {
	const { id } = useLocalSearchParams<{ id: string }>();
	const project = useProject();
	const projectId = project.current?.id;
	const query = useQuery({ queryKey: ['sources', projectId], queryFn: () => listSources(projectId!), enabled: projectId !== undefined });
	const source = query.data?.find((s) => String(s.id) === id);

	return (
		<ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
			<Stack.Screen options={{ title: source?.name ?? '소스' }} />
			{!project.loading && projectId === undefined && <Text style={styles.muted}>프로젝트를 먼저 만드세요.</Text>}
			{(project.loading || (projectId !== undefined && query.isPending)) && <Text style={styles.muted}>불러오는 중</Text>}
			{query.isError && <Text style={styles.error}>{errorMessage(query.error)}</Text>}
			{query.isSuccess && !source && <Text style={styles.muted}>소스를 찾을 수 없습니다.</Text>}
			{source && projectId !== undefined && <Body key={source.id} projectId={projectId} source={source} />}
		</ScrollView>
	);
}

function Body({ projectId, source }: { projectId: number; source: Source }) {
	const client = useQueryClient();
	const refresh = () => client.invalidateQueries({ queryKey: ['sources'] });
	const save = useMutation({
		mutationFn: (body: SourceBody) => updateSource(projectId, source.id, body),
		onSuccess: async () => {
			Alert.alert('저장했습니다.');
			await refresh();
		},
		onError: (error) => Alert.alert(errorMessage(error)),
	});
	const rotate = useMutation({
		mutationFn: () => rotateSourceSlug(projectId, source.id),
		onSuccess: async () => {
			Alert.alert('새 주소를 발급했습니다. 옛 주소는 바로 404입니다. 업체 설정을 바꾸세요.');
			await refresh();
		},
		onError: (error) => Alert.alert(errorMessage(error)),
	});
	const remove = useMutation({
		mutationFn: () => deleteSource(projectId, source.id),
		onSuccess: async () => {
			Alert.alert('소스를 지웠습니다. 받은 이벤트는 "삭제된 소스"로 남습니다.');
			router.back();
			await refresh();
		},
		onError: (error) => Alert.alert(errorMessage(error)),
	});
	const confirmRotate = () =>
		Alert.alert('주소를 새로 발급할까요?', '옛 주소로 오는 요청은 바로 404가 됩니다. 업체 설정을 새 주소로 바꿔야 합니다.', [
			{ text: '그대로 두기', style: 'cancel' },
			{ text: '새로 발급', onPress: () => rotate.mutate() },
		]);
	const confirmDelete = () =>
		Alert.alert('이 소스를 지울까요?', '이 주소로 오는 웹훅은 더 받지 않고, 이어진 연결도 지워집니다. 이미 받은 이벤트는 남습니다.', [
			{ text: '그대로 두기', style: 'cancel' },
			{ text: '지우기', style: 'destructive', onPress: () => remove.mutate() },
		]);
	const url = ingressUrl(source.slug);

	return (
		<>
			<View style={styles.box}>
				<Text style={styles.strong}>받는 주소</Text>
				<Text testID="ingress-url" style={styles.url} selectable>
					{url}
				</Text>
				<Text style={styles.muted}>업체 웹훅 설정에 이 주소를 넣습니다. POST·PUT·PATCH·DELETE를 받고, 뒤에 경로·쿼리를 붙여도 됩니다.</Text>
				<View style={styles.row}>
					<Button label="공유" onPress={() => void Share.share({ message: url })} />
					<Button label="주소 새로 발급" disabled={rotate.isPending} onPress={confirmRotate} />
				</View>
			</View>
			<SourceForm source={source} submitLabel="저장" pending={save.isPending} onSubmit={(body) => save.mutate(body)} />
			<Button label="소스 삭제" danger disabled={remove.isPending} onPress={confirmDelete} />
		</>
	);
}

const styles = StyleSheet.create({
	container: { padding: 16, gap: 16 },
	box: { backgroundColor: '#f4f4f4', borderRadius: 8, padding: 12, gap: 8 },
	row: { flexDirection: 'row', gap: 8 },
	strong: { fontWeight: '600' },
	url: { fontFamily: 'monospace', fontSize: 13 },
	muted: { color: '#666' },
	error: { color: '#d33' },
});
