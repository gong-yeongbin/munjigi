import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { type EventListItem, listEvents } from './api';
import { useProject } from '@/features/projects/project';
import * as clock from '@/shared/lib/clock';
import { fromNow } from '@/shared/lib/time';
import { FilterSheet, section, sourceSection } from './FilterSheet';
import { bytes, requestLine } from './format';
import { ExpiredDivider, startsExpired } from '@/shared/ui/ExpiredDivider';
import { PagedList, usePagedQuery } from '@/shared/ui/PagedList';
import { period, PERIODS, type PeriodKind } from '@/shared/lib/period';
import { useSources } from '@/features/sources/useSources';

const LIMIT = 20;

// 받은 요청 카드 목록. 기본 최근 7일. 소스 필터는 고른 프로젝트에만 붙는다(프로젝트를 바꾸면 모든 소스)
export function ReceivedList({ active }: { active: boolean }) {
	const project = useProject();
	const projectId = project.current?.id;
	const { sources, name } = useSources(projectId);
	const [sheet, setSheet] = useState(false);
	// 기간 경계는 고른 순간의 지금으로 한 번만 계산한다(렌더마다 바뀌면 쿼리 키가 흔들린다)
	const [range, setRange] = useState(() => ({ kind: '7d' as PeriodKind, ...period('7d', clock.now()) }));
	const [picked, setPicked] = useState<{ projectId: number | undefined; source_id: number | undefined }>({ projectId: undefined, source_id: undefined });
	const source_id = picked.projectId === projectId ? picked.source_id : undefined;

	const filter = { source_id, received_after: range.received_after, received_before: range.received_before };
	const { query, refresh } = usePagedQuery(['events', projectId, filter], (cursor) => listEvents(projectId!, { ...filter, cursor }, LIMIT), projectId !== undefined);

	return (
		<>
			<PagedList<EventListItem>
				testID="received-list"
				active={active}
				query={query}
				onRefresh={refresh}
				noProject={project.loading ? undefined : projectId === undefined}
				empty="받은 이벤트가 없습니다. 소스 주소로 웹훅을 보내 보세요."
				onFilter={() => setSheet(true)}
				keyOf={(e) => e.id}
				renderItem={(e, prev) => (
					<>
						{startsExpired(e, prev) && <ExpiredDivider>보관 기간이 지난 요청 · 상세를 열 수 없습니다</ExpiredDivider>}
						{/* 보존 기간이 지난 것은 본문·헤더를 볼 수 없어 흐리게 두고 상세로 가지 않는다 */}
						<Pressable
							accessibilityRole="button"
							accessibilityState={{ disabled: e.expired }}
							disabled={e.expired}
							style={[styles.card, e.expired && styles.expired]}
							onPress={() => router.push({ pathname: '/events/[id]', params: { id: e.id } })}
						>
							<Text testID={`event-line1-${e.id}`} numberOfLines={1}>
								<Text style={styles.method}>{e.method}</Text> {requestLine(e)}
							</Text>
							<Text testID={`event-line2-${e.id}`} style={styles.meta}>
								{[name(e.source_id), fromNow(e.received_at), bytes(e.size), e.verified ? '확인' : '-', `#${e.id}`].join(' · ')}
							</Text>
						</Pressable>
					</>
				)}
			/>
			<FilterSheet
				visible={sheet}
				onClose={() => setSheet(false)}
				sections={[
					sourceSection(sources, source_id, (id) => setPicked({ projectId, source_id: id })),
					section(
						'받은 날짜',
						PERIODS.map((p) => ({ value: p.kind, label: p.label })),
						range.kind,
						(kind) => setRange({ kind, ...period(kind, clock.now()) }),
					),
				]}
			/>
		</>
	);
}

const styles = StyleSheet.create({
	card: { backgroundColor: '#fff', borderRadius: 8, padding: 12, marginBottom: 8, gap: 4 },
	method: { fontWeight: '700' },
	meta: { color: '#666', fontSize: 13 },
	expired: { opacity: 0.5 },
});
