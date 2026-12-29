import { useQuery } from '@tanstack/react-query';
import { listConnections } from './api';
import { useDestinations } from '@/features/destinations/useDestinations';
import { useSources } from '@/features/sources/useSources';

// 연결 목록과 소스·목적지 이름. 목록 탭과 상세가 같은 캐시를 본다.
// 연결 탭은 이름 쿼리까지 같이 자동 새로고침하려고 두 쿼리도 내보낸다
export function useConnections(projectId: number | undefined) {
	const query = useQuery({ queryKey: ['connections', projectId], queryFn: () => listConnections(projectId!), enabled: projectId !== undefined });
	const { query: sourcesQuery, sources, name: sourceName } = useSources(projectId);
	const { query: destinationsQuery, destinations, name: destinationName } = useDestinations(projectId);
	return { query, sourcesQuery, destinationsQuery, sources, destinations, sourceName, destinationName };
}
