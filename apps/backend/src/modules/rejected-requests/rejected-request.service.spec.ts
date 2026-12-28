import type { Plan, RejectionReason } from '@prisma/client';
import type { RejectedRequestFilter, RejectedRequestRepository, RejectedRequestRow } from './ports/rejected-request.repository';
import { RejectedRequestService } from './rejected-request.service';

const PROJECT = 10;
const NOW = new Date('2026-10-07T03:00:00Z');
const RECEIVED = new Date('2026-10-06T00:00:00Z');

// port를 in-memory fake로 둔다. 근거는 context-notes.md "계층별 테스트".
class FakeRejections implements RejectedRequestRepository {
	rows: RejectedRequestRow[] = [];
	counted: [number, RejectedRequestFilter][] = [];

	add(project_id: number, source_id: number | null, reason: RejectionReason) {
		this.rows.push({ id: BigInt(this.rows.length + 1), project_id, source_id, reason, headers: {}, size: 1, received_at: RECEIVED, expired: false });
	}
	plan: Plan = 'pro';
	expiredBefore: Date | null = null;

	findPlan() {
		return Promise.resolve(this.plan);
	}
	// count도 이걸로 세므로 만료 기준은 service가 넘겼을 때만 기억한다
	list(projectId: number, filter: RejectedRequestFilter, cursor: bigint | null, take: number, expiredBefore?: Date) {
		if (expiredBefore) this.expiredBefore = expiredBefore;
		const before = expiredBefore ?? new Date(0);
		const rows = this.rows
			.filter((r) => r.project_id === projectId && (cursor === null || r.id < cursor))
			.filter((r) => (filter.source_id === undefined || r.source_id === filter.source_id) && (filter.reason === undefined || r.reason === filter.reason))
			.sort((a, b) => Number(b.id - a.id));
		return Promise.resolve(rows.slice(0, take).map((r) => ({ ...r, expired: r.received_at < before })));
	}
	async count(projectId: number, filter: RejectedRequestFilter) {
		this.counted.push([projectId, filter]);
		return (await this.list(projectId, filter, null, Infinity)).length;
	}
}

describe('RejectedRequestService', () => {
	let repo: FakeRejections;
	let service: RejectedRequestService;

	beforeEach(() => {
		repo = new FakeRejections();
		service = new RejectedRequestService(repo);
		repo.add(PROJECT, 7, 'signature_mismatch');
		repo.add(PROJECT, 7, 'no_connection');
		repo.add(PROJECT, 8, 'signature_mismatch');
		repo.add(PROJECT + 1, 9, 'signature_mismatch');
	});

	it('그 project의 것만 id 내림차순으로 준다. 커서는 문자열 id다', async () => {
		const first = await service.list(PROJECT, { limit: 2 }, NOW);
		expect(first.data.map((r) => r.id)).toEqual([3n, 2n]);
		expect(first.next_cursor).toBe('2');
		// 총 건수는 cursor 없는 첫 쪽에만 같은 필터로 센다
		expect(first.total).toBe(3);
		expect(repo.counted).toEqual([[PROJECT, { source_id: undefined, reason: undefined }]]);

		const second = await service.list(PROJECT, { limit: 2, cursor: 2 }, NOW);
		expect(second.data.map((r) => r.id)).toEqual([1n]);
		expect(second.next_cursor).toBeNull();
		expect(second.total).toBeNull();
		expect(repo.counted).toHaveLength(1);
	});

	it('플랜 보존일만큼 앞선 시각을 만료 기준으로 넘긴다(pro 7일, free 3일)', async () => {
		await service.list(PROJECT, { limit: 50 }, NOW);
		expect(repo.expiredBefore).toEqual(new Date('2026-09-30T03:00:00Z'));
		repo.plan = 'free';
		expect((await service.list(PROJECT, { limit: 50 }, new Date('2026-10-09T00:00:01Z'))).data.map((r) => r.expired)).toEqual([true, true, true]);
	});

	it('source_id·reason으로 거른다', async () => {
		expect((await service.list(PROJECT, { limit: 50, source_id: 7 }, NOW)).data.map((r) => r.id)).toEqual([2n, 1n]);
		expect((await service.list(PROJECT, { limit: 50, reason: 'signature_mismatch' }, NOW)).data.map((r) => r.id)).toEqual([3n, 1n]);
		expect((await service.list(PROJECT, { limit: 50, source_id: 7, reason: 'no_connection' }, NOW)).data.map((r) => r.id)).toEqual([2n]);
		expect((await service.list(PROJECT, { limit: 50, source_id: 9 }, NOW)).data).toEqual([]);
		expect((await service.list(PROJECT, { limit: 50, source_id: 7, reason: 'no_connection' }, NOW)).total).toBe(1);
		expect(repo.counted.at(-1)).toEqual([PROJECT, { source_id: 7, reason: 'no_connection' }]);
	});
});
