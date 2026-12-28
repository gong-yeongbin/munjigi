import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { user } from '@prisma/client';
import { USER_REPOSITORY, type UserRepository } from './ports/user.repository';

const USER_NOT_FOUND = { code: 'user_not_found', message: '유저가 없습니다.' };

@Injectable()
export class UserService {
	constructor(@Inject(USER_REPOSITORY) private readonly users: UserRepository) {}

	async getMe(userId: number): Promise<user> {
		const found = await this.users.findById(userId);
		// 가드가 탈퇴한 user를 막지만, 가드를 지난 뒤 다른 요청이 탈퇴시킬 수 있다
		if (!found) throw new NotFoundException(USER_NOT_FOUND);
		return found;
	}

	// 탈퇴. 계정과 모든 데이터를 바로 지운다. 구독 중이면 409(해지 먼저)
	async deleteMe(userId: number): Promise<void> {
		const result = await this.users.deleteAccount(userId);
		if (result === 'not_found') throw new NotFoundException(USER_NOT_FOUND);
		if (result === 'subscribed') throw new ConflictException({ code: 'subscription_conflict', message: '구독을 먼저 해지하세요.' });
	}
}
