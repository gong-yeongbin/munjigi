import { plainToInstance } from 'class-transformer';
import { IsNotEmpty, IsOptional, IsString, validate } from 'class-validator';
import { Trim } from './trim';

class Dto {
	@Trim()
	@IsString()
	@IsNotEmpty()
	name: unknown;

	@IsOptional()
	@Trim()
	@IsString()
	note?: unknown;
}

const check = async (plain: object) => {
	const dto = plainToInstance(Dto, plain);
	const errors = await validate(dto);
	return { dto, failed: errors.flatMap((e) => Object.keys(e.constraints ?? {}).map((c) => `${e.property}.${c}`)) };
};

describe('Trim', () => {
	it('문자열은 앞뒤 공백을 자른다', async () => {
		const { dto, failed } = await check({ name: '  shop  ', note: ' memo ' });
		expect(dto.name).toBe('shop');
		expect(dto.note).toBe('memo');
		expect(failed).toEqual([]);
	});

	it('공백만 있으면 빈 문자열이 되어 IsNotEmpty에 걸린다', async () => {
		const { dto, failed } = await check({ name: '   ' });
		expect(dto.name).toBe('');
		expect(failed).toEqual(['name.isNotEmpty']);
	});

	it('문자열이 아니면 그대로 두고 기존 검증이 거부한다', async () => {
		const { dto, failed } = await check({ name: 123 });
		expect(dto.name).toBe(123);
		expect(failed).toEqual(['name.isString']);
	});

	it('null·없는 필드는 그대로다. 선택 필드는 통과한다', async () => {
		const { dto, failed } = await check({ name: 'a', note: null });
		expect(dto.note).toBeNull();
		expect(failed).toEqual([]);
		const missing = await check({ name: 'a' });
		expect(missing.dto.note).toBeUndefined();
		expect(missing.failed).toEqual([]);
	});
});
