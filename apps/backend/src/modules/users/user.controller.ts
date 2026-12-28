import { Controller, Delete, Get, HttpCode } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Actor, Authenticated } from '@/common/auth/decorators';
import { MeDto } from './dto/get-me.dto';
import { UserService } from './user.service';

@ApiTags('users')
@Controller('users')
export class UserController {
	constructor(private readonly users: UserService) {}

	@Authenticated()
	@Get('me')
	@ApiOperation({ summary: '로그인한 내 정보를 조회한다' })
	@ApiResponse({ status: 200, type: MeDto })
	@ApiResponse({ status: 401, description: 'unauthenticated — 토큰이 없거나 만료됨, 탈퇴한 계정' })
	@ApiResponse({ status: 404, description: 'user_not_found' })
	me(@Actor() actor: Actor): Promise<MeDto> {
		return this.users.getMe(actor.user_id);
	}

	@Authenticated()
	@Delete('me')
	@HttpCode(204)
	@ApiOperation({ summary: '탈퇴한다. 계정과 모든 프로젝트·기록을 바로 지운다' })
	@ApiResponse({ status: 204, description: '지웠다' })
	@ApiResponse({ status: 401, description: 'unauthenticated — 토큰이 없거나 만료됨, 탈퇴한 계정' })
	@ApiResponse({ status: 404, description: 'user_not_found' })
	@ApiResponse({ status: 409, description: 'subscription_conflict — 구독 중이라 해지 먼저' })
	deleteMe(@Actor() actor: Actor): Promise<void> {
		return this.users.deleteMe(actor.user_id);
	}
}
