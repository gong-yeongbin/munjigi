import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { Source } from '@/features/sources/api';

type Option<T> = { value: T; label: string };
type Chip = { label: string; selected: boolean; onPress: () => void };
// 섹션 하나. 값 타입이 섹션마다 달라 고른 상태와 누름을 미리 풀어 둔다
export type Section = { title: string; chips: Chip[] };

export const section = <T,>(title: string, options: Option<T>[], value: T, onChange: (value: T) => void): Section => ({
	title,
	chips: options.map((option) => ({ label: option.label, selected: option.value === value, onPress: () => onChange(option.value) })),
});

export const sourceSection = (sources: Source[], value: number | undefined, onChange: (id: number | undefined) => void) =>
	section<number | undefined>('소스', [{ value: undefined, label: '모든 소스' }, ...sources.map((s) => ({ value: s.id, label: s.name }))], value, onChange);

// 아래에서 올라오는 필터 시트. 고르면 바로 적용하고 시트는 열어 둔다. 바깥이나 "닫기"를 누르면 닫힌다
export function FilterSheet({ visible, onClose, sections }: { visible: boolean; onClose: () => void; sections: Section[] }) {
	return (
		<Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
			<Pressable accessibilityLabel="닫기" style={styles.backdrop} onPress={onClose} />
			<View style={styles.sheet}>
				<View style={styles.head}>
					<Text style={styles.heading}>필터</Text>
					<Pressable accessibilityRole="button" onPress={onClose}>
						<Text style={styles.close}>닫기</Text>
					</Pressable>
				</View>
				<ScrollView>
					{sections.map((s) => (
						<Choices key={s.title} {...s} />
					))}
				</ScrollView>
			</View>
		</Modal>
	);
}

export function Choices({ title, chips }: Section) {
	return (
		<View style={styles.section}>
			<Text style={styles.title}>{title}</Text>
			<View style={styles.options}>
				{chips.map((chip) => (
					<Pressable key={chip.label} accessibilityRole="button" accessibilityState={{ selected: chip.selected }} style={[styles.chip, chip.selected && styles.chipSelected]} onPress={chip.onPress}>
						<Text style={chip.selected ? styles.chipTextSelected : undefined}>{chip.label}</Text>
					</Pressable>
				))}
			</View>
		</View>
	);
}

const styles = StyleSheet.create({
	backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.3)' },
	sheet: { backgroundColor: '#fff', padding: 20, maxHeight: '70%', borderTopLeftRadius: 16, borderTopRightRadius: 16 },
	head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
	heading: { fontSize: 18, fontWeight: '700' },
	close: { color: '#208AEF', fontWeight: '600' },
	section: { marginBottom: 16, gap: 8 },
	title: { fontWeight: '700' },
	options: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
	chip: { borderWidth: 1, borderColor: '#ccc', borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6 },
	chipSelected: { borderColor: '#208AEF', backgroundColor: '#e8f2fd' },
	chipTextSelected: { color: '#208AEF', fontWeight: '600' },
});
