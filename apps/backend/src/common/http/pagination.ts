import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';

// 목록 쿼리 공통. 정렬은 id DESC 고정이라 cursor보다 작은 id부터 limit개. 근거는 context-notes.md "API 형식".
export class ListQueryDto {
	@ApiPropertyOptional({ description: '이전 응답의 next_cursor', example: '42' })
	@IsOptional()
	@Type(() => Number)
	@IsInt()
	@Min(1)
	cursor?: number;

	@ApiPropertyOptional({ description: '페이지 크기', default: 50, minimum: 1, maximum: 200 })
	@Type(() => Number)
	@IsInt()
	@Min(1)
	@Max(200)
	limit: number = 50;
}

export type Page<T> = { data: T[]; next_cursor: string | null };
// 이벤트·거부 기록·전달 목록만. 첫 쪽(cursor 없음)에만 같은 필터로 센 전체 건수를 싣고, 다음 쪽은 세지 않아 null
export type CountedPage<T> = Page<T> & { total: number | null };

// 저장소는 limit + 1개를 읽어 넘긴다. 한 개가 더 있으면 다음 페이지가 있다는 뜻이다.
// cursorOf는 정렬 키. 보통 id
export function toPage<T>(rows: T[], limit: number, cursorOf: (row: T) => number | bigint): Page<T> {
	const last = rows.length > limit ? rows[limit - 1] : undefined;
	if (last === undefined) return { data: rows, next_cursor: null };
	return { data: rows.slice(0, limit), next_cursor: String(cursorOf(last)) };
}
