import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { listRejected, REASON_LABEL, type RejectedRequest, type RejectionReason } from './rejected-api';
import { useProject } from '@/features/projects/project';
import { fromNow } from '@/shared/lib/time';
import { FilterSheet, section, sourceSection } from './FilterSheet';
import { bytes, headerLines } from './format';
import { ExpiredDivider, startsExpired } from '@/shared/ui/ExpiredDivider';
import { PagedList, usePagedQuery } from '@/shared/ui/PagedList';
import { useSources } from '@/features/sources/useSources';

const LIMIT = 20;
const REASONS = [{ value: undefined as RejectionReason | undefined, label: '모든 사유' }, ...Object.entries(REASON_LABEL).map(([value, label]) => ({ value: value as RejectionReason, label }))];

// 인그레스가 거부한 요청("왜 안 들어오지" 확인용). 카드를 누르면 받은 헤더가 펼쳐진다(한 번에 하나)
export function RejectedList({ active }: { active: boolean }) {
	const project = useProject();
	const projectId = project.current?.id;
	const { sources, name } = useSources(projectId);
	const [sheet, setSheet] = useState(false);
	const [expanded, setExpanded] = useState<string | null>(null);
	const [reason, setReason] = useState<RejectionReason | undefined>(undefined);
	const [picked, setPicked] = useState<{ projectId: number | undefined; source_id: number | undefined }>({ projectId: undefined, source_id: undefined });
	const source_id = picked.projectId === projectId ? picked.source_id : undefined;

	const filter = { source_id, reason };
	const { query, refresh } = usePagedQuery(['rejected', projectId, filter], (cursor) => listRejected(projectId!, { ...filter, cursor }, LIMIT), projectId !== undefined);

	return (
		<>
			<PagedList<RejectedRequest>
				testID="rejected-list"
				active={active}
				query={query}
				onRefresh={refresh}
				noProject={project.loading ? undefined : projectId === undefined}
				empty="거부된 요청이 없습니다."
				onFilter={() => setSheet(true)}
				keyOf={(r) => r.id}
				renderItem={(r, prev) => {
					const open = expanded === r.id;
					const lines = headerLines(r.headers);
					// 보존 기간이 지난 것은 헤더가 없어 흐리게 두고 펼치지 않는다
					return (
						<>
							{startsExpired(r, prev) && <ExpiredDivider>보관 기간이 지난 요청 · 헤더를 볼 수 없습니다</ExpiredDivider>}
							<Pressable
								accessibilityRole="button"
								accessibilityState={{ expanded: open, disabled: r.expired }}
								disabled={r.expired}
								style={[styles.card, r.expired && styles.expired]}
								onPress={() => setExpanded(open ? null : r.id)}
							>
								<Text style={styles.reason}>{REASON_LABEL[r.reason]}</Text>
								<Text style={styles.meta}>{[name(r.source_id), fromNow(r.received_at), bytes(r.size), `#${r.id}`].join(' · ')}</Text>
								{open && <View style={styles.headers}>{lines.length > 0 ? lines.map((line) => <Text key={line}>{line}</Text>) : <Text>(헤더 없음)</Text>}</View>}
							</Pressable>
						</>
					);
				}}
			/>
			<FilterSheet visible={sheet} onClose={() => setSheet(false)} sections={[sourceSection(sources, source_id, (id) => setPicked({ projectId, source_id: id })), section('사유', REASONS, reason, setReason)]} />
		</>
	);
}

const styles = StyleSheet.create({
	card: { backgroundColor: '#fff', borderRadius: 8, padding: 12, marginBottom: 8, gap: 4 },
	reason: { color: '#d33', fontWeight: '600' },
	meta: { color: '#666', fontSize: 13 },
	expired: { opacity: 0.5 },
	headers: { marginTop: 4, backgroundColor: '#f4f4f4', borderRadius: 6, padding: 8 },
});
