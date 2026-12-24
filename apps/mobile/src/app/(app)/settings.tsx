import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, ScrollView, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { errorMessage } from '@/shared/api/client';
import { deleteProject, getSigningSecret, rotateSigningSecret, updateProject } from '@/features/projects/api';
import { useProject } from '@/features/projects/project';
import { Button } from '@/shared/ui/Button';

// 지금 보고 있는 프로젝트의 설정. 이름, 전달 서명 키, 삭제
export default function Settings() {
	const { current, loading } = useProject();
	return (
		<ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
			{loading && <Text style={styles.muted}>불러오는 중</Text>}
			{!loading && !current && <Text style={styles.muted}>프로젝트를 먼저 만드세요.</Text>}
			{/* 프로젝트가 바뀌면 입력·보여 준 키를 처음부터 다시 만든다 */}
			{current && <ProjectSettings key={current.id} />}
		</ScrollView>
	);
}

function ProjectSettings() {
	const { current, projects, select } = useProject();
	const project = current!;
	const client = useQueryClient();
	const [name, setName] = useState(project.name);
	const [secret, setSecret] = useState<string | null>(null);

	const rename = useMutation({
		mutationFn: () => updateProject(project.id, name.trim()),
		onSuccess: async () => {
			Alert.alert('이름을 바꿨습니다.');
			await client.invalidateQueries({ queryKey: ['projects'] });
		},
		onError: (error) => Alert.alert(errorMessage(error)),
	});
	const reveal = useMutation({ mutationFn: () => getSigningSecret(project.id), onSuccess: setSecret, onError: (error) => Alert.alert(errorMessage(error)) });
	const rotate = useMutation({
		mutationFn: () => rotateSigningSecret(project.id),
		onSuccess: (next) => {
			setSecret(next);
			Alert.alert('새 키를 만들었습니다. 이제부터 전달은 새 키로 서명합니다. 목적지 쪽 검증 키를 바꾸세요.');
		},
		onError: (error) => Alert.alert(errorMessage(error)),
	});
	const remove = useMutation({
		mutationFn: () => deleteProject(project.id),
		onSuccess: async () => {
			Alert.alert('프로젝트를 지웠습니다.');
			const other = projects.find((p) => p.id !== project.id);
			if (other) select(other.id);
			await client.invalidateQueries({ queryKey: ['projects'] });
			router.navigate('/');
		},
		onError: (error) => Alert.alert(errorMessage(error)),
	});
	const confirmRotate = () =>
		Alert.alert('서명 키를 교체할까요?', '옛 키로 검증하는 목적지는 그 뒤 전달을 거부하게 됩니다. 목적지 쪽 키를 먼저 바꿀 준비를 하세요.', [
			{ text: '그대로 두기', style: 'cancel' },
			{ text: '교체', onPress: () => rotate.mutate() },
		]);
	const confirmDelete = () =>
		Alert.alert(`"${project.name}" 프로젝트를 지울까요?`, '소스·목적지·이벤트·전달 기록이 전부 지워집니다. 되돌릴 수 없습니다.', [
			{ text: '그대로 두기', style: 'cancel' },
			{ text: '지우기', style: 'destructive', onPress: () => remove.mutate() },
		]);

	return (
		<>
			<View style={styles.box}>
				<Text style={styles.strong}>이름</Text>
				<TextInput accessibilityLabel="프로젝트 이름" style={styles.input} maxLength={100} value={name} onChangeText={setName} />
				<Button label="저장" disabled={!name.trim() || name.trim() === project.name || rename.isPending} onPress={() => rename.mutate()} />
			</View>

			<View style={styles.box}>
				<Text style={styles.strong}>전달 서명 키</Text>
				<Text style={styles.muted}>목적지로 보내는 요청의 X-Munjigi-Signature는 이 키로 계산한 본문의 HMAC-SHA256(base64)입니다. 고객 서버가 이 키로 검증하면 munjigi가 보낸 요청만 받을 수 있습니다.</Text>
				{secret && (
					<Text testID="signing-secret" style={styles.mono} selectable>
						{secret}
					</Text>
				)}
				<View style={styles.row}>
					{secret ? <Button label="공유" onPress={() => void Share.share({ message: secret })} /> : <Button label="키 보기" disabled={reveal.isPending} onPress={() => reveal.mutate()} />}
					<Button label="키 교체" disabled={rotate.isPending} onPress={confirmRotate} />
				</View>
			</View>

			<View style={styles.box}>
				<Text style={styles.strong}>프로젝트 삭제</Text>
				<Text style={styles.muted}>소스·목적지·연결·이벤트·전달 기록이 전부 같이 지워지고 되돌릴 수 없습니다.</Text>
				<Button label="이 프로젝트 삭제" danger disabled={remove.isPending} onPress={confirmDelete} />
			</View>
		</>
	);
}

const styles = StyleSheet.create({
	container: { padding: 16, gap: 16 },
	box: { backgroundColor: '#fff', borderRadius: 8, padding: 12, gap: 8 },
	row: { flexDirection: 'row', gap: 8 },
	strong: { fontWeight: '600' },
	muted: { color: '#666' },
	mono: { fontFamily: 'monospace', fontSize: 12 },
	input: { borderWidth: 1, borderColor: '#ccc', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8 },
});
