import { useQuery } from '@tanstack/react-query';
import { Fragment, useState } from 'react';
import { type RejectedFilter, type RejectedRequest, type RejectionReason, listRejected, REASON_LABEL } from '@/api/rejected';
import { ExpiredDivider, firstExpiredIndex } from '@/components/ExpiredDivider';
import { Pager, useCursorPages, usePageSize } from '@/components/Pager';
import { Time } from '@/components/Time';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { SourceSelect } from './EventsPage';

type Props = { projectId: number; sourceOptions: { value: number; label: string }[] | undefined; sourceName: (id: number | null) => string };

const REASONS = [{ value: null as RejectionReason | null, label: '모든 사유' }, ...Object.entries(REASON_LABEL).map(([value, label]) => ({ value: value as RejectionReason, label }))];

// 인그레스가 거부한 요청. "왜 안 들어오지" 확인용. 행의 "헤더"를 누르면 받은 헤더가 펼쳐진다
export function RejectedTable({ projectId, sourceOptions, sourceName }: Props) {
	const [filter, setFilter] = useState<RejectedFilter>({});
	const [expanded, setExpanded] = useState<string | null>(null);
	// 한 쪽씩 본다. 한 쪽 건수는 창 높이에 맞추고, 필터·프로젝트·건수가 바뀌면 1쪽으로
	const { ref: tableRef, size } = usePageSize();
	const pager = useCursorPages(JSON.stringify([projectId, filter, size]));
	const page = useQuery({
		queryKey: ['rejected', projectId, filter, size, pager.cursor ?? null],
		queryFn: () => listRejected(projectId, { ...filter, cursor: pager.cursor }, size ?? 0),
		enabled: size !== null,
		placeholderData: (previous) => previous,
	});
	// 총 건수는 1쪽 응답에만 있다. 앞 쪽을 그대로 보여 주는 동안(placeholder)의 값은 기억하지 않는다
	pager.remember(page.isPlaceholderData ? undefined : page.data);
	const rows = page.data?.data ?? [];
	const firstExpired = firstExpiredIndex(rows);
	const changeFilter = (next: RejectedFilter) => setFilter(next);

	return (
		<div>
			<div className="mt-5 flex flex-wrap items-center gap-2">
				<SourceSelect options={sourceOptions} value={filter.source_id} onChange={(source_id) => changeFilter({ ...filter, source_id })} />
				<Select<RejectionReason | null, false> items={REASONS} value={filter.reason ?? null} onValueChange={(reason) => changeFilter({ ...filter, reason: reason ?? undefined })}>
					<SelectTrigger aria-label="사유" className="w-44">
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						{REASONS.map((item) => (
							<SelectItem key={item.label} value={item.value}>
								{item.label}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
				{pager.total !== null && <span className="ml-auto text-[13px] text-muted-foreground">총 {pager.total.toLocaleString()}건</span>}
			</div>
			<div ref={tableRef} className="mt-3 rounded-lg bg-card">
				<Table className="text-[13px]">
					<TableHeader>
						<TableRow className="hover:bg-transparent">
							<TableHead className="w-[140px]">받은 시각</TableHead>
							<TableHead className="w-[160px]">소스</TableHead>
							<TableHead>사유</TableHead>
							<TableHead className="w-[100px] text-right">크기</TableHead>
							<TableHead className="w-[100px]">ID</TableHead>
							<TableHead className="w-[80px]" />
						</TableRow>
					</TableHeader>
					<TableBody>
						{rows.map((row: RejectedRequest, i) => (
							<Fragment key={row.id}>
								{i === firstExpired && <ExpiredDivider colSpan={6}>보관 기간이 지난 요청 · 헤더를 볼 수 없습니다</ExpiredDivider>}
								<TableRow className={row.expired ? 'h-[42px] text-muted-foreground' : 'h-[42px]'}>
									<TableCell>
										<Time iso={row.received_at} />
									</TableCell>
									<TableCell>{sourceName(row.source_id)}</TableCell>
									<TableCell className={row.expired ? undefined : 'text-destructive'}>{REASON_LABEL[row.reason]}</TableCell>
									<TableCell className="text-right">{row.size.toLocaleString()} B</TableCell>
									<TableCell className="text-muted-foreground">{row.id}</TableCell>
									<TableCell>
										{/* 보존 기간이 지난 것은 헤더가 없어 펼치지 않는다 */}
										{!row.expired && (
											<Button variant="ghost" size="xs" aria-expanded={expanded === row.id} onClick={() => setExpanded(expanded === row.id ? null : row.id)}>
												헤더
											</Button>
										)}
									</TableCell>
								</TableRow>
								{expanded === row.id && (
									<TableRow className="hover:bg-transparent">
										<TableCell colSpan={6} className="bg-muted/60">
											<pre className="break-all whitespace-pre-wrap">
												{Object.entries(row.headers)
													.map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : v}`)
													.join('\n') || '(헤더 없음)'}
											</pre>
										</TableCell>
									</TableRow>
								)}
							</Fragment>
						))}
						{rows.length === 0 && (
							<TableRow className="hover:bg-transparent">
								<TableCell colSpan={6} className="h-24 text-center text-muted-foreground">
									{page.isPending ? '불러오는 중' : '거부된 요청이 없습니다.'}
								</TableCell>
							</TableRow>
						)}
					</TableBody>
				</Table>
			</div>
			<Pager page={pager.page} size={size ?? 1} total={pager.total} nextCursor={page.data?.next_cursor ?? null} busy={page.isFetching} onPrev={pager.prev} onNext={pager.next} />
		</div>
	);
}
