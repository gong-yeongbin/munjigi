import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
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

	// headers를 복호화해 준다. 복호화 실패는 던진다(500)
	async list(projectId: number, filter: RejectedRequestFilter, cursor: bigint | null, take: number): Promise<RejectedRequestRow[]> {
		const rows = await this.prisma.rejected_request.findMany({
			where: { ...where(projectId, filter), ...(cursor === null ? {} : { id: { lt: cursor } }) },
			orderBy: { id: 'desc' },
			take,
		});
		return rows.map((row) => ({ ...row, headers: decryptJson<Prisma.JsonValue>(this.cipher, row.headers) }));
	}

	count(projectId: number, filter: RejectedRequestFilter): Promise<number> {
		return this.prisma.rejected_request.count({ where: where(projectId, filter) });
	}
}
