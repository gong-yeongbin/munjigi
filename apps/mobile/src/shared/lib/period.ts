export type PeriodKind = 'today' | '7d' | '30d' | 'all';
export type Period = { received_after?: string; received_before?: string };

export const PERIODS: { kind: PeriodKind; label: string }[] = [
	{ kind: 'today', label: '오늘' },
	{ kind: '7d', label: '최근 7일' },
	{ kind: '30d', label: '최근 30일' },
	{ kind: 'all', label: '전체' },
];

const DAYS: Record<Exclude<PeriodKind, 'all'>, number> = { today: 1, '7d': 7, '30d': 30 };

// 기기 시간 기준 0시 경계. 웹 EventsPage와 같게 시작 날 0시 이상, 오늘 다음 날 0시 미만(서버가 lt)
export function period(kind: PeriodKind, now: Date): Period {
	if (kind === 'all') return {};
	const day = (offset: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset).toISOString();
	return { received_after: day(1 - DAYS[kind]), received_before: day(1) };
}
