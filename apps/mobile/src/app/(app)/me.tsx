import { useMutation, useQuery } from '@tanstack/react-query';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { errorMessage } from '@/shared/api/client';
import { deleteMe, getMe } from '@/features/account/api';
import { PLAN_LABEL } from '@/features/account/plan';
import { googleRevoke } from '@/features/auth/google';
import { signOut } from '@/features/auth/session';
import { formatTime } from '@/shared/lib/time';
import { Button } from '@/shared/ui/Button';

// 로그인한 내 계정. 구글에서 받은 이름·이메일이라 여기서 바꾸지 않는다. 로그아웃은 더보기 목록에 있다
export default function MeScreen() {
	const me = useQuery({ queryKey: ['me'], queryFn: getMe });
	const rows = me.data ? ([['이름', me.data.name], ['이메일', me.data.email], ['플랜', PLAN_LABEL[me.data.plan]], ['가입', formatTime(me.data.created_at)]] as const) : [];
	// 탈퇴. 서버에서 지운 뒤 구글 쪽 연결도 끊고(실패해도 무시) 로그아웃한다. 로그아웃하면 보호 라우팅이 로그인 화면으로 보낸다
	const remove = useMutation({
		mutationFn: deleteMe,
		onSuccess: async () => {
			await googleRevoke();
			await signOut();
			Alert.alert('계정을 삭제했습니다.');
		},
		onError: (error) => Alert.alert(errorMessage(error)),
	});
	const confirmDelete = () =>
		Alert.alert('계정을 삭제할까요?', '계정과 모든 프로젝트(소스·목적지·연결·이벤트·전달 기록)가 바로 지워집니다. 되돌릴 수 없습니다.', [
			{ text: '그대로 두기', style: 'cancel' },
			{ text: '삭제', style: 'destructive', onPress: () => remove.mutate() },
		]);

	return (
		<View style={styles.container}>
			{me.isError && <Text style={styles.error}>{errorMessage(me.error)}</Text>}
			{me.isPending && <Text style={styles.muted}>불러오는 중</Text>}
			{rows.length > 0 && (
				<>
					<View style={styles.box}>
						{rows.map(([label, value]) => (
							<View key={label} style={styles.line}>
								<Text style={styles.muted}>{label}</Text>
								<Text testID={`me-${label}`}>{value}</Text>
							</View>
						))}
					</View>
					<View style={styles.box}>
						<Text style={styles.strong}>계정 삭제</Text>
						<Text style={styles.note}>계정과 모든 프로젝트·기록이 바로 지워지고 되돌릴 수 없습니다.</Text>
						<Button label="계정 삭제" danger disabled={remove.isPending} onPress={confirmDelete} />
					</View>
				</>
			)}
		</View>
	);
}

const styles = StyleSheet.create({
	container: { flex: 1, padding: 16, gap: 16 },
	box: { backgroundColor: '#fff', borderRadius: 8, padding: 12, gap: 8 },
	line: { flexDirection: 'row', gap: 16 },
	muted: { color: '#666', width: 60 },
	strong: { fontWeight: '600' },
	note: { color: '#666' },
	error: { color: '#d33' },
});
