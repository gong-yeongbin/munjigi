import { Injectable } from '@nestjs/common';
import type { event, Prisma } from '@prisma/client';
import { CipherService } from '@/infra/cipher/cipher.service';
import { decryptEventContent, encryptEventContent } from '@/infra/cipher/encrypted-column';
import { PrismaService } from '@/infra/prisma/prisma.service';
import type { EventDetail, EventFilter, EventRepository, EventRow, NewReplay, ReplaySource } from '../ports/event.repository';

// 본문은 목록·상세에 넣지 않는다
const WITHOUT_BODY = { body: true } as const;

// 목록과 건수가 같은 조건을 쓴다
const where = (projectId: number, filter: EventFilter) => ({
	project_id: projectId,
	source_id: filter.source_id,
	received_at: { gte: filter.received_after, lt: filter.received_before },
});

@Injectable()
export class PrismaEventRepository implements EventRepository {
	constructor(
		private readonly prisma: PrismaService,
		private readonly cipher: CipherService,
	) {}

	// 받은 내용(path·query·source_ip·headers)을 복호화해 같은 이름의 평문 필드로 바꾼다. 복호화 실패는 던진다(500)
	private toRow<T extends Omit<event, 'body'>>(row: T) {
		return { ...row, ...decryptEventContent<Prisma.JsonValue>(this.cipher, row) };
	}

	async list(projectId: number, filter: EventFilter, cursor: bigint | null, take: number): Promise<EventRow[]> {
		const rows = await this.prisma.event.findMany({
			where: { ...where(projectId, filter), ...(cursor === null ? {} : { id: { lt: cursor } }) },
			omit: WITHOUT_BODY,
			orderBy: { id: 'desc' },
			take,
		});
		return rows.map((row) => this.toRow(row));
	}

	count(projectId: number, filter: EventFilter): Promise<number> {
		return this.prisma.event.count({ where: where(projectId, filter) });
	}

	async find(projectId: number, id: bigint): Promise<EventDetail | null> {
		const row = await this.prisma.event.findFirst({ where: { id, project_id: projectId }, omit: WITHOUT_BODY, include: { deliveries: { orderBy: { id: 'asc' } } } });
		return row && this.toRow(row);
	}

	async findBody(projectId: number, id: bigint): Promise<{ body: Buffer; content_type: string | null } | null> {
		const row = await this.prisma.event.findFirst({ where: { id, project_id: projectId }, select: { body: true, content_type: true } });
		return row && { body: this.cipher.decryptBytes(row.body), content_type: row.content_type };
	}

	async findForReplay(projectId: number, id: bigint): Promise<ReplaySource | null> {
		const row = await this.prisma.event.findFirst({
			where: { id, project_id: projectId },
			include: {
				source: { select: { id: true, connections: { select: { id: true, destination_id: true, paused_at: true } } } },
				project: { select: { suspended_at: true, user: { select: { id: true, plan: true } } } },
			},
		});
		if (!row) return null;
		const { source, project, body, ...event } = row;
		return {
			event: { ...this.toRow(event), body: this.cipher.decryptBytes(body) },
			source: source && { id: source.id, connections: source.connections.map((c) => ({ id: c.id, destination_id: c.destination_id, paused: c.paused_at !== null })) },
			project: { user_id: project.user.id, plan: project.user.plan, suspended: project.suspended_at !== null },
		};
	}

	storeReplay(replay: NewReplay): Promise<{ event: EventRow; delivery_ids: bigint[] }> {
		const { connections, path, query, source_ip, headers, body, ...columns } = replay;
		// 인그레스와 같이 받은 내용은 암호화해 넣는다
		const content = encryptEventContent(this.cipher, { path, query, source_ip, headers, body });
		return this.prisma.$transaction(async (tx) => {
			const created = this.toRow(await tx.event.create({ data: { ...columns, ...content, size: body.length }, omit: WITHOUT_BODY }));
			const deliveries = await tx.delivery.createManyAndReturn({
				data: connections.map((connection) => ({ event_id: created.id, destination_id: connection.destination_id, connection_id: connection.id })),
				select: { id: true },
			});
			return { event: created, delivery_ids: deliveries.map((delivery) => delivery.id) };
		});
	}
}
