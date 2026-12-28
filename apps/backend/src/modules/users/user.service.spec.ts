import { ConflictException, NotFoundException } from '@nestjs/common';
import type { user } from '@prisma/client';
import type { DeleteAccountResult, UserRepository } from './ports/user.repository';
import { UserService } from './user.service';

const USER: user = {
	id: 7,
	email: 'a@example.com',
	name: 'A',
	avatar_url: null,
	plan: 'free',
	is_admin: false,
	created_at: new Date('2026-09-30T00:00:00Z'),
	updated_at: new Date('2026-09-30T00:00:00Z'),
};

// port를 in-memory fake로 둔다. 근거는 context-notes.md "계층별 테스트".
// subscribed에 든 user는 구독 중이라 지우지 않는다
class FakeUsers implements UserRepository {
	rows = new Map<number, user>([[USER.id, USER]]);
	subscribed = new Set<number>();

	findById(id: number): Promise<user | null> {
		return Promise.resolve(this.rows.get(id) ?? null);
	}

	deleteAccount(id: number): Promise<DeleteAccountResult> {
		if (!this.rows.has(id)) return Promise.resolve('not_found');
		if (this.subscribed.has(id)) return Promise.resolve('subscribed');
		this.rows.delete(id);
		return Promise.resolve('deleted');
	}
}

describe('UserService.getMe', () => {
	it('user 행을 그대로 돌려준다', async () => {
		expect(await new UserService(new FakeUsers()).getMe(7)).toEqual(USER);
	});

	it('토큰은 유효한데 user 행이 없으면 404 user_not_found', async () => {
		const error = await new UserService(new FakeUsers()).getMe(8).catch((e: unknown) => e);
		expect(error).toBeInstanceOf(NotFoundException);
		expect((error as NotFoundException).getResponse()).toMatchObject({ code: 'user_not_found' });
	});
});

describe('UserService.deleteMe', () => {
	it('계정을 지운다. 지운 뒤에는 getMe가 404', async () => {
		const users = new FakeUsers();
		const service = new UserService(users);
		await service.deleteMe(7);
		expect(users.rows.has(7)).toBe(false);
		await expect(service.getMe(7)).rejects.toThrow(NotFoundException);
	});

	it('이미 없는 user는 404 user_not_found', async () => {
		const error = await new UserService(new FakeUsers()).deleteMe(8).catch((e: unknown) => e);
		expect(error).toBeInstanceOf(NotFoundException);
		expect((error as NotFoundException).getResponse()).toMatchObject({ code: 'user_not_found' });
	});

	it('구독 중이면 409 subscription_conflict이고 지우지 않는다', async () => {
		const users = new FakeUsers();
		users.subscribed.add(7);
		const error = await new UserService(users).deleteMe(7).catch((e: unknown) => e);
		expect(error).toBeInstanceOf(ConflictException);
		expect((error as ConflictException).getResponse()).toMatchObject({ code: 'subscription_conflict' });
		expect(users.rows.has(7)).toBe(true);
	});
});
