import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Alert, ScrollView, StyleSheet } from 'react-native';
import { errorMessage } from '@/shared/api/client';
import { createSource, type SourceBody } from '@/features/sources/api';
import { useProject } from '@/features/projects/project';
import { SourceForm } from '@/features/sources/SourceForm';

// 새 소스. 만들면 받는 주소를 바로 보도록 그 소스 상세로 바꿔 연다
export default function NewSource() {
	const projectId = useProject().current?.id;
	const client = useQueryClient();
	const create = useMutation({
		mutationFn: (body: SourceBody) => createSource(projectId!, body),
		onSuccess: async (created) => {
			Alert.alert('소스를 만들었습니다. 받는 주소를 업체 설정에 넣으세요.');
			await client.invalidateQueries({ queryKey: ['sources'] });
			router.replace({ pathname: '/sources/[id]', params: { id: String(created.id) } });
		},
		onError: (error) => Alert.alert(errorMessage(error)),
	});

	return (
		<ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
			<SourceForm submitLabel="만들기" pending={create.isPending || projectId === undefined} onSubmit={(body) => create.mutate(body)} />
		</ScrollView>
	);
}

const styles = StyleSheet.create({ container: { padding: 16 } });
