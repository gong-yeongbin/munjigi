import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { type DeliveryListItem, listDeliveries } from './api';
import type { DeliveryStatus } from '@/features/events/api';
import { useProject } from '@/features/projects/project';
import { FilterSheet, section } from '@/features/events/FilterSheet';
import { ExpiredDivider, startsExpired } from '@/shared/ui/ExpiredDivider';
import { PagedList, usePagedQuery } from '@/shared/ui/PagedList';
import { STATUS_LABEL } from '@/features/events/status';
import { fromNow } from '@/shared/lib/time';
import { useDestinations } from '@/features/destinations/useDestinations';

const LIMIT = 20;
const STATUSES = Object.keys(STATUS_LABEL) as DeliveryStatus[];

// 전달 카드 목록. 상태 필터는 프로젝트를 바꿔도 남고, 목적지 필터는 고른 프로젝트에만 붙는다.
// eventId가 있으면 그 이벤트의 전달만(이벤트 상세 "전달 화면에서 보기"), 칩으로 푼다
export function DeliveryList({ eventId, onClearEvent }: { eventId: string | undefined; onClearEvent: () => void }) {
	const project = useProject();
	const projectId = project.current?.id;
	const { destinations, name } = useDestinations(projectId);
	const [sheet, setSheet] = useState(false);
	const [status, setStatus] = useState<DeliveryStatus | undefined>(undefined);
	const [picked, setPicked] = useState<{ projectId: number | undefined; destination_id: number | undefined }>({ projectId: undefined, destination_id: undefined });
	const destination_id = picked.projectId === projectId ? picked.destination_id : undefined;

	const filter = { status, destination_id, event_id: eventId };
	const { query, refresh } = usePagedQuery(['deliveries', projectId, filter], (cursor) => listDeliveries(projectId!, { ...filter, cursor }, LIMIT), projectId !== undefined);

	return (
		<>
			<PagedList<DeliveryListItem>
				testID="delivery-list"
				query={query}
				onRefresh={refresh}
				noProject={project.loading ? undefined : projectId === undefined}
				empty="전달이 없습니다. 소스가 웹훅을 받으면 연결된 목적지마다 전달이 생깁니다."
				onFilter={() => setSheet(true)}
				keyOf={(d) => d.id}
				header={
					eventId && (
						<Pressable accessibilityRole="button" style={styles.chip} onPress={onClearEvent}>
							<Text style={styles.chipText}>이벤트 #{eventId}의 전달만 ×</Text>
						</Pressable>
					)
				}
				renderItem={(d, prev) => (
					<>
						{startsExpired(d, prev) && <ExpiredDivider>보관 기간이 지난 전달 · 상세를 열 수 없습니다</ExpiredDivider>}
						{/* 보존 기간이 지난 것은 시도 기록(응답 본문)을 볼 수 없어 흐리게 두고 상세로 가지 않는다 */}
						<Pressable
							accessibilityRole="button"
							accessibilityState={{ disabled: d.expired }}
							disabled={d.expired}
							style={[styles.card, d.expired && styles.expired]}
							onPress={() => router.push({ pathname: '/deliveries/[id]', params: { id: d.id } })}
						>
							<Text testID={`delivery-line1-${d.id}`} style={styles.strong}>
								{name(d.destination_id)} · {STATUS_LABEL[d.status]}
							</Text>
							<Text testID={`delivery-line2-${d.id}`} style={styles.meta}>
								{[`이벤트 #${d.event_id}`, fromNow(d.created_at), `시도 ${d.attempt}`, `응답 ${d.last_status_code ?? d.last_error ?? '-'}`, `#${d.id}`].join(' · ')}
							</Text>
						</Pressable>
					</>
				)}
			/>
			<FilterSheet
				visible={sheet}
				onClose={() => setSheet(false)}
				sections={[
					section<DeliveryStatus | undefined>('상태', [{ value: undefined, label: '모든 상태' }, ...STATUSES.map((s) => ({ value: s, label: STATUS_LABEL[s] }))], status, setStatus),
					section<number | undefined>('목적지', [{ value: undefined, label: '모든 목적지' }, ...destinations.map((d) => ({ value: d.id, label: d.name }))], destination_id, (id) =>
						setPicked({ projectId, destination_id: id }),
					),
				]}
			/>
		</>
	);
}

const styles = StyleSheet.create({
	card: { backgroundColor: '#fff', borderRadius: 8, padding: 12, marginBottom: 8, gap: 4 },
	strong: { fontWeight: '600' },
	expired: { opacity: 0.5 },
	meta: { color: '#666', fontSize: 13 },
	chip: { alignSelf: 'flex-start', backgroundColor: '#e8f2fd', borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6, marginBottom: 8 },
	chipText: { color: '#208AEF', fontWeight: '600' },
});
