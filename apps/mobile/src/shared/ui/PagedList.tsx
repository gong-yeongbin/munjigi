import { hashKey, type InfiniteData, type QueryKey, useInfiniteQuery, useQueryClient, type UseInfiniteQueryResult } from '@tanstack/react-query';
import { type ReactElement, type ReactNode, useEffect } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { type CountedPage, errorMessage } from '@/shared/api/client';
import { usePullToRefresh, useRefreshOnFocus } from '@/shared/lib/useRefreshOnFocus';

type Props<T> = {
	testID: string;
	query: UseInfiniteQueryResult<InfiniteData<CountedPage<T>>>;
	onRefresh: () => Promise<{ isError: boolean; errorUpdatedAt: number }>;
	// 프로젝트가 아직 없거나(null) 목록을 읽는 중이면(undefined) 그 문구를 보인다
	noProject: boolean | undefined;
	empty: string;
	onFilter: () => void;
	// prev는 바로 위 카드. 구분선(보관 기간 만료)처럼 앞 카드와 비교해 끼우는 것에 쓴다
	renderItem: (item: T, prev: T | undefined) => ReactElement;
	keyOf: (item: T) => string;
	// 필터 줄 아래에 붙는 것(전달의 이벤트 조건 칩)
	header?: ReactNode;
	// 보이는 목록인지(이벤트 탭은 분할 버튼으로 하나만 보인다). 숨은 목록은 자동 새로고침하지 않는다
	active?: boolean;
};

// 카드 목록 한 벌. 끝에 닿으면 다음 쪽(cursor), 당기면 첫 쪽부터, 첫 쪽의 total로 총 건수
export function PagedList<T>({ testID, query, onRefresh, noProject, empty, onFilter, renderItem, keyOf, header, active = true }: Props<T>) {
	const items = query.data?.pages.flatMap((page) => page.data) ?? [];
	const total = query.data?.pages[0]?.total ?? null;
	const pull = usePullToRefresh(onRefresh);
	useRefreshOnFocus([query], active);

	const message = () => {
		if (noProject === undefined) return '불러오는 중';
		if (noProject) return '프로젝트를 먼저 만드세요.';
		if (query.isPending) return '불러오는 중';
		if (pull.showsError(query)) return errorMessage(query.error);
		return empty;
	};
	const more = () => {
		if (query.hasNextPage && !query.isFetchingNextPage && !query.isFetchNextPageError) void query.fetchNextPage();
	};

	return (
		<FlatList
			testID={testID}
			data={items}
			keyExtractor={keyOf}
			renderItem={({ item, index }) => renderItem(item, items[index - 1])}
			onEndReached={more}
			refreshControl={<RefreshControl refreshing={pull.pulling} onRefresh={pull.pull} />}
			ListHeaderComponent={
				<>
					<View style={styles.toolbar}>
						<Pressable accessibilityRole="button" style={styles.filter} onPress={onFilter}>
							<Text>필터</Text>
						</Pressable>
						{total !== null && <Text style={styles.total}>총 {total.toLocaleString()}건</Text>}
					</View>
					{header}
				</>
			}
			ListEmptyComponent={<Text style={styles.empty}>{message()}</Text>}
			ListFooterComponent={
				query.isFetchingNextPage ? (
					<ActivityIndicator testID="next-page-loading" style={styles.footer} />
				) : query.isFetchNextPageError ? (
					<View style={styles.footer}>
						<Text style={styles.error}>{errorMessage(query.error)}</Text>
						<Pressable accessibilityRole="button" onPress={() => void query.fetchNextPage()}>
							<Text style={styles.retry}>다시 시도</Text>
						</Pressable>
					</View>
				) : undefined
			}
		/>
	);
}

const styles = StyleSheet.create({
	toolbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8 },
	filter: { borderWidth: 1, borderColor: '#ccc', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 6 },
	total: { color: '#666', fontSize: 13 },
	empty: { textAlign: 'center', color: '#666', paddingVertical: 32 },
	footer: { alignItems: 'center', paddingVertical: 16, gap: 8 },
	error: { color: '#d33' },
	retry: { color: '#208AEF', fontWeight: '600' },
});

// 한 쪽 20건씩 cursor로 이어 붙이는 목록 쿼리. 새로고침은 첫 쪽만 남기고 다시 읽는다(쌓인 쪽을 전부 다시 읽지 않게).
// 필터·프로젝트가 바뀌면 떠나는 조건의 캐시를 지운다. 그 조건으로 돌아와도 첫 쪽부터 읽는다
export function usePagedQuery<T>(queryKey: QueryKey, fetchPage: (cursor: string | undefined) => Promise<CountedPage<T>>, enabled: boolean) {
	const client = useQueryClient();
	const query = useInfiniteQuery({
		queryKey,
		queryFn: ({ pageParam }) => fetchPage(pageParam),
		initialPageParam: undefined as string | undefined,
		getNextPageParam: (last) => last.next_cursor ?? undefined,
		enabled,
	});
	const hash = hashKey(queryKey);
	useEffect(() => () => client.removeQueries({ queryKey, exact: true }), [hash]); // eslint-disable-line react-hooks/exhaustive-deps
	const refresh = () => {
		client.setQueryData<InfiniteData<CountedPage<T>, string | undefined>>(queryKey, (data) => data && { pages: data.pages.slice(0, 1), pageParams: data.pageParams.slice(0, 1) });
		return query.refetch();
	};
	return { query, refresh };
}
