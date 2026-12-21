import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { CipherService } from '@/infra/cipher/cipher.service';
import { encryptEventContent, encryptJson } from '@/infra/cipher/encrypted-column';
import { PrismaService } from '@/infra/prisma/prisma.service';
import { signatureConfigSchema } from '@/modules/sources/domain/signature-config';
import type { IngressRepository, IngressSource, NewEvent, Rejection, StoredEvent } from '../ports/ingress.repository';

// (source_id, idempotency_key) 유니크
const isDuplicate = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002';

@Injectable()
export class PrismaIngressRepository implements IngressRepository {
	constructor(
		private readonly prisma: PrismaService,
		private readonly cipher: CipherService,
	) {}

	async findSourceBySlug(slug: string): Promise<IngressSource | null> {
		const row = await this.prisma.source.findUnique({
			where: { slug },
			select: {
				id: true,
				project_id: true,
				signing_secret_enc: true,
				signature_config: true,
				project: { select: { suspended_at: true, user: { select: { id: true, plan: true } } } },
				connections: { select: { id: true, destination_id: true, paused_at: true } },
			},
		});
		if (!row) return null;
		return {
			id: row.id,
			project_id: row.project_id,
			user_id: row.project.user.id,
			plan: row.project.user.plan,
			suspended: row.project.suspended_at !== null,
			signing_secret: row.signing_secret_enc === null ? null : this.cipher.decrypt(row.signing_secret_enc),
			signature_config: row.signature_config === null ? null : signatureConfigSchema.parse(row.signature_config),
			connections: row.connections.map((c) => ({ id: c.id, destination_id: c.destination_id, paused: c.paused_at !== null })),
		};
	}

	async storeEvent(event: NewEvent): Promise<StoredEvent> {
		const { connections, held, path, query, source_ip, headers, body, ...columns } = event;
		const status = held ? 'held' : 'pending';
		// 받은 내용은 암호화해 넣는다. 멱등 키는 service가 저장 전 평문으로 계산해 넘긴 값이다
		const content = encryptEventContent(this.cipher, { path, query, source_ip, headers, body });
		try {
			return await this.prisma.$transaction(async (tx) => {
				const created = await tx.event.create({ data: { ...columns, ...content, size: body.length }, select: { id: true } });
				const deliveries = await tx.delivery.createManyAndReturn({
					data: connections.map((connection) => ({ event_id: created.id, destination_id: connection.destination_id, connection_id: connection.id, status })),
					select: { id: true },
				});
				return { event_id: created.id, delivery_ids: deliveries.map((delivery) => delivery.id), duplicate: false };
			});
		} catch (e) {
			if (!isDuplicate(e)) throw e;
			// 같은 웹훅이 다시 왔다. 새로 만들지 않고 처음 저장한 것을 가리킨다
			const existing = await this.prisma.event.findFirstOrThrow({
				where: { source_id: event.source_id, idempotency_key: event.idempotency_key },
				select: { id: true },
			});
			return { event_id: existing.id, delivery_ids: [], duplicate: true };
		}
	}

	async recordRejection({ headers, ...rejection }: Rejection): Promise<void> {
		await this.prisma.rejected_request.create({ data: { ...rejection, headers: encryptJson(this.cipher, headers) } });
	}
}
