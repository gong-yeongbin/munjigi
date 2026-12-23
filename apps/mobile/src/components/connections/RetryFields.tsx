import { StyleSheet, Text, TextInput, View } from 'react-native';
import { type RetryRule, type RetryStrategy, STRATEGY_LABEL } from '@/api/connections';
import { Segmented } from '@/components/Segmented';

const STRATEGIES: RetryStrategy[] = ['exponential', 'linear'];

// 입력 중인 재시도 설정. 숫자 칸은 글자 그대로 들고 있다가 보낼 때 바꾼다
export type RetryDraft = { retry_strategy: RetryStrategy; interval: string; count: string };

export const draftOf = (rule: RetryRule): RetryDraft => ({ retry_strategy: rule.retry_strategy, interval: String(rule.retry_interval_ms / 1000), count: String(rule.retry_count) });

// 0 이상 정수가 아니면 null(버튼을 끈다). 범위는 백엔드가 본다
export function ruleOf(draft: RetryDraft): RetryRule | null {
	const whole = /^\d+$/;
	if (!whole.test(draft.interval) || !whole.test(draft.count)) return null;
	return { retry_strategy: draft.retry_strategy, retry_interval_ms: Number(draft.interval) * 1000, retry_count: Number(draft.count) };
}

// 재시도 설정 입력 셋. 새 연결과 연결 상세가 같이 쓴다. 간격은 초로 받고 ms로 보낸다
export function RetryFields({ value, onChange }: { value: RetryDraft; onChange: (next: RetryDraft) => void }) {
	return (
		<View style={styles.box}>
			<Text style={styles.label}>방식</Text>
			<Segmented options={STRATEGIES.map((s) => ({ value: s, label: STRATEGY_LABEL[s] }))} value={value.retry_strategy} onChange={(s) => onChange({ ...value, retry_strategy: s })} />
			<View style={styles.row}>
				<View style={styles.field}>
					<Text style={styles.label}>간격(초)</Text>
					<TextInput accessibilityLabel="간격(초)" style={styles.input} keyboardType="number-pad" value={value.interval} onChangeText={(interval) => onChange({ ...value, interval })} />
				</View>
				<View style={styles.field}>
					<Text style={styles.label}>횟수</Text>
					<TextInput accessibilityLabel="횟수" style={styles.input} keyboardType="number-pad" value={value.count} onChangeText={(count) => onChange({ ...value, count })} />
				</View>
			</View>
			<Text style={styles.note}>{value.retry_strategy === 'exponential' ? '간격이 매번 2배가 됩니다.' : '매번 같은 간격입니다.'} 최대 50회, 1주일까지. 목적지가 Retry-After를 주면 그 값을 따릅니다.</Text>
		</View>
	);
}

const styles = StyleSheet.create({
	box: { gap: 8 },
	row: { flexDirection: 'row', gap: 12 },
	field: { flex: 1, gap: 4 },
	label: { fontWeight: '600' },
	input: { borderWidth: 1, borderColor: '#ccc', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8 },
	note: { color: '#666', fontSize: 13 },
});
