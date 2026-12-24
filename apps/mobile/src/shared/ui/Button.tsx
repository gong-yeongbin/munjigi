import { Pressable, StyleSheet, Text } from 'react-native';

// 화면 안의 버튼 하나. 꺼지면 흐리게, danger면 빨간 테두리
export function Button({ label, disabled = false, danger = false, onPress }: { label: string; disabled?: boolean; danger?: boolean; onPress: () => void }) {
	return (
		<Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} style={[styles.button, danger && styles.danger, disabled && styles.disabled]} onPress={onPress}>
			<Text style={danger ? styles.dangerText : styles.text}>{label}</Text>
		</Pressable>
	);
}

const styles = StyleSheet.create({
	button: { alignSelf: 'flex-start', backgroundColor: '#208AEF', borderRadius: 8, paddingHorizontal: 16, paddingVertical: 8 },
	text: { color: '#fff', fontWeight: '600' },
	danger: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#d33' },
	dangerText: { color: '#d33', fontWeight: '600' },
	disabled: { opacity: 0.4 },
});
