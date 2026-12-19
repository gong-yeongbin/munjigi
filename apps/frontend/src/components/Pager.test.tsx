import { act, render, renderHook, screen } from '@testing-library/react';
import { useEffect } from 'react';
import userEvent from '@testing-library/user-event';
import { Pager, useCursorPages, usePageSize } from './Pager';

const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;

describe('Pager', () => {
	it('M = max(ceil(total / 한 쪽 건수), 현재 쪽). 총 건수를 모르거나 0이면 현재 쪽', () => {
		const props = { size: 20, nextCursor: null, busy: false, onPrev: () => undefined, onNext: () => undefined };
		const { rerender } = render(<Pager page={1} total={48} {...props} />);
		expect(screen.getByText('1 / 3쪽')).toBeDefined();
		rerender(<Pager page={1} total={40} {...props} />);
		expect(screen.getByText('1 / 2쪽')).toBeDefined();
		rerender(<Pager page={3} total={20} {...props} />);
		expect(screen.getByText('3 / 3쪽')).toBeDefined();
		rerender(<Pager page={1} total={0} {...props} />);
		expect(screen.getByText('1 / 1쪽')).toBeDefined();
		rerender(<Pager page={1} total={null} {...props} />);
		expect(screen.getByText('1 / 1쪽')).toBeDefined();
		// 한 쪽 건수가 바뀌면 M도 그 건수로 센다
		rerender(<Pager page={1} total={48} {...props} size={10} />);
		expect(screen.getByText('1 / 5쪽')).toBeDefined();
	});

	it('1쪽이면 이전, 다음 커서가 없으면 다음, 받는 중이면 둘 다 비활성', () => {
		const props = { size: 20, total: 120, onPrev: () => undefined, onNext: () => undefined };
		const { rerender } = render(<Pager page={1} nextCursor="120" busy={false} {...props} />);
		expect(button('이전').disabled).toBe(true);
		expect(button('다음').disabled).toBe(false);
		rerender(<Pager page={2} nextCursor={null} busy={false} {...props} />);
		expect(button('이전').disabled).toBe(false);
		expect(button('다음').disabled).toBe(true);
		rerender(<Pager page={2} nextCursor="119" busy {...props} />);
		expect(button('이전').disabled).toBe(true);
		expect(button('다음').disabled).toBe(true);
	});

	it('누르면 다음 커서·이전을 알리고 맨 위로 스크롤한다', async () => {
		const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
		try {
			const onPrev = vi.fn();
			const onNext = vi.fn();
			render(<Pager page={2} size={20} total={120} nextCursor="119" busy={false} onPrev={onPrev} onNext={onNext} />);
			const u = userEvent.setup();
			await u.click(button('다음'));
			expect(onNext).toHaveBeenCalledWith('119');
			expect(scrollTo).toHaveBeenLastCalledWith(0, 0);
			await u.click(button('이전'));
			expect(onPrev).toHaveBeenCalledOnce();
			expect(scrollTo).toHaveBeenCalledTimes(2);
		} finally {
			scrollTo.mockRestore();
		}
	});
});

describe('usePageSize', () => {
	// 표 윗변이 top인 요소에 ref를 단다. 잰 값을 sizes에 쌓는다
	function Probe({ top, attach = true, sizes }: { top: number; attach?: boolean; sizes: (number | null)[] }) {
		const { ref, size } = usePageSize();
		useEffect(() => {
			sizes.push(size);
		}, [size, sizes]);
		return attach ? <div ref={(el) => ref(el && Object.assign(el, { getBoundingClientRect: () => ({ top }) as DOMRect }))} /> : null;
	}
	const last = (sizes: (number | null)[]) => sizes.at(-1);

	it('표 윗변부터 창 아래까지 42px 행이 몇 개 들어가는지 센다(머리 행·페이저·여백 117px 제외)', () => {
		window.innerHeight = 957;
		const sizes: (number | null)[] = [];
		render(<Probe top={100} sizes={sizes} />);
		// (957 - 100 - 117) / 42 = 17.6
		expect(last(sizes)).toBe(17);
	});

	it('요소를 달기 전에는 null', () => {
		const sizes: (number | null)[] = [];
		render(<Probe top={0} attach={false} sizes={sizes} />);
		expect(sizes).toEqual([null]);
	});

	it('최소 5건, 최대 200건', () => {
		const sizes: (number | null)[] = [];
		window.innerHeight = 200;
		const { unmount } = render(<Probe top={0} sizes={sizes} />);
		expect(last(sizes)).toBe(5);
		unmount();
		window.innerHeight = 100_000;
		render(<Probe top={0} sizes={sizes} />);
		expect(last(sizes)).toBe(200);
	});

	it('창 크기를 바꾸면 멈춘 뒤 0.2초에 다시 잰다', () => {
		vi.useFakeTimers();
		try {
			const sizes: (number | null)[] = [];
			const { unmount } = render(<Probe top={0} sizes={sizes} />);
			expect(last(sizes)).toBe(20);
			window.innerHeight = 600;
			act(() => window.dispatchEvent(new Event('resize')));
			act(() => vi.advanceTimersByTime(100));
			window.innerHeight = 537;
			act(() => window.dispatchEvent(new Event('resize')));
			act(() => vi.advanceTimersByTime(199));
			expect(last(sizes)).toBe(20);
			act(() => vi.advanceTimersByTime(1));
			// (537 - 117) / 42 = 10
			expect(last(sizes)).toBe(10);
			// 떼면 더 재지 않는다
			unmount();
			window.innerHeight = 957;
			window.dispatchEvent(new Event('resize'));
			vi.advanceTimersByTime(200);
			expect(last(sizes)).toBe(10);
		} finally {
			vi.useRealTimers();
		}
	});
});

describe('useCursorPages', () => {
	it('커서를 쌓고 빼며, resetKey가 바뀌면 1쪽으로. 총 건수는 null이 아닌 응답만 기억한다', () => {
		const { result, rerender } = renderHook(({ key }) => useCursorPages(key), { initialProps: { key: 'a' } });
		expect(result.current).toMatchObject({ cursor: undefined, page: 1, total: null });
		act(() => result.current.remember({ total: 120 }));
		act(() => result.current.next('120'));
		act(() => result.current.next('119'));
		expect(result.current).toMatchObject({ cursor: '119', page: 3, total: 120 });
		act(() => result.current.remember({ total: null }));
		act(() => result.current.remember(undefined));
		expect(result.current.total).toBe(120);
		act(() => result.current.prev());
		expect(result.current).toMatchObject({ cursor: '120', page: 2 });
		rerender({ key: 'b' });
		expect(result.current).toMatchObject({ cursor: undefined, page: 1, total: 120 });
	});
});
