export interface ProjectAccessRepository {
	// project가 그 user의 것이면 true. 없는 project도 false(가드가 404로 바꾼다)
	isOwner(projectId: number, userId: number): Promise<boolean>;
	// user 행이 있으면 true. JWT는 서명만 보므로 탈퇴한 user의 토큰도 만료 전까지 서명이 맞는다
	userExists(userId: number): Promise<boolean>;
}

export const PROJECT_ACCESS_REPOSITORY = Symbol('ProjectAccessRepository');
