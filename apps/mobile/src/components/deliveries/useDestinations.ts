import { useQuery } from '@tanstack/react-query';
import { listDestinations } from '@/api/destinations';

// 목적지 이름 붙이기와 필터 항목. 지워진 목적지는 null, 목록에 없는 ID는 #id
export function useDestinations(projectId: number | undefined) {
	const query = useQuery({ queryKey: ['destinations', projectId], queryFn: () => listDestinations(projectId!), enabled: projectId !== undefined });
	const destinations = query.data ?? [];
	const name = (id: number | null) => (id === null ? '삭제된 목적지' : (destinations.find((d) => d.id === id)?.name ?? `#${id}`));
	return { destinations, name };
}
