import { Pressable, StyleSheet, Text, View } from 'react-native';

// 위쪽 분할 버튼(웹의 탭 대신, ADR 0009). 고른 버튼은 accessibilityState.selected
export function Segmented<T extends string>({ options, value, onChange }: { options: { value: T; label: string }[]; value: T; onChange: (value: T) => void }) {
	return (
		<View style={styles.row}>
			{options.map((option) => {
				const selected = option.value === value;
				return (
					<Pressable key={option.value} accessibilityRole="button" accessibilityState={{ selected }} style={[styles.item, selected && styles.selected]} onPress={() => onChange(option.value)}>
						<Text style={selected ? styles.selectedText : styles.text}>{option.label}</Text>
					</Pressable>
				);
			})}
		</View>
	);
}

const styles = StyleSheet.create({
	row: { flexDirection: 'row', backgroundColor: '#eee', borderRadius: 8, padding: 2 },
	item: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 6 },
	selected: { backgroundColor: '#fff' },
	text: { color: '#555' },
	selectedText: { fontWeight: '600' },
});
