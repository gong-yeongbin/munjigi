import { Injectable } from '@nestjs/common';
import type { Plan, Prisma } from '@prisma/client';
import { CipherService } from '@/infra/cipher/cipher.service';
import { decryptJson } from '@/infra/cipher/encrypted-column';
import { PrismaService } from '@/infra/prisma/prisma.service';
import type { RejectedRequestFilter, RejectedRequestRepository, RejectedRequestRow } from '../ports/rejected-request.repository';

// 목록과 건수가 같은 조건을 쓴다
const where = (projectId: number, filter: RejectedRequestFilter) => ({ project_id: projectId, source_id: filter.source_id, reason: filter.reason });

@Injectable()
export class PrismaRejectedRequestRepository implements RejectedRequestRepository {
	constructor(
		private readonly prisma: PrismaService,
		private readonly cipher: CipherService,
	) {}

	// headers를 복호화해 준다. 복호화 실패는 던진다(500). 보존 기간이 지난 것은 복호화하지 않고 {}로 비운다
	async list(projectId: number, filter: RejectedRequestFilter, cursor: bigint | null, take: number, expiredBefore: Date): Promise<RejectedRequestRow[]> {
		const rows = await this.prisma.rejected_request.findMany({
			where: { ...where(projectId, filter), ...(cursor === null ? {} : { id: { lt: cursor } }) },
			orderBy: { id: 'desc' },
			take,
		});
		return rows.map((row) => (row.received_at < expiredBefore ? { ...row, headers: {}, expired: true } : { ...row, headers: decryptJson<Prisma.JsonValue>(this.cipher, row.headers), expired: false }));
	}

	count(projectId: number, filter: RejectedRequestFilter): Promise<number> {
		return this.prisma.rejected_request.count({ where: where(projectId, filter) });
	}

	async findPlan(projectId: number): Promise<Plan> {
		const { user } = await this.prisma.project.findUniqueOrThrow({ where: { id: projectId }, select: { user: { select: { plan: true } } } });
		return user.plan;
	}
}
