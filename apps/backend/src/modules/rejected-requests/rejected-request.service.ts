import { Inject, Injectable } from '@nestjs/common';
import { type CountedPage, type ListQueryDto, toPage } from '@/common/http/pagination';
import { REJECTED_REQUEST_REPOSITORY, type RejectedRequestFilter, type RejectedRequestRepository, type RejectedRequestRow } from './ports/rejected-request.repository';

@Injectable()
export class RejectedRequestService {
	constructor(@Inject(REJECTED_REQUEST_REPOSITORY) private readonly rejections: RejectedRequestRepository) {}

	async list(projectId: number, query: ListQueryDto & RejectedRequestFilter): Promise<CountedPage<RejectedRequestRow>> {
		const filter = { source_id: query.source_id, reason: query.reason };
		const cursor = query.cursor === undefined ? null : BigInt(query.cursor);
		const page = toPage(await this.rejections.list(projectId, filter, cursor, query.limit + 1), query.limit, (r) => r.id);
		// 총 건수는 첫 쪽에서만 센다
		return { ...page, total: cursor === null ? await this.rejections.count(projectId, filter) : null };
	}
}
