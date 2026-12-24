import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { errorMessage } from '@/shared/api/client';
import { type Delivery, type EventDetail, getEvent, getEventBody, replayEvent } from '@/features/events/api';
import { useProject } from '@/features/projects/project';
import { bytes, headerLines, requestLine } from '@/features/events/format';
import { useSources } from '@/features/sources/useSources';
import { Segmented } from '@/shared/ui/Segmented';
import { STATUS_LABEL } from '@/features/events/status';
import { formatTime, fromNow } from '@/shared/lib/time';

type Part = 'deliveries' | 'headers' | 'body';

// 이벤트 상세(웹의 오른쪽 시트 대신 다음 화면). 요청 정보와 전달·헤더·본문, 헤더 오른쪽 리플레이
export default function EventScreen() {
	const { id } = useLocalSearchParams<{ id: string }>();
	const projectId = useProject().current?.id;
	const client = useQueryClient();
	const { name } = useSources(projectId);
	const [part, setPart] = useState<Part>('deliveries');

	const event = useQuery({ queryKey: ['event', projectId, id], queryFn: () => getEvent(projectId!, id), enabled: projectId !== undefined });
	const body = useQuery({ queryKey: ['event-body', projectId, id], queryFn: () => getEventBody(projectId!, id), enabled: projectId !== undefined });
	// 리플레이는 새 이벤트를 만든다. 받은 요청 목록만 새로 읽는다
	const replay = useMutation({
		mutationFn: () => replayEvent(projectId!, id),
		onSuccess: async (created) => {
			Alert.alert(`새 이벤트 #${created.id}로 다시 보냈습니다.`);
			await client.invalidateQueries({ queryKey: ['events'] });
		},
		onError: (error) => Alert.alert(errorMessage(error)),
	});
	const confirm = () =>
		Alert.alert('이 웹훅을 새 이벤트로 다시 보낼까요?', '지금 연결된 목적지 전부로 갑니다. 사용량에 들어갑니다.', [
			{ text: '취소', style: 'cancel' },
			{ text: '다시 보내기', onPress: () => replay.mutate() },
		]);
	const disabled = !event.data || replay.isPending;

	const e = event.data;
	return (
		<ScrollView contentContainerStyle={styles.container}>
			<Stack.Screen
				options={{
					title: `이벤트 #${id}`,
					headerRight: () => (
						<Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={confirm}>
							<Text style={[styles.replay, disabled && styles.disabled]}>리플레이</Text>
						</Pressable>
					),
				}}
			/>
			{event.isPending && <Text style={styles.muted}>불러오는 중</Text>}
			{event.isError && <Text style={styles.error}>{errorMessage(event.error)}</Text>}
			{e && (
				<>
					<Info event={e} sourceName={name(e.source_id)} />
					<Segmented
						options={[
							{ value: 'deliveries', label: `전달 ${e.deliveries.length}` },
							{ value: 'headers', label: '헤더' },
							{ value: 'body', label: '본문' },
						]}
						value={part}
						onChange={setPart}
					/>
					{part === 'deliveries' && (
						<>
							<Pressable accessibilityRole="link" onPress={() => router.navigate({ pathname: '/deliveries', params: { event_id: e.id } })}>
								<Text style={styles.link}>전달 화면에서 보기</Text>
							</Pressable>
							<Deliveries deliveries={e.deliveries} />
						</>
					)}
					{part === 'headers' && (
						<View style={styles.box}>
							{headerLines(e.headers).map((line) => (
								<Text key={line}>{line}</Text>
							))}
						</View>
					)}
					{part === 'body' && (
						<View style={styles.box}>
							{body.isPending ? <Text style={styles.muted}>불러오는 중</Text> : body.isError ? <Text style={styles.error}>{errorMessage(body.error)}</Text> : <Text selectable>{body.data || '(비어 있음)'}</Text>}
						</View>
					)}
				</>
			)}
		</ScrollView>
	);
}

function Info({ event: e, sourceName }: { event: EventDetail; sourceName: string }) {
	const rows: [string, string][] = [
		['받은 시각', `${formatTime(e.received_at)} (${fromNow(e.received_at)})`],
		['소스', sourceName],
		['보낸 IP', e.source_ip ?? '-'],
		['요청', `${e.method} ${requestLine(e)}`],
		['크기', bytes(e.size)],
		['서명', e.verified ? '확인됨' : '검증 안 함'],
		['멱등 키', e.idempotency_key],
	];
	return (
		<View style={styles.info}>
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

function Deliveries({ deliveries }: { deliveries: Delivery[] }) {
	if (deliveries.length === 0) return <Text style={styles.muted}>전달이 없습니다</Text>;
	return deliveries.map((d) => (
		<View key={d.id} testID={`delivery-${d.id}`} style={styles.card}>
			<Text style={styles.strong}>
				{d.destination_id === null ? '삭제된 목적지' : `#${d.destination_id}`} · {STATUS_LABEL[d.status]}
			</Text>
			<Text style={styles.muted}>
				시도 {d.attempt} · 마지막 응답 {d.last_status_code ?? d.last_error ?? '-'} · 다음 시도 {d.next_attempt_at ? fromNow(d.next_attempt_at) : '-'}
			</Text>
		</View>
	));
}

const styles = StyleSheet.create({
	container: { padding: 16, gap: 12 },
	replay: { color: '#208AEF', fontWeight: '600' },
	link: { color: '#208AEF' },
	disabled: { opacity: 0.4 },
	info: { backgroundColor: '#f4f4f4', borderRadius: 8, padding: 12, gap: 6 },
	row: { flexDirection: 'row', gap: 8 },
	label: { width: 72, color: '#666' },
	value: { flex: 1 },
	box: { backgroundColor: '#f4f4f4', borderRadius: 8, padding: 12, gap: 2 },
	card: { backgroundColor: '#fff', borderRadius: 8, padding: 12, gap: 4 },
	strong: { fontWeight: '600' },
	muted: { color: '#666' },
	error: { color: '#d33' },
});
