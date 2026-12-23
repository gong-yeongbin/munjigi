import * as clock from '@/components/clock';
import { period } from '@/components/events/period';
import { STATUS_LABEL } from '@/components/status';
import { formatTime, fromNow } from '@/components/time';
import { NOW } from '../test/events';

describe('시각 도구', () => {
	it('상대 시각은 now() 기준 ko, 절대 시각은 기기 시간', () => {
		const spy = jest.spyOn(clock, 'now').mockReturnValue(NOW);
		expect(fromNow('2026-03-10T02:55:00.000Z')).toBe('5분 전');
		expect(fromNow('2026-03-10T03:10:00.000Z')).toBe('10분 후');
		expect(formatTime('2026-03-10T02:55:00.000Z')).toBe('2026-03-10 11:55:00');
		spy.mockRestore();
	});

	it('now()는 지금 시각', () => {
		const before = Date.now();
		expect(clock.now().getTime()).toBeGreaterThanOrEqual(before);
	});
});

describe('전달 상태 이름', () => {
	it('여섯 상태의 한글', () => {
		expect(STATUS_LABEL).toEqual({ pending: '대기', succeeded: '성공', failed: '재시도 대기', dead: '실패', canceled: '취소', held: '보류' });
	});
});

describe('기간 계산', () => {
	it('오늘·최근 7일·최근 30일은 기기 시간 0시 경계, 전체는 조건 없음', () => {
		expect(period('today', NOW)).toEqual({ received_after: '2026-03-09T15:00:00.000Z', received_before: '2026-03-10T15:00:00.000Z' });
		expect(period('7d', NOW)).toEqual({ received_after: '2026-03-03T15:00:00.000Z', received_before: '2026-03-10T15:00:00.000Z' });
		expect(period('30d', NOW)).toEqual({ received_after: '2026-02-08T15:00:00.000Z', received_before: '2026-03-10T15:00:00.000Z' });
		expect(period('all', NOW)).toEqual({});
	});
});
