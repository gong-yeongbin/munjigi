import { useLayoutEffect, useState } from 'react';
import { Button } from '@/components/ui/button';

// 대시보드 표 행 높이와, 표 윗변 아래에서 행이 아닌 높이(머리 행 41 + 페이저 mt-4·버튼 44 + 본문 아래 여백 pb-8 32)
const ROW = 42;
const BELOW = 117;
// 백엔드 limit은 1~200
const MIN_SIZE = 5;
const MAX_SIZE = 200;

// 한 쪽 건수를 창 높이에 맞춘다. 표를 감싼 요소에 ref를 달면 그 윗변부터 창 아래까지 들어가는 행 수를 센다(화면이 스크롤되지 않게).
// 재기 전에는 null이라 목록을 요청하지 않는다. 창 크기를 바꾸면 멈춘 뒤 0.2초에 다시 잰다
export function usePageSize() {
	const [element, setElement] = useState<HTMLElement | null>(null);
	const [size, setSize] = useState<number | null>(null);
	useLayoutEffect(() => {
		if (!element) return;
		const measure = () => {
			const top = element.getBoundingClientRect().top + window.scrollY;
			setSize(Math.min(MAX_SIZE, Math.max(MIN_SIZE, Math.floor((window.innerHeight - top - BELOW) / ROW))));
		};
		measure();
		let timer: ReturnType<typeof setTimeout> | undefined;
		const onResize = () => {
			clearTimeout(timer);
			timer = setTimeout(measure, 200);
		};
		window.addEventListener('resize', onResize);
		return () => {
			clearTimeout(timer);
			window.removeEventListener('resize', onResize);
		};
	}, [element]);
	return { ref: setElement, size };
}

// 커서로 한 쪽씩 넘기는 상태. 앞 쪽 커서를 쌓아 두고 이전은 하나 뺀다(백엔드는 다음 커서만 준다).
// resetKey(필터·프로젝트·한 쪽 건수)가 바뀌면 1쪽으로 돌아간다. 총 건수는 1쪽 응답에만 오므로 마지막 값을 기억한다
export function useCursorPages(resetKey: string) {
	const [state, setState] = useState<{ key: string; cursors: string[]; total: number | null }>({ key: resetKey, cursors: [], total: null });
	if (state.key !== resetKey) setState({ ...state, key: resetKey, cursors: [] });
	const cursors = state.key === resetKey ? state.cursors : [];
	return {
		cursor: cursors.at(-1),
		page: cursors.length + 1,
		total: state.total,
		// 렌더 중에 부른다. 다음 쪽 응답은 total이 null이라 건드리지 않는다
		remember: (data: { total: number | null } | undefined) => {
			if (data && data.total !== null && data.total !== state.total) setState((s) => ({ ...s, total: data.total }));
		},
		next: (cursor: string) => setState((s) => ({ ...s, cursors: [...s.cursors, cursor] })),
		prev: () => setState((s) => ({ ...s, cursors: s.cursors.slice(0, -1) })),
	};
}

type Props = { page: number; size: number; total: number | null; nextCursor: string | null; busy: boolean; onPrev: () => void; onNext: (cursor: string) => void };

// 표 아래 `이전 · N / M쪽 · 다음`. M은 총 건수를 한 쪽 건수(size)로 나눈 값. 총 건수를 모르면(1쪽을 받기 전) 현재 쪽이다
export function Pager({ page, size, total, nextCursor, busy, onPrev, onNext }: Props) {
	const last = Math.max(Math.ceil((total ?? 0) / size), page);
	const move = (go: () => void) => {
		go();
		window.scrollTo(0, 0);
	};
	return (
		<div className="mt-4 flex items-center justify-center gap-3 text-[13px]">
			<Button variant="outline" size="sm" disabled={busy || page === 1} onClick={() => move(onPrev)}>
				이전
			</Button>
			<span className="text-muted-foreground tabular-nums">
				{page} / {last}쪽
			</span>
			<Button variant="outline" size="sm" disabled={busy || nextCursor === null} onClick={() => nextCursor !== null && move(() => onNext(nextCursor))}>
				다음
			</Button>
		</div>
	);
}
