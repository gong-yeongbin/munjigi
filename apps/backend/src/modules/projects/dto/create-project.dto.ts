import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { Trim } from '@/common/http/trim';

export class CreateProjectDto {
	@ApiProperty({ description: '프로젝트 이름', maxLength: 100, example: 'shop' })
	@Trim()
	@IsString()
	@IsNotEmpty()
	@MaxLength(100)
	name: string;
}

export class UpdateProjectDto {
	@ApiPropertyOptional({ description: '프로젝트 이름', maxLength: 100, example: 'shop-prod' })
	@IsOptional()
	@Trim()
	@IsString()
	@IsNotEmpty()
	@MaxLength(100)
	name?: string;
}
