import { Injectable } from '@nestjs/common';
import type { user } from '@prisma/client';
import { PrismaService } from '@/infra/prisma/prisma.service';
import type { DeleteAccountResult, UserRepository } from '../ports/user.repository';

@Injectable()
export class PrismaUserRepository implements UserRepository {
	constructor(private readonly prisma: PrismaService) {}

	findById(id: number): Promise<user | null> {
		return this.prisma.user.findUnique({ where: { id } });
	}

	// user를 참조하는 FK에 cascade가 없어 자식부터 지운다. project 아래는 스키마의 cascade로 같이 지워진다.
	// user 행을 먼저 잠가 같은 user의 project 생성(같은 행 FOR UPDATE)과 엇갈리지 않게 한다
	deleteAccount(id: number): Promise<DeleteAccountResult> {
		return this.prisma.$transaction(async (tx) => {
			const locked = await tx.$queryRaw<{ id: number }[]>`SELECT id FROM "user" WHERE id = ${id} FOR UPDATE`;
			if (locked.length === 0) return 'not_found';
			if (await tx.subscription.findUnique({ where: { user_id: id }, select: { id: true } })) return 'subscribed';
			await tx.project.deleteMany({ where: { user_id: id } });
			await tx.usage_period.deleteMany({ where: { user_id: id } });
			await tx.user_identity.deleteMany({ where: { user_id: id } });
			await tx.user.delete({ where: { id } });
			return 'deleted';
		});
	}
}
