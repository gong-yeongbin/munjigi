import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ReceivedList } from '@/features/events/ReceivedList';
import { RejectedList } from '@/features/events/RejectedList';
import { Segmented } from '@/shared/ui/Segmented';

type View_ = 'received' | 'rejected';

// 이벤트 탭(로그인 뒤 첫 화면). 받은 요청과 거부된 요청을 위쪽 분할 버튼으로 오간다.
// 거부 목록은 처음 열 때 띄우고, 그 뒤로는 둘 다 마운트해 둬 필터·스크롤이 유지된다
export default function Events() {
	const [view, setView] = useState<View_>('received');
	const [rejectedSeen, setRejectedSeen] = useState(false);
	const change = (next: View_) => {
		if (next === 'rejected') setRejectedSeen(true);
		setView(next);
	};

	return (
		<View style={styles.container}>
			<Text style={styles.title}>이벤트</Text>
			<Segmented
				options={[
					{ value: 'received', label: '받은 요청' },
					{ value: 'rejected', label: '거부된 요청' },
				]}
				value={view}
				onChange={change}
			/>
			<View testID="received-view" style={[styles.body, view !== 'received' && styles.hidden]}>
				<ReceivedList active={view === 'received'} />
			</View>
			{rejectedSeen && (
				<View testID="rejected-view" style={[styles.body, view !== 'rejected' && styles.hidden]}>
					<RejectedList active={view === 'rejected'} />
				</View>
			)}
		</View>
	);
}

const styles = StyleSheet.create({
	container: { flex: 1, padding: 16, gap: 12 },
	title: { fontSize: 24, fontWeight: '700' },
	body: { flex: 1 },
	hidden: { display: 'none' },
});
