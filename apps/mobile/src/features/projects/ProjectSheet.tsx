import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { errorMessage } from '@/shared/api/client';
import { useProject } from './project';

// 헤더의 프로젝트 이름을 누르면 아래에서 올라오는 시트. 고르거나 새로 만든다
export function ProjectSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
	const project = useProject();
	const [name, setName] = useState('');
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const choose = (id: number) => {
		project.select(id);
		onClose();
	};
	const submit = async () => {
		setSaving(true);
		setError(null);
		try {
			await project.create(name.trim());
			setName('');
			onClose();
		} catch (e) {
			setError(errorMessage(e));
		} finally {
			setSaving(false);
		}
	};
	const blank = name.trim() === '';

	return (
		<Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
			<Pressable accessibilityLabel="닫기" style={styles.backdrop} onPress={onClose} />
			<View style={styles.sheet}>
				<Text style={styles.title}>프로젝트</Text>
				{project.failed && <Text style={styles.error}>프로젝트 목록을 불러오지 못했습니다.</Text>}
				{project.projects.map((p) => (
					<Pressable key={p.id} accessibilityRole="button" accessibilityState={{ selected: p.id === project.current?.id }} style={styles.item} onPress={() => choose(p.id)}>
						<Text style={p.id === project.current?.id ? styles.selected : undefined}>{p.name}</Text>
					</Pressable>
				))}
				<Text style={styles.label}>새 프로젝트</Text>
				<TextInput accessibilityLabel="새 프로젝트 이름" placeholder="이름" value={name} onChangeText={setName} style={styles.input} />
				<Pressable accessibilityRole="button" accessibilityState={{ disabled: blank || saving }} disabled={blank || saving} style={[styles.button, (blank || saving) && styles.disabled]} onPress={() => void submit()}>
					<Text style={styles.buttonText}>만들기</Text>
				</Pressable>
				{error && <Text style={styles.error}>{error}</Text>}
			</View>
		</Modal>
	);
}

const styles = StyleSheet.create({
	backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.3)' },
	sheet: { backgroundColor: '#fff', padding: 20, gap: 8, borderTopLeftRadius: 16, borderTopRightRadius: 16 },
	title: { fontSize: 18, fontWeight: '700' },
	item: { paddingVertical: 10 },
	selected: { fontWeight: '700' },
	label: { marginTop: 12, fontWeight: '600' },
	input: { borderWidth: 1, borderColor: '#ccc', borderRadius: 8, padding: 10 },
	button: { backgroundColor: '#208AEF', borderRadius: 8, padding: 12, alignItems: 'center' },
	disabled: { opacity: 0.4 },
	buttonText: { color: '#fff', fontWeight: '600' },
	error: { color: '#d33' },
});
