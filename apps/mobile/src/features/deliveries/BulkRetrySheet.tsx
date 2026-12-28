import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { errorMessage } from '@/shared/api/client';
import { type BulkRetryStatus, bulkRetry } from './api';
import type { Destination } from '@/features/destinations/api';
import * as clock from '@/shared/lib/clock';
import { Choices, section } from '@/features/events/FilterSheet';
import { period, PERIODS, type PeriodKind } from '@/shared/lib/period';
import { STATUS_LABEL } from '@/features/events/status';

const STATUSES: BulkRetryStatus[] = ['dead', 'failed', 'canceled', 'held'];
// 기본이 전체라 전체를 맨 앞에
const KINDS: PeriodKind[] = ['all', 'today', '7d', '30d'];

// 조건에 맞는 전달을 한꺼번에 다시 보낸다. 상태는 필수, 만든 시각은 날짜 입력 대신 기간 칩
export function BulkRetrySheet({ visible, onClose, projectId, destinations }: { visible: boolean; onClose: () => void; projectId: number; destinations: Destination[] }) {
	const client = useQueryClient();
	const [status, setStatus] = useState<BulkRetryStatus>('dead');
	const [destination, setDestination] = useState<number | undefined>(undefined);
	const [kind, setKind] = useState<PeriodKind>('all');
	const run = useMutation({
		mutationFn: () => {
			const range = period(kind, clock.now());
			return bulkRetry(projectId, { status, destination_id: destination, created_after: range.received_after, created_before: range.received_before });
		},
		onSuccess: async ({ count }) => {
			Alert.alert(`${count.toLocaleString()}건을 다시 보냅니다.`);
			onClose();
			await client.invalidateQueries({ queryKey: ['deliveries'] });
		},
		onError: (error) => Alert.alert(errorMessage(error)),
	});

	return (
		<Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
			<Pressable accessibilityLabel="닫기" style={styles.backdrop} onPress={onClose} />
			<View style={styles.sheet}>
				<Text style={styles.heading}>일괄 재시도</Text>
				<ScrollView>
					<Choices
						{...section(
							'되돌릴 상태',
							STATUSES.map((s) => ({ value: s, label: STATUS_LABEL[s] })),
							status,
							setStatus,
						)}
					/>
					<Choices {...section<number | undefined>('목적지', [{ value: undefined, label: '모든 목적지' }, ...destinations.map((d) => ({ value: d.id, label: d.name }))], destination, setDestination)} />
					<Choices
						{...section(
							'만든 시각',
							KINDS.map((k) => ({ value: k, label: PERIODS.find((p) => p.kind === k)!.label })),
							kind,
							setKind,
						)}
					/>
					<Text style={styles.note}>한 번에 최대 1,000건. 더 있으면 다시 누릅니다. 보류된 것은 보낸 만큼 사용량에 더해집니다. 보관 기간이 지난 전달은 빠집니다.</Text>
				</ScrollView>
				<View style={styles.actions}>
					{/* 상태 칩 "취소"(canceled)와 글자가 같아 testID로 구분한다 */}
					<Pressable testID="bulk-cancel" accessibilityRole="button" style={styles.button} onPress={onClose}>
						<Text>취소</Text>
					</Pressable>
					<Pressable accessibilityRole="button" accessibilityState={{ disabled: run.isPending }} disabled={run.isPending} style={[styles.button, styles.primary, run.isPending && styles.disabled]} onPress={() => run.mutate()}>
						<Text style={styles.primaryText}>다시 보내기</Text>
					</Pressable>
				</View>
			</View>
		</Modal>
	);
}

const styles = StyleSheet.create({
	backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.3)' },
	sheet: { backgroundColor: '#fff', padding: 20, maxHeight: '80%', borderTopLeftRadius: 16, borderTopRightRadius: 16, gap: 12 },
	heading: { fontSize: 18, fontWeight: '700' },
	note: { color: '#666', fontSize: 13 },
	actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8 },
	button: { borderWidth: 1, borderColor: '#ccc', borderRadius: 8, paddingHorizontal: 16, paddingVertical: 8 },
	primary: { backgroundColor: '#208AEF', borderColor: '#208AEF' },
	primaryText: { color: '#fff', fontWeight: '600' },
	disabled: { opacity: 0.4 },
});
