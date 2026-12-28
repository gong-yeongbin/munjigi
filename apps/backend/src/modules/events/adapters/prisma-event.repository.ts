import { Injectable } from '@nestjs/common';
import type { event, Plan, Prisma } from '@prisma/client';
import { CipherService } from '@/infra/cipher/cipher.service';
import { decryptEventContent, decryptText, encryptEventContent } from '@/infra/cipher/encrypted-column';
import { PrismaService } from '@/infra/prisma/prisma.service';
import type { EventDetail, EventFilter, EventListRow, EventRepository, EventRow, NewReplay, ReplaySource } from '../ports/event.repository';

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

	// 보존 기간이 지난 것은 목록에서 요청 줄(path·query)만 복호화하고 source_ip·headers는 복호화하지 않고 비운다
	async list(projectId: number, filter: EventFilter, cursor: bigint | null, take: number, expiredBefore: Date): Promise<EventListRow[]> {
		const rows = await this.prisma.event.findMany({
			where: { ...where(projectId, filter), ...(cursor === null ? {} : { id: { lt: cursor } }) },
			omit: WITHOUT_BODY,
			orderBy: { id: 'desc' },
			take,
		});
		return rows.map((row) => (row.received_at < expiredBefore ? { ...row, path: decryptText(this.cipher, row.path), query: decryptText(this.cipher, row.query), source_ip: null, headers: {}, expired: true } : { ...this.toRow(row), expired: false }));
	}

	count(projectId: number, filter: EventFilter): Promise<number> {
		return this.prisma.event.count({ where: where(projectId, filter) });
	}

	async findPlan(projectId: number): Promise<Plan> {
		const { user } = await this.prisma.project.findUniqueOrThrow({ where: { id: projectId }, select: { user: { select: { plan: true } } } });
		return user.plan;
	}

	async find(projectId: number, id: bigint): Promise<EventDetail | null> {
		const row = await this.prisma.event.findFirst({ where: { id, project_id: projectId }, omit: WITHOUT_BODY, include: { deliveries: { orderBy: { id: 'asc' } } } });
		return row && this.toRow(row);
	}

	async findBody(projectId: number, id: bigint): Promise<{ body: Buffer; content_type: string | null; received_at: Date } | null> {
		const row = await this.prisma.event.findFirst({ where: { id, project_id: projectId }, select: { body: true, content_type: true, received_at: true } });
		return row && { body: this.cipher.decryptBytes(row.body), content_type: row.content_type, received_at: row.received_at };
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
