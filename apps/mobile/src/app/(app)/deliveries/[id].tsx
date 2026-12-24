import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { errorMessage } from '@/shared/api/client';
import { cancelDelivery, type DeliveryAttempt, type DeliveryDetail, getDelivery, retryDelivery, TRIGGER_LABEL } from '@/features/deliveries/api';
import { useProject } from '@/features/projects/project';
import { useDestinations } from '@/features/destinations/useDestinations';
import { STATUS_LABEL } from '@/features/events/status';
import { formatTime } from '@/shared/lib/time';

const CANCELABLE = ['pending', 'failed', 'held'];

// 전달 하나와 그 시도 기록(웹의 오른쪽 시트 대신 다음 화면).
// 다시 보내기는 시도 횟수를 이어 가고, 취소는 예정된 재시도를 멈춘다
export default function DeliveryScreen() {
	const { id } = useLocalSearchParams<{ id: string }>();
	const projectId = useProject().current?.id;
	const client = useQueryClient();
	const { name } = useDestinations(projectId);

	const query = useQuery({ queryKey: ['delivery', projectId, id], queryFn: () => getDelivery(projectId!, id), enabled: projectId !== undefined });
	const refresh = async () => {
		await client.invalidateQueries({ queryKey: ['delivery', projectId, id] });
		await client.invalidateQueries({ queryKey: ['deliveries'] });
	};
	const retry = useMutation({
		mutationFn: () => retryDelivery(projectId!, id),
		onSuccess: async () => {
			Alert.alert('다시 보냅니다. 시도 기록에 이어집니다.');
			await refresh();
		},
		onError: (error) => Alert.alert(errorMessage(error)),
	});
	const cancel = useMutation({
		mutationFn: () => cancelDelivery(projectId!, id),
		onSuccess: async () => {
			Alert.alert('취소했습니다. 더 보내지 않습니다.');
			await refresh();
		},
		onError: (error) => Alert.alert(errorMessage(error)),
	});
	const confirmCancel = () =>
		Alert.alert('예정된 재시도를 취소할까요?', '이 전달은 더 보내지 않습니다. 나중에 다시 보내기로 되살릴 수 있습니다.', [
			{ text: '그대로 두기', style: 'cancel' },
			{ text: '취소하기', style: 'destructive', onPress: () => cancel.mutate() },
		]);

	const d = query.data;
	const cancelOff = !d || !CANCELABLE.includes(d.status) || cancel.isPending;
	const retryOff = !d || d.status === 'pending' || retry.isPending;
	return (
		<ScrollView contentContainerStyle={styles.container}>
			<Stack.Screen
				options={{
					title: `전달 #${id}`,
					headerRight: () => (
						<View style={styles.actions}>
							<Pressable accessibilityRole="button" accessibilityState={{ disabled: cancelOff }} disabled={cancelOff} onPress={confirmCancel}>
								<Text style={[styles.action, cancelOff && styles.disabled]}>취소</Text>
							</Pressable>
							<Pressable accessibilityRole="button" accessibilityState={{ disabled: retryOff }} disabled={retryOff} onPress={() => retry.mutate()}>
								<Text style={[styles.action, retryOff && styles.disabled]}>다시 보내기</Text>
							</Pressable>
						</View>
					),
				}}
			/>
			{query.isPending && <Text style={styles.muted}>불러오는 중</Text>}
			{query.isError && <Text style={styles.error}>{errorMessage(query.error)}</Text>}
			{d && (
				<>
					<Info delivery={d} destinationName={name(d.destination_id)} />
					<Text style={styles.heading}>시도 기록 {d.attempts.length}</Text>
					<Attempts attempts={d.attempts} />
				</>
			)}
		</ScrollView>
	);
}

function Info({ delivery: d, destinationName }: { delivery: DeliveryDetail; destinationName: string }) {
	const rows: [string, string][] = [
		['목적지', destinationName],
		['상태', STATUS_LABEL[d.status]],
		['시도', `${d.attempt}회`],
		['만든 시각', formatTime(d.created_at)],
		['다음 시도', d.next_attempt_at ? formatTime(d.next_attempt_at) : '-'],
		['마지막 응답', String(d.last_status_code ?? d.last_error ?? '-')],
	];
	return (
		<View style={styles.info}>
			<View style={styles.row}>
				<Text style={styles.label}>이벤트</Text>
				<Pressable accessibilityRole="link" onPress={() => router.push({ pathname: '/events/[id]', params: { id: d.event_id } })}>
					<Text style={styles.link}>#{d.event_id}</Text>
				</Pressable>
			</View>
			{rows.map(([label, value]) => (
				<View key={label} style={styles.row}>
					<Text style={styles.label}>{label}</Text>
					<Text style={styles.value} selectable>
						{value}
					</Text>
				</View>
			))}
		</View>
	);
}

function Attempts({ attempts }: { attempts: DeliveryAttempt[] }) {
	const [expanded, setExpanded] = useState<string | null>(null);
	if (attempts.length === 0) return <Text style={styles.muted}>아직 보내지 않았습니다</Text>;
	return attempts.map((a) => {
		const open = expanded === a.id;
		const ok = a.status_code !== null && a.status_code < 300;
		return (
			<View key={a.id} testID={`attempt-${a.id}`} style={styles.card}>
				<Text style={styles.strong}>{[`#${a.attempt_no}`, formatTime(a.attempted_at), TRIGGER_LABEL[a.trigger]].join(' · ')}</Text>
				<Text style={ok ? styles.ok : styles.bad}>
					응답 {a.status_code ?? a.error ?? '-'} · 소요 {a.duration_ms.toLocaleString()} ms
				</Text>
				{a.response_body && (
					<Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setExpanded(open ? null : a.id)}>
						<Text style={styles.link}>본문</Text>
					</Pressable>
				)}
				{open && (
					<Text style={styles.box} selectable>
						{a.response_body}
					</Text>
				)}
			</View>
		);
	});
}

const styles = StyleSheet.create({
	container: { padding: 16, gap: 12 },
	actions: { flexDirection: 'row', gap: 16 },
	action: { color: '#208AEF', fontWeight: '600' },
	disabled: { opacity: 0.4 },
	info: { backgroundColor: '#f4f4f4', borderRadius: 8, padding: 12, gap: 6 },
	row: { flexDirection: 'row', gap: 8 },
	label: { width: 72, color: '#666' },
	value: { flex: 1 },
	link: { color: '#208AEF' },
	heading: { fontWeight: '700' },
	card: { backgroundColor: '#fff', borderRadius: 8, padding: 12, gap: 4 },
	strong: { fontWeight: '600' },
	ok: { color: '#2a7' },
	bad: { color: '#d33' },
	box: { backgroundColor: '#f4f4f4', borderRadius: 6, padding: 8 },
	muted: { color: '#666' },
	error: { color: '#d33' },
});
