import { useQuery } from '@tanstack/react-query';
import { Fragment, useState } from 'react';
import { useSearchParams } from 'react-router';
import { type EventFilter, type EventListItem, listEvents, listSources } from '@/api/events';
import { useProject } from '@/auth/project';
import { ExpiredDivider, firstExpiredIndex } from '@/components/ExpiredDivider';
import { Pager, useCursorPages, usePageSize } from '@/components/Pager';
import { Time } from '@/components/Time';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { EventSheet } from './EventSheet';
import { RejectedTable } from './RejectedTable';

// 브라우저 시간 기준 오늘에서 offset일 옮긴 날(YYYY-MM-DD)
const ymd = (offset = 0) => {
	const now = new Date();
	const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
	return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
// 날짜 칸(YYYY-MM-DD)을 그날 0시(브라우저 시간)의 ISO로. 까지는 offset 1로 다음 날 0시를 보낸다(서버가 lt라 그날 하루를 포함). 비우면 조건을 뺀다
const dayStart = (value: string, offset = 0) => {
	if (!value) return undefined;
	const [y, m, d] = value.split('-').map(Number);
	return new Date(y!, m! - 1, d! + offset).toISOString();
};

// 받은 웹훅 목록. 거부된 요청은 같은 화면의 탭(Hookdeck의 Requests와 같다). 행을 누르면 오른쪽에 상세.
// 열린 상세와 탭은 URL(?id=, ?view=rejected)에 둬 새로고침해도 유지된다
export function EventsPage() {
	const { current } = useProject();
	const [params, setParams] = useSearchParams();
	// 처음 열면 받은 시각을 오늘 포함 최근 7일로 채운다
	const [initialFrom] = useState(() => ymd(-6));
	const [initialTo] = useState(() => ymd());
	const [filter, setFilter] = useState<EventFilter>({ received_after: dayStart(initialFrom), received_before: dayStart(initialTo, 1) });
	const openId = params.get('id');
	const view = params.get('view') === 'rejected' ? 'rejected' : 'received';

	const projectId = current?.id ?? 0;
	const enabled = current !== null;
	// 한 쪽씩 본다. 한 쪽 건수는 창 높이에 맞추고, 필터·프로젝트·건수가 바뀌면 1쪽으로
	const { ref: tableRef, size } = usePageSize();
	const pager = useCursorPages(JSON.stringify([projectId, filter, size]));

	const sources = useQuery({ queryKey: ['sources', projectId], queryFn: () => listSources(projectId), enabled });
	const page = useQuery({
		queryKey: ['events', projectId, filter, size, pager.cursor ?? null],
		queryFn: () => listEvents(projectId, { ...filter, cursor: pager.cursor }, size ?? 0),
		enabled: enabled && size !== null,
		placeholderData: (previous) => previous,
	});
	// 총 건수는 1쪽 응답에만 있다. 앞 쪽을 그대로 보여 주는 동안(placeholder)의 값은 기억하지 않는다
	pager.remember(page.isPlaceholderData ? undefined : page.data);
	const rows = page.data?.data ?? [];
	const firstExpired = firstExpiredIndex(rows);
	const sourceName = (id: number | null) => (id === null ? '삭제된 소스' : (sources.data?.find((s) => s.id === id)?.name ?? `#${id}`));

	const changeFilter = (next: EventFilter) => setFilter(next);
	const open = (id: string | null) => {
		if (id === null) params.delete('id');
		else params.set('id', id);
		setParams(params, { replace: true });
	};
	const switchView = (next: string) => {
		params.delete('id');
		if (next === 'rejected') params.set('view', 'rejected');
		else params.delete('view');
		setParams(params, { replace: true });
	};
	const sourceOptions = sources.data?.map((s) => ({ value: s.id, label: s.name }));

	return (
		<div>
			<div className="flex items-center pt-3">
				<h1 className="text-[26px] font-medium tracking-tight">이벤트</h1>
			</div>
			<Tabs value={view} onValueChange={switchView} className="mt-3">
				<TabsList variant="line">
					<TabsTrigger value="received">받은 요청</TabsTrigger>
					<TabsTrigger value="rejected">거부된 요청</TabsTrigger>
				</TabsList>
			</Tabs>

			{view === 'rejected' && current && <RejectedTable projectId={projectId} sourceOptions={sourceOptions} sourceName={sourceName} />}
			{view === 'received' && (
				<>
					<div className="mt-5 flex flex-wrap items-center gap-2">
						<SourceSelect options={sourceOptions} value={filter.source_id} loading={sources.isPending && enabled} onChange={(source_id) => changeFilter({ ...filter, source_id })} />
						<Input type="date" aria-label="받은 날짜 부터" className="w-40" defaultValue={initialFrom} onChange={(e) => changeFilter({ ...filter, received_after: dayStart(e.target.value) })} />
						<span className="text-muted-foreground">~</span>
						<Input type="date" aria-label="받은 날짜 까지" className="w-40" defaultValue={initialTo} onChange={(e) => changeFilter({ ...filter, received_before: dayStart(e.target.value, 1) })} />
						{pager.total !== null && <span className="ml-auto text-[13px] text-muted-foreground">총 {pager.total.toLocaleString()}건</span>}
					</div>

					<div ref={tableRef} className="mt-3 rounded-lg bg-card">
						<Table className="text-[13px]">
							<TableHeader>
								<TableRow className="hover:bg-transparent">
									<TableHead className="w-[140px]">받은 시각</TableHead>
									<TableHead className="w-[160px]">소스</TableHead>
									<TableHead>요청</TableHead>
									<TableHead className="w-[100px] text-right">크기</TableHead>
									<TableHead className="w-[80px]">서명</TableHead>
									<TableHead className="w-[100px]">ID</TableHead>
								</TableRow>
							</TableHeader>
							<TableBody>
								{rows.map((row: EventListItem, i) => (
									<Fragment key={row.id}>
										{i === firstExpired && <ExpiredDivider colSpan={6}>보관 기간이 지난 요청 · 상세를 열 수 없습니다</ExpiredDivider>}
										{/* 보존 기간이 지난 것은 본문·헤더를 볼 수 없어 상세를 열지 않는다 */}
										<TableRow className={row.expired ? 'h-[42px] text-muted-foreground hover:bg-transparent' : 'h-[42px] cursor-pointer'} onClick={row.expired ? undefined : () => open(row.id)}>
											<TableCell>
												<Time iso={row.received_at} />
											</TableCell>
											<TableCell>{sourceName(row.source_id)}</TableCell>
											<TableCell>
												<span className="font-semibold">{row.method}</span> {row.path || '/'}
												{row.query ? `?${row.query}` : ''}
											</TableCell>
											<TableCell className="text-right">{row.size.toLocaleString()} B</TableCell>
											<TableCell>{row.verified ? '확인' : '-'}</TableCell>
											<TableCell className="text-muted-foreground">{row.id}</TableCell>
										</TableRow>
									</Fragment>
								))}
								{rows.length === 0 && (
									<TableRow className="hover:bg-transparent">
										<TableCell colSpan={6} className="h-24 text-center text-muted-foreground">
											{!current ? '프로젝트를 먼저 만드세요.' : page.isPending ? '불러오는 중' : '받은 이벤트가 없습니다. 소스 주소로 웹훅을 보내 보세요.'}
										</TableCell>
									</TableRow>
								)}
							</TableBody>
						</Table>
					</div>
					{current && <Pager page={pager.page} size={size ?? 1} total={pager.total} nextCursor={page.data?.next_cursor ?? null} busy={page.isFetching} onPrev={pager.prev} onNext={pager.next} />}

					{openId && current && <EventSheet projectId={projectId} id={openId} sourceName={sourceName} onClose={() => open(null)} />}
				</>
			)}
		</div>
	);
}

// 소스 필터. null이 "모든 소스"다. 거부된 요청 탭도 같이 쓴다
export function SourceSelect({ options, value, loading, onChange }: { options: { value: number; label: string }[] | undefined; value: number | undefined; loading?: boolean; onChange: (id: number | undefined) => void }) {
	const items = [{ value: null, label: '모든 소스' }, ...(options ?? [])];
	return (
		<Select<number | null, false> items={items} value={value ?? null} disabled={loading} onValueChange={(next) => onChange(next ?? undefined)}>
			<SelectTrigger aria-label="소스" className="w-52">
				<SelectValue />
			</SelectTrigger>
			<SelectContent>
				{items.map((item) => (
					<SelectItem key={item.label} value={item.value}>
						{item.label}
					</SelectItem>
				))}
			</SelectContent>
		</Select>
	);
}
