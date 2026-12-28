import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Authenticated } from '@/common/auth/decorators';
import { ProjectParamDto } from '@/modules/projects/dto/get-project.dto';
import { DeliveryService } from './delivery.service';
import { BulkRetryDto, BulkRetryResultDto, DeliveryDetailDto, DeliveryDto, DeliveryPageDto, DeliveryParamDto, ListDeliveriesQueryDto } from './dto/delivery.dto';

@ApiTags('deliveries')
@Controller('projects/:projectId/deliveries')
export class DeliveryController {
	constructor(private readonly deliveries: DeliveryService) {}

	@Authenticated()
	@Get()
	@ApiOperation({ summary: '전달 목록을 조회한다. status·destination_id·event_id로 거를 수 있다. 보존 기간이 지난 것은 expired로 표시한다' })
	@ApiResponse({ status: 200, type: DeliveryPageDto })
	list(@Param() { projectId }: ProjectParamDto, @Query() query: ListDeliveriesQueryDto): Promise<DeliveryPageDto> {
		return this.deliveries.list(projectId, query);
	}

	@Authenticated()
	@Post('retry')
	@HttpCode(200)
	@ApiOperation({ summary: '조건에 맞는 전달을 한꺼번에 다시 보낸다. 한 번에 최대 1,000건. 더 있으면 다시 부른다. held는 연결이 풀린 것만 돌린다. 보존 기간이 지난 것은 빠진다' })
	@ApiResponse({ status: 200, type: BulkRetryResultDto })
	@ApiResponse({ status: 400, description: 'validation_failed' })
	@ApiResponse({ status: 429, description: 'usage_exceeded — status가 held면 돌린 수만큼 사용량에 넣는다. free가 이번 달 포함량을 다 썼다' })
	bulkRetry(@Param() { projectId }: ProjectParamDto, @Body() body: BulkRetryDto): Promise<BulkRetryResultDto> {
		return this.deliveries.bulkRetry(projectId, body);
	}

	@Authenticated()
	@Get(':deliveryId')
	@ApiOperation({ summary: '전달과 그 시도 기록을 조회한다' })
	@ApiResponse({ status: 200, type: DeliveryDetailDto })
	@ApiResponse({ status: 404, description: 'delivery_not_found — 없거나 다른 프로젝트' })
	@ApiResponse({ status: 410, description: 'delivery_expired — 플랜 보존 기간이 지났다' })
	get(@Param() { projectId, deliveryId }: DeliveryParamDto): Promise<DeliveryDetailDto> {
		return this.deliveries.get(projectId, BigInt(deliveryId));
	}

	@Authenticated()
	@Post(':deliveryId/retry')
	@HttpCode(200)
	@ApiOperation({ summary: '이 전달을 지금 다시 보낸다. 시도 횟수는 이어진다. 성공한 것도 다시 보낼 수 있다' })
	@ApiResponse({ status: 200, type: DeliveryDto })
	@ApiResponse({ status: 404, description: 'delivery_not_found' })
	@ApiResponse({ status: 409, description: 'delivery_pending — 처리 중. delivery_held — 보류된 것인데 연결이 아직 일시 정지돼 있다' })
	@ApiResponse({ status: 410, description: 'delivery_expired — 플랜 보존 기간이 지났다' })
	@ApiResponse({ status: 429, description: 'usage_exceeded — 보류된 것을 보내면 사용량에 넣는다. free가 이번 달 포함량을 다 썼다' })
	retry(@Param() { projectId, deliveryId }: DeliveryParamDto): Promise<DeliveryDto> {
		return this.deliveries.retry(projectId, BigInt(deliveryId));
	}

	@Authenticated()
	@Post(':deliveryId/cancel')
	@HttpCode(200)
	@ApiOperation({ summary: '예정된 재시도를 멈추고 취소한다' })
	@ApiResponse({ status: 200, type: DeliveryDto })
	@ApiResponse({ status: 404, description: 'delivery_not_found' })
	@ApiResponse({ status: 409, description: 'delivery_closed — 이미 끝남' })
	cancel(@Param() { projectId, deliveryId }: DeliveryParamDto): Promise<DeliveryDto> {
		return this.deliveries.cancel(projectId, BigInt(deliveryId));
	}
}
