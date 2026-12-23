import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { Source } from '@/api/sources';

type Option<T> = { value: T; label: string };
type Section<T> = { title: string; options: Option<T>[]; value: T; onChange: (value: T) => void };

// 아래에서 올라오는 필터 시트. 고르면 바로 적용하고 시트는 열어 둔다. 바깥을 누르면 닫힌다
export function FilterSheet<T>({ visible, onClose, sources, source, onSource, extra }: { visible: boolean; onClose: () => void; sources: Source[]; source: number | undefined; onSource: (id: number | undefined) => void; extra: Section<T> }) {
	const sourceOptions: Option<number | undefined>[] = [{ value: undefined, label: '모든 소스' }, ...sources.map((s) => ({ value: s.id, label: s.name }))];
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
					<Choices title="소스" options={sourceOptions} value={source} onChange={onSource} />
					<Choices {...extra} />
				</ScrollView>
			</View>
		</Modal>
	);
}

function Choices<T>({ title, options, value, onChange }: Section<T>) {
	return (
		<View style={styles.section}>
			<Text style={styles.title}>{title}</Text>
			<View style={styles.options}>
				{options.map((option) => {
					const selected = option.value === value;
					return (
						<Pressable key={option.label} accessibilityRole="button" accessibilityState={{ selected }} style={[styles.chip, selected && styles.chipSelected]} onPress={() => onChange(option.value)}>
							<Text style={selected ? styles.chipTextSelected : undefined}>{option.label}</Text>
						</Pressable>
					);
				})}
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
