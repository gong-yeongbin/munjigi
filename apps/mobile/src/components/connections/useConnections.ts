import { useQuery } from '@tanstack/react-query';
import { listConnections } from '@/api/connections';
import { useDestinations } from '@/components/deliveries/useDestinations';
import { useSources } from '@/components/events/useSources';

// 연결 목록과 소스·목적지 이름. 목록 탭과 상세가 같은 캐시를 본다
export function useConnections(projectId: number | undefined) {
	const query = useQuery({ queryKey: ['connections', projectId], queryFn: () => listConnections(projectId!), enabled: projectId !== undefined });
	const { sources, name: sourceName } = useSources(projectId);
	const { destinations, name: destinationName } = useDestinations(projectId);
	return { query, sources, destinations, sourceName, destinationName };
}
