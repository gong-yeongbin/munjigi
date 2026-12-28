import type { user } from '@prisma/client';

// 탈퇴 결과. 구독(subscription 행)이 있으면 지우지 않는다(결제 기록 보관은 결제 기능을 만들 때 정한다)
export type DeleteAccountResult = 'deleted' | 'not_found' | 'subscribed';

export interface UserRepository {
	// 없으면 null
	findById(id: number): Promise<user | null>;
	// user와 그 아래 전부(project와 그 아래 소스·목적지·이벤트·전달, usage_period, user_identity)를 한 트랜잭션에서 지운다
	deleteAccount(id: number): Promise<DeleteAccountResult>;
}

export const USER_REPOSITORY = Symbol('UserRepository');
