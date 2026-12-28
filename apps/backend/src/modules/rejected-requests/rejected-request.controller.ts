import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Authenticated } from '@/common/auth/decorators';
import { ProjectParamDto } from '@/modules/projects/dto/get-project.dto';
import { ListRejectedRequestsQueryDto, RejectedRequestPageDto } from './dto/rejected-request.dto';
import { RejectedRequestService } from './rejected-request.service';

// 인그레스가 거부한 요청을 본다. "왜 웹훅이 안 들어오는지" 확인하는 용도다. 읽기 전용이다
@ApiTags('rejected-requests')
@Controller('projects/:projectId/rejected-requests')
export class RejectedRequestController {
	constructor(private readonly rejections: RejectedRequestService) {}

	@Authenticated()
	@Get()
	@ApiOperation({ summary: '거부된 요청 목록을 조회한다. source_id·reason으로 거를 수 있다. 소스당 분당 10건까지만 기록된다. 보존 기간이 지난 것은 expired로 헤더를 비워 준다' })
	@ApiResponse({ status: 200, type: RejectedRequestPageDto })
	list(@Param() { projectId }: ProjectParamDto, @Query() query: ListRejectedRequestsQueryDto): Promise<RejectedRequestPageDto> {
		return this.rejections.list(projectId, query);
	}
}
