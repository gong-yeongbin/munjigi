import { TableCell, TableRow } from '@/components/ui/table';

// 보존 기간이 지난 행 앞에 한 번 넣는 구분선. 목록이 id 내림차순이라 만료된 행은 아래쪽에 이어서 나온다
export function ExpiredDivider({ colSpan, children }: { colSpan: number; children: string }) {
	return (
		<TableRow className="hover:bg-transparent">
			<TableCell colSpan={colSpan} className="py-1.5 text-center text-xs text-muted-foreground">
				{children}
			</TableCell>
		</TableRow>
	);
}

// 첫 만료 행의 위치. 없으면 -1
export const firstExpiredIndex = (rows: readonly { expired: boolean }[]): number => rows.findIndex((r) => r.expired);
