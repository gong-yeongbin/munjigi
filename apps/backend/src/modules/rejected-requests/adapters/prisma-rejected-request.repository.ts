import { Injectable } from '@nestjs/common';
import type { rejected_request } from '@prisma/client';
import { PrismaService } from '@/infra/prisma/prisma.service';
import type { RejectedRequestFilter, RejectedRequestRepository } from '../ports/rejected-request.repository';

// 목록과 건수가 같은 조건을 쓴다
const where = (projectId: number, filter: RejectedRequestFilter) => ({ project_id: projectId, source_id: filter.source_id, reason: filter.reason });

@Injectable()
export class PrismaRejectedRequestRepository implements RejectedRequestRepository {
	constructor(private readonly prisma: PrismaService) {}

	list(projectId: number, filter: RejectedRequestFilter, cursor: bigint | null, take: number): Promise<rejected_request[]> {
		return this.prisma.rejected_request.findMany({
			where: { ...where(projectId, filter), ...(cursor === null ? {} : { id: { lt: cursor } }) },
			orderBy: { id: 'desc' },
			take,
		});
	}

	count(projectId: number, filter: RejectedRequestFilter): Promise<number> {
		return this.prisma.rejected_request.count({ where: where(projectId, filter) });
	}
}
