import { useState } from 'react';
import { Pressable, Text } from 'react-native';
import { useProject } from '@/auth/project';
import { ProjectSheet } from './ProjectSheet';

// 탭 헤더 가운데의 지금 프로젝트 이름. 누르면 프로젝트 시트
export function ProjectHeader() {
	const project = useProject();
	const [open, setOpen] = useState(false);

	const label = project.loading ? '…' : project.failed ? '프로젝트' : (project.current?.name ?? '프로젝트 없음');

	return (
		<>
			<Pressable accessibilityRole="button" accessibilityLabel="프로젝트 선택" onPress={() => setOpen(true)}>
				<Text style={{ fontSize: 17, fontWeight: '600' }}>{label} ▾</Text>
			</Pressable>
			<ProjectSheet visible={open} onClose={() => setOpen(false)} />
		</>
	);
}
