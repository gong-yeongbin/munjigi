import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Alert, ScrollView, StyleSheet, Text } from 'react-native';
import { errorMessage } from '@/shared/api/client';
import { type Destination, type DestinationBody, deleteDestination, listDestinations, updateDestination } from '@/features/destinations/api';
import { useProject } from '@/features/projects/project';
import { Button } from '@/shared/ui/Button';
import { DestinationForm } from '@/features/destinations/DestinationForm';

// 목적지 하나(웹의 오른쪽 시트 대신 다음 화면). 수정과 삭제. 목록 캐시에서 찾는다
export default function DestinationScreen() {
	const { id } = useLocalSearchParams<{ id: string }>();
	const project = useProject();
	const projectId = project.current?.id;
	const query = useQuery({ queryKey: ['destinations', projectId], queryFn: () => listDestinations(projectId!), enabled: projectId !== undefined });
	const destination = query.data?.find((d) => String(d.id) === id);

	return (
		<ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
			<Stack.Screen options={{ title: destination?.name ?? '목적지' }} />
			{!project.loading && projectId === undefined && <Text style={styles.muted}>프로젝트를 먼저 만드세요.</Text>}
			{(project.loading || (projectId !== undefined && query.isPending)) && <Text style={styles.muted}>불러오는 중</Text>}
			{query.isError && <Text style={styles.error}>{errorMessage(query.error)}</Text>}
			{query.isSuccess && !destination && <Text style={styles.muted}>목적지를 찾을 수 없습니다.</Text>}
			{destination && projectId !== undefined && <Body key={destination.id} projectId={projectId} destination={destination} />}
		</ScrollView>
	);
}

function Body({ projectId, destination }: { projectId: number; destination: Destination }) {
	const client = useQueryClient();
	const refresh = () => client.invalidateQueries({ queryKey: ['destinations'] });
	const save = useMutation({
		mutationFn: (body: DestinationBody) => updateDestination(projectId, destination.id, body),
		onSuccess: async () => {
			Alert.alert('저장했습니다. 다음 전달부터 적용됩니다.');
			await refresh();
		},
		onError: (error) => Alert.alert(errorMessage(error)),
	});
	const remove = useMutation({
		mutationFn: () => deleteDestination(projectId, destination.id),
		onSuccess: async () => {
			Alert.alert('목적지를 지웠습니다. 남은 전달은 취소됩니다.');
			router.back();
			await refresh();
		},
		onError: (error) => Alert.alert(errorMessage(error)),
	});
	const confirmDelete = () =>
		Alert.alert('이 목적지를 지울까요?', '이어진 연결이 같이 지워지고, 아직 보내지 않은 전달은 취소됩니다. 받은 이벤트는 남습니다.', [
			{ text: '그대로 두기', style: 'cancel' },
			{ text: '지우기', style: 'destructive', onPress: () => remove.mutate() },
		]);

	return (
		<>
			<DestinationForm destination={destination} submitLabel="저장" pending={save.isPending} onSubmit={(body) => save.mutate(body)} />
			<Button label="목적지 삭제" danger disabled={remove.isPending} onPress={confirmDelete} />
		</>
	);
}

const styles = StyleSheet.create({
	container: { padding: 16, gap: 16 },
	muted: { color: '#666' },
	error: { color: '#d33' },
});
