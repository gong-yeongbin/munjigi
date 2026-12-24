import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { errorMessage } from '@/shared/api/client';
import { createConnection, DEFAULT_RETRY } from '@/features/connections/api';
import { useProject } from '@/features/projects/project';
import { Button } from '@/shared/ui/Button';
import { draftOf, RetryFields, ruleOf } from '@/features/connections/RetryFields';
import { useConnections } from '@/features/connections/useConnections';
import { Choices, section } from '@/features/events/FilterSheet';

type Named = { id: number; name: string };

// 새 연결. 소스와 목적지를 하나씩 고르고 재시도 설정을 정한다. 만들면 목록으로 돌아간다
export default function NewConnection() {
	const projectId = useProject().current?.id;
	const client = useQueryClient();
	const { sources, destinations } = useConnections(projectId);
	const [sourceId, setSourceId] = useState<number | undefined>(undefined);
	const [destinationId, setDestinationId] = useState<number | undefined>(undefined);
	const [draft, setDraft] = useState(() => draftOf(DEFAULT_RETRY));
	const rule = ruleOf(draft);
	const create = useMutation({
		mutationFn: () => createConnection(projectId!, { source_id: sourceId!, destination_id: destinationId!, ...rule! }),
		onSuccess: async () => {
			Alert.alert('연결했습니다. 이제 이 소스로 오는 웹훅이 목적지로 갑니다.');
			router.back();
			await client.invalidateQueries({ queryKey: ['connections'] });
		},
		onError: (error) => Alert.alert(errorMessage(error)),
	});
	const off = projectId === undefined || sourceId === undefined || destinationId === undefined || rule === null || create.isPending;

	return (
		<ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
			<Pick title="소스" items={sources} value={sourceId} onChange={setSourceId} emptyHint="소스가 없습니다. 소스 화면에서 먼저 만드세요." />
			<Pick title="목적지" items={destinations} value={destinationId} onChange={setDestinationId} emptyHint="목적지가 없습니다. 목적지 화면에서 먼저 만드세요." />
			<Text style={styles.heading}>재시도</Text>
			<RetryFields value={draft} onChange={setDraft} />
			<Button label="연결하기" disabled={off} onPress={() => create.mutate()} />
		</ScrollView>
	);
}

function Pick({ title, items, value, onChange, emptyHint }: { title: string; items: Named[]; value: number | undefined; onChange: (id: number) => void; emptyHint: string }) {
	if (items.length === 0)
		return (
			<View style={styles.pick}>
				<Text style={styles.heading}>{title}</Text>
				<Text style={styles.muted}>{emptyHint}</Text>
			</View>
		);
	return (
		<Choices
			{...section(
				title,
				items.map((i) => ({ value: i.id, label: i.name })),
				value,
				(id) => id !== undefined && onChange(id),
			)}
		/>
	);
}

const styles = StyleSheet.create({
	container: { padding: 16, gap: 12 },
	heading: { fontWeight: '700' },
	pick: { gap: 8 },
	muted: { color: '#666' },
});
