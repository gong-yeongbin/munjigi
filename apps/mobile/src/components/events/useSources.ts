import { useQuery } from '@tanstack/react-query';
import { listSources } from '@/api/sources';

// 소스 이름 붙이기와 필터 항목. 지워진 소스는 null, 목록에 없는 ID는 #id
export function useSources(projectId: number | undefined) {
	const query = useQuery({ queryKey: ['sources', projectId], queryFn: () => listSources(projectId!), enabled: projectId !== undefined });
	const sources = query.data ?? [];
	const name = (id: number | null) => (id === null ? '삭제된 소스' : (sources.find((s) => s.id === id)?.name ?? `#${id}`));
	return { sources, name };
}
