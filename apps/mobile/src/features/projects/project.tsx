import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, type ReactNode, useContext, useEffect, useState } from 'react';
import { createProject, listProjects, type Project } from './api';
import { getProjectId, setProjectId } from '@/shared/api/token';

// 지금 보고 있는 프로젝트. 웹 auth/project.tsx와 같은 규칙: 기억한 ID의 프로젝트, 없으면 첫 프로젝트
export type ProjectContext = {
	projects: Project[];
	current: Project | null;
	loading: boolean;
	failed: boolean;
	select: (projectId: number) => void;
	create: (name: string) => Promise<Project>;
};

const Context = createContext<ProjectContext | null>(null);

// 기억 못 해도 동작엔 지장 없다
const remember = (id: number) => setProjectId(String(id)).catch(() => undefined);

export function ProjectProvider({ children }: { children: ReactNode }) {
	const client = useQueryClient();
	const [selected, setSelected] = useState<string | null>(null);

	useEffect(() => {
		void getProjectId()
			.then(setSelected)
			.catch(() => undefined);
	}, []);

	const query = useQuery({ queryKey: ['projects'], queryFn: listProjects });

	const projects = query.data ?? [];
	const current = projects.find((p) => String(p.id) === selected) ?? projects[0] ?? null;

	const select = (projectId: number) => {
		setSelected(String(projectId));
		void remember(projectId);
	};
	const create = async (name: string) => {
		const created = await createProject(name);
		await client.invalidateQueries({ queryKey: ['projects'] });
		select(created.id);
		return created;
	};

	return <Context.Provider value={{ projects, current, loading: query.isPending, failed: query.isError, select, create }}>{children}</Context.Provider>;
}

export function useProject(): ProjectContext {
	const value = useContext(Context);
	if (!value) throw new Error('ProjectProvider 밖에서 useProject를 불렀다');
	return value;
}
