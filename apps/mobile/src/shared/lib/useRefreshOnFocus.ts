import type { QueryObserverResult } from '@tanstack/react-query';
import { useFocusEffect, useIsFocused } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

// 마지막으로 불러온 지 이만큼 안이면 다시 부르지 않는다(탭을 빠르게 오갈 때 요청이 쌓이지 않게)
export const STALE_MS = 30_000;

type Refreshable = Pick<QueryObserverResult, 'isEnabled' | 'isFetching' | 'dataUpdatedAt' | 'refetch'>;

// 화면이 다시 보일 때 목록을 다시 부른다: 탭·상세에서 돌아올 때, 이 화면을 보는 채로 앱이 다시 열릴 때,
// active가 false→true로 바뀔 때(이벤트 탭의 분할 버튼). 앱 전체 focusManager 대신 화면별로 둬서 숨은 탭은 부르지 않는다.
// refetch는 받아 둔 쪽을 모두 다시 받아 스크롤 위치가 남는다. 꺼진 쿼리(프로젝트 없음)는 refetch가 enabled를 무시하므로 건너뛴다
export function useRefreshOnFocus(list: Refreshable[], active = true) {
	// React Query는 렌더 중에 읽은 값이 바뀔 때만 다시 그린다. 콜백에서만 읽으면 isFetching 같은 값이 낡으므로 여기서 읽어 둔다
	const queries = list.map((q) => ({ isEnabled: q.isEnabled, isFetching: q.isFetching, dataUpdatedAt: q.dataUpdatedAt, refetch: q.refetch }));
	const latest = useRef({ queries, active, focused: false });
	const focused = useIsFocused();
	// 콜백들이 늘 마지막 렌더 값을 보게 한다(포커스·AppState 구독은 한 번만 건다)
	useEffect(() => {
		latest.current = { queries, active, focused };
	});

	const refresh = useCallback(() => {
		if (!latest.current.active) return;
		for (const q of latest.current.queries) {
			if (q.isEnabled && !q.isFetching && Date.now() - q.dataUpdatedAt > STALE_MS) void q.refetch();
		}
	}, []);

	// 첫 포커스는 화면이 막 열려 이미 불러오는 중이라 건너뛴다
	const seen = useRef(false);
	useFocusEffect(
		useCallback(() => {
			if (seen.current) refresh();
			seen.current = true;
		}, [refresh]),
	);

	useEffect(() => {
		const sub = AppState.addEventListener('change', (state) => {
			if (state === 'active' && latest.current.focused) refresh();
		});
		return () => sub.remove();
	}, [refresh]);

	// 처음 마운트될 때의 true는 전환이 아니다(최초 불러오기만)
	const wasActive = useRef(active);
	useEffect(() => {
		if (active && !wasActive.current && latest.current.focused) refresh();
		wasActive.current = active;
	}, [active, refresh]);
}

type Pulled = { isError: boolean; errorUpdatedAt: number };

// 당겨서 새로고침 상태. 새로고침 표시와 빈 목록 자리의 오류 문구는 당긴 것에만 붙인다(자동 새로고침은 조용히).
// 오류 문구는 지금 오류가 당기기로 생긴 것일 때만 보인다(같은 errorUpdatedAt). 그 뒤 자동 새로고침이 다시 실패하면 시각이 바뀌어 숨는다
export function usePullToRefresh(refetch: () => Promise<Pulled>) {
	const [pulling, setPulling] = useState(false);
	const [failedAt, setFailedAt] = useState(0);
	const pull = async () => {
		setPulling(true);
		const result = await refetch();
		setFailedAt(result.isError ? result.errorUpdatedAt : 0);
		setPulling(false);
	};
	// 최초 불러오기 실패(받은 데이터 없음)와 당기기 실패만 오류 문구를 보인다
	const showsError = (query: Pulled & { data: unknown }) => query.isError && (query.data === undefined || query.errorUpdatedAt === failedAt);
	return { pulling, pull, showsError };
}
