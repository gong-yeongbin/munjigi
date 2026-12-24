import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Alert, ScrollView, StyleSheet } from 'react-native';
import { errorMessage } from '@/shared/api/client';
import { createDestination, type DestinationBody } from '@/features/destinations/api';
import { useProject } from '@/features/projects/project';
import { DestinationForm } from '@/features/destinations/DestinationForm';

// 새 목적지. 만들면 목록으로 돌아간다(연결 화면에서 소스와 잇는다)
export default function NewDestination() {
	const projectId = useProject().current?.id;
	const client = useQueryClient();
	const create = useMutation({
		mutationFn: (body: DestinationBody) => createDestination(projectId!, body),
		onSuccess: async () => {
			Alert.alert('목적지를 만들었습니다. 연결 화면에서 소스와 이어 주세요.');
			router.back();
			await client.invalidateQueries({ queryKey: ['destinations'] });
		},
		onError: (error) => Alert.alert(errorMessage(error)),
	});

	return (
		<ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
			<DestinationForm submitLabel="만들기" pending={create.isPending || projectId === undefined} onSubmit={(body) => create.mutate(body)} />
		</ScrollView>
	);
}

const styles = StyleSheet.create({ container: { padding: 16 } });
