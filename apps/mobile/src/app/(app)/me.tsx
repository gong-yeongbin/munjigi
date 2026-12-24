import { useQuery } from '@tanstack/react-query';
import { StyleSheet, Text, View } from 'react-native';
import { errorMessage } from '@/shared/api/client';
import { getMe } from '@/features/account/api';
import { PLAN_LABEL } from '@/features/account/plan';
import { formatTime } from '@/shared/lib/time';

// 로그인한 내 계정. 구글에서 받은 이름·이메일이라 여기서 바꾸지 않는다. 로그아웃은 더보기 목록에 있다
export default function MeScreen() {
	const me = useQuery({ queryKey: ['me'], queryFn: getMe });
	const rows = me.data ? ([['이름', me.data.name], ['이메일', me.data.email], ['플랜', PLAN_LABEL[me.data.plan]], ['가입', formatTime(me.data.created_at)]] as const) : [];

	return (
		<View style={styles.container}>
			{me.isError && <Text style={styles.error}>{errorMessage(me.error)}</Text>}
			{me.isPending && <Text style={styles.muted}>불러오는 중</Text>}
			{rows.length > 0 && (
				<View style={styles.box}>
					{rows.map(([label, value]) => (
						<View key={label} style={styles.line}>
							<Text style={styles.muted}>{label}</Text>
							<Text testID={`me-${label}`}>{value}</Text>
						</View>
					))}
				</View>
			)}
		</View>
	);
}

const styles = StyleSheet.create({
	container: { flex: 1, padding: 16, gap: 16 },
	box: { backgroundColor: '#fff', borderRadius: 8, padding: 12, gap: 8 },
	line: { flexDirection: 'row', gap: 16 },
	muted: { color: '#666', width: 60 },
	error: { color: '#d33' },
});
