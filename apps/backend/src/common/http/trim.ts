import { Transform } from 'class-transformer';

// 문자열 필드의 앞뒤 공백을 자른다. 검증보다 먼저 돌아(ValidationPipe transform) 공백만 있는 값은 빈 문자열이 되어
// @IsNotEmpty에 걸린다. 문자열이 아니면(null·undefined·숫자 등) 그대로 두고 기존 검증에 맡긴다
export function Trim(): PropertyDecorator {
	return Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value));
}
