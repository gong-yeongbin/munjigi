import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useProject } from '@/features/projects/project';
import { BulkRetrySheet } from '@/features/deliveries/BulkRetrySheet';
import { DeliveryList } from '@/features/deliveries/DeliveryList';
import { useDestinations } from '@/features/destinations/useDestinations';

// 전달 탭. 목적지로 보낸 전달 목록과 일괄 재시도.
// 이벤트 상세에서 오면 ?event_id=로 그 이벤트의 전달만 본다. 이벤트 ID는 프로젝트에 딸려 있어 프로젝트를 바꾸면 푼다
export default function Deliveries() {
	const { event_id } = useLocalSearchParams<{ event_id?: string }>();
	const projectId = useProject().current?.id;
	const { destinations } = useDestinations(projectId);
	// event_id를 받은 때의 프로젝트(프로젝트를 아직 못 불러왔으면 처음 정해지는 프로젝트)
	const [scope, setScope] = useState({ eventId: event_id, projectId });
	if (scope.eventId !== event_id || (scope.projectId === undefined && projectId !== undefined)) setScope({ eventId: event_id, projectId });
	const stale = Boolean(event_id) && scope.projectId !== undefined && scope.projectId !== projectId;
	useEffect(() => {
		if (stale) router.setParams({ event_id: '' });
	}, [stale]);
	const [bulk, setBulk] = useState(false);

	return (
		<View style={styles.container}>
			<View style={styles.head}>
				<Text style={styles.title}>전달</Text>
				<Pressable accessibilityRole="button" accessibilityState={{ disabled: projectId === undefined }} disabled={projectId === undefined} style={[styles.bulk, projectId === undefined && styles.disabled]} onPress={() => setBulk(true)}>
					<Text>일괄 재시도</Text>
				</Pressable>
			</View>
			<View style={styles.body}>
				<DeliveryList eventId={stale ? undefined : event_id || undefined} onClearEvent={() => router.setParams({ event_id: '' })} />
			</View>
			{/* 프로젝트를 바꾸면 시트를 새로 띄워 앞 프로젝트에서 고른 목적지가 남지 않게 한다 */}
			{projectId !== undefined && <BulkRetrySheet key={projectId} visible={bulk} onClose={() => setBulk(false)} projectId={projectId} destinations={destinations} />}
		</View>
	);
}

const styles = StyleSheet.create({
	container: { flex: 1, padding: 16, gap: 12 },
	head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
	title: { fontSize: 24, fontWeight: '700' },
	bulk: { borderWidth: 1, borderColor: '#ccc', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 6 },
	disabled: { opacity: 0.4 },
	body: { flex: 1 },
});
