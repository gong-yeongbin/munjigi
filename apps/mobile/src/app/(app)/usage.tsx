import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { errorMessage } from '@/shared/api/client';
import { getUsage, type Usage } from '@/features/account/usage-api';
import { PLAN_LABEL } from '@/features/account/plan';

// '202610' → '2026년 10월'
const monthLabel = (period: string) => `${period.slice(0, 4)}년 ${Number(period.slice(4))}월`;

// free 플랜은 포함량을 넘겨 세지 않는다. 다 쓰면 받아만 두고 전달을 보류한다
function note(u: Usage) {
	const left = (u.included - u.used).toLocaleString();
	if (u.plan === 'free') return u.used >= u.included ? '이번 달 포함량을 다 썼습니다. 들어오는 웹훅은 받아 두고 전달은 보류합니다. 다음 달 1일부터 다시 전달합니다.' : `${left}건 남았습니다. 다 쓰면 웹훅은 계속 받아 두고 전달만 보류합니다.`;
	return u.used > u.included ? `포함량을 ${(u.used - u.included).toLocaleString()}건 넘었습니다. 넘은 만큼 10만 건당 5,000원부터 청구됩니다.` : `${left}건 남았습니다. 넘으면 넘은 만큼만 종량으로 청구됩니다.`;
}

// 이번 달 내 사용량. 프로젝트별 수는 조회용
export default function UsageScreen() {
	const usage = useQuery({ queryKey: ['usage'], queryFn: getUsage });
	const u = usage.data;

	return (
		<ScrollView contentContainerStyle={styles.container}>
			{usage.isError && <Text style={styles.error}>{errorMessage(usage.error)}</Text>}
			{usage.isPending && <Text style={styles.muted}>불러오는 중</Text>}
			{u && (
				<>
					<Text style={styles.muted}>{monthLabel(u.period)} · 한국 시각 기준 매월 1일에 새로 셉니다</Text>
					<View style={styles.box}>
						<Text style={styles.muted}>{PLAN_LABEL[u.plan]} 플랜</Text>
						<Text testID="usage-total" style={styles.big}>
							{u.used.toLocaleString()}
							<Text style={styles.muted}> / {u.included.toLocaleString()} 전달</Text>
						</Text>
						<View accessible accessibilityRole="progressbar" accessibilityLabel="포함량 대비 사용량" accessibilityValue={{ min: 0, max: u.included, now: Math.min(u.used, u.included) }} style={styles.track}>
							<View style={[styles.bar, u.used > u.included && styles.over, { width: `${Math.min(u.used / u.included, 1) * 100}%` }]} />
						</View>
						<Text style={styles.muted}>{note(u)}</Text>
						<Pressable accessibilityRole="link" onPress={() => router.push('/pricing')}>
							<Text style={styles.link}>요금</Text>
						</Pressable>
					</View>
					<View style={styles.box}>
						<Text style={styles.strong}>프로젝트별</Text>
						{u.projects.map((p) => (
							<View key={p.project_id} testID={`usage-project-${p.project_id}`} style={styles.line}>
								<Text>{p.name}</Text>
								<Text>{p.delivery_count.toLocaleString()}</Text>
							</View>
						))}
						{u.projects.length === 0 && <Text style={styles.muted}>프로젝트가 없습니다</Text>}
						<Text style={styles.note}>위 합계는 청구 기준이고 프로젝트별 수는 지금 남아 있는 전달을 센 것이라, 보존 기간이 지나 지워진 만큼 작을 수 있습니다. 웹훅 하나가 목적지 여러 곳으로 가면 목적지마다 한 건입니다. 리플레이와 보류된 전달을 다시 보낸 것은 세고, 그 밖의 재시도와 거부된 요청은 세지 않습니다.</Text>
					</View>
				</>
			)}
		</ScrollView>
	);
}

const styles = StyleSheet.create({
	container: { padding: 16, gap: 16 },
	box: { backgroundColor: '#fff', borderRadius: 8, padding: 12, gap: 8 },
	strong: { fontWeight: '600' },
	big: { fontSize: 32, fontWeight: '500' },
	track: { height: 6, borderRadius: 3, backgroundColor: '#eee', overflow: 'hidden' },
	bar: { height: '100%', backgroundColor: '#208AEF' },
	over: { backgroundColor: '#d33' },
	line: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4 },
	muted: { color: '#666' },
	note: { color: '#666', fontSize: 12 },
	link: { color: '#208AEF' },
	error: { color: '#d33' },
});
