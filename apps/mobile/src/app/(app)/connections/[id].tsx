import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { errorMessage } from '@/shared/api/client';
import { type Connection, deleteConnection, pauseConnection, updateConnection } from '@/features/connections/api';
import { useProject } from '@/features/projects/project';
import { Button } from '@/shared/ui/Button';
import { draftOf, RetryFields, ruleOf } from '@/features/connections/RetryFields';
import { useConnections } from '@/features/connections/useConnections';

// 연결 하나(웹의 오른쪽 시트 대신 다음 화면). 목록 캐시에서 찾는다(단건 조회 API를 따로 부르지 않는다)
export default function ConnectionScreen() {
	const { id } = useLocalSearchParams<{ id: string }>();
	const project = useProject();
	const projectId = project.current?.id;
	const { query, sourceName, destinationName } = useConnections(projectId);
	const connection = query.data?.find((c) => String(c.id) === id);

	return (
		<ScrollView contentContainerStyle={styles.container}>
			<Stack.Screen options={{ title: connection ? `${sourceName(connection.source_id)} → ${destinationName(connection.destination_id)}` : '연결' }} />
			{!project.loading && projectId === undefined && <Text style={styles.muted}>프로젝트를 먼저 만드세요.</Text>}
			{(project.loading || (projectId !== undefined && query.isPending)) && <Text style={styles.muted}>불러오는 중</Text>}
			{query.isError && <Text style={styles.error}>{errorMessage(query.error)}</Text>}
			{query.isSuccess && !connection && <Text style={styles.muted}>연결을 찾을 수 없습니다.</Text>}
			{connection && projectId !== undefined && <Body key={connection.id} projectId={projectId} connection={connection} />}
		</ScrollView>
	);
}

function Body({ projectId, connection }: { projectId: number; connection: Connection }) {
	const client = useQueryClient();
	const [draft, setDraft] = useState(() => draftOf(connection));
	const rule = ruleOf(draft);
	const refresh = () => client.invalidateQueries({ queryKey: ['connections'] });
	const save = useMutation({
		mutationFn: () => updateConnection(projectId, connection.id, rule!),
		onSuccess: async () => {
			Alert.alert('재시도 설정을 저장했습니다. 다음 시도부터 적용됩니다.');
			await refresh();
		},
		onError: (error) => Alert.alert(errorMessage(error)),
	});
	const paused = connection.paused_at !== null;
	const pause = useMutation({
		mutationFn: () => pauseConnection(projectId, connection.id, !paused),
		onSuccess: async () => {
			Alert.alert(paused ? '재개했습니다. 지금부터 들어오는 웹훅을 보냅니다. 보류된 전달은 전달 화면에서 직접 다시 보내세요. 보낸 만큼 사용량에 더해집니다.' : '일시 정지했습니다. 들어오는 웹훅은 보류됩니다.');
			await refresh();
		},
		onError: (error) => Alert.alert(errorMessage(error)),
	});
	const remove = useMutation({
		mutationFn: () => deleteConnection(projectId, connection.id),
		onSuccess: async () => {
			Alert.alert('연결을 지웠습니다. 남은 전달은 취소됩니다.');
			router.back();
			await refresh();
		},
		onError: (error) => Alert.alert(errorMessage(error)),
	});
	const confirmDelete = () =>
		Alert.alert('이 연결을 지울까요?', '이 소스로 오는 웹훅은 더 이상 이 목적지로 가지 않습니다. 아직 보내지 않은 전달은 취소됩니다. 소스와 목적지는 남습니다.', [
			{ text: '그대로 두기', style: 'cancel' },
			{ text: '지우기', style: 'destructive', onPress: () => remove.mutate() },
		]);
	const saveOff = rule === null || save.isPending;

	return (
		<>
			<Text style={styles.heading}>재시도</Text>
			<RetryFields value={draft} onChange={setDraft} />
			<Button label="저장" disabled={saveOff} onPress={() => save.mutate()} />

			<View style={styles.box}>
				<Text style={styles.strong}>{paused ? '일시 정지 중' : '보내는 중'}</Text>
				<Text style={styles.muted}>{paused ? '들어오는 웹훅은 저장만 하고 보류해 둡니다. 재개하면 그 뒤에 들어오는 것만 보내고, 보류된 것은 전달 화면에서 직접 다시 보낼 수 있습니다.' : '일시 정지하면 들어오는 웹훅을 저장만 하고 보내지 않습니다. 재개해도 그동안의 것은 저절로 보내지 않습니다.'}</Text>
				<Button label={paused ? '재개' : '일시 정지'} disabled={pause.isPending} onPress={() => pause.mutate()} />
			</View>

			<Button label="연결 삭제" danger disabled={remove.isPending} onPress={confirmDelete} />
		</>
	);
}

const styles = StyleSheet.create({
	container: { padding: 16, gap: 12 },
	heading: { fontWeight: '700' },
	box: { backgroundColor: '#f4f4f4', borderRadius: 8, padding: 12, gap: 6 },
	strong: { fontWeight: '600' },
	muted: { color: '#666' },
	error: { color: '#d33' },
});
