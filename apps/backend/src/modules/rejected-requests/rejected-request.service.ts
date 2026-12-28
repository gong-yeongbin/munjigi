import { Inject, Injectable } from '@nestjs/common';
import { type CountedPage, type ListQueryDto, toPage } from '@/common/http/pagination';
import { retentionCutoff } from '@/common/plan-limits';
import { REJECTED_REQUEST_REPOSITORY, type RejectedRequestFilter, type RejectedRequestRepository, type RejectedRequestRow } from './ports/rejected-request.repository';

@Injectable()
export class RejectedRequestService {
	constructor(@Inject(REJECTED_REQUEST_REPOSITORY) private readonly rejections: RejectedRequestRepository) {}

	// 보존 기간이 지난 것도 목록에는 남기되 헤더는 비워 expired로 준다(ADR 0013)
	async list(projectId: number, query: ListQueryDto & RejectedRequestFilter, now = new Date()): Promise<CountedPage<RejectedRequestRow>> {
		const filter = { source_id: query.source_id, reason: query.reason };
		const cursor = query.cursor === undefined ? null : BigInt(query.cursor);
		const expiredBefore = retentionCutoff(await this.rejections.findPlan(projectId), now);
		const page = toPage(await this.rejections.list(projectId, filter, cursor, query.limit + 1, expiredBefore), query.limit, (r) => r.id);
		// 총 건수는 첫 쪽에서만 센다
		return { ...page, total: cursor === null ? await this.rejections.count(projectId, filter) : null };
	}
}
