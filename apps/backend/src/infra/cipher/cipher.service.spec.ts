import { randomBytes } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { CipherService } from './cipher.service';

describe('CipherService', () => {
	afterEach(() => vi.unstubAllEnvs());

	const cipherWith = (key: string) => new CipherService(new ConfigService({ ENCRYPTION_KEY: key }));
	const cipher = cipherWith(randomBytes(32).toString('base64'));

	it('암호화한 값을 복호화하면 원문이 나온다 (한글·빈 문자열 포함)', () => {
		for (const plain of ['whsec_abc123', '{"Authorization":"Bearer 토큰"}', '']) {
			const encrypted = cipher.encrypt(plain);
			expect(encrypted).not.toContain(plain || 'never');
			expect(cipher.decrypt(encrypted)).toBe(plain);
		}
	});

	it('같은 원문도 매번 다른 암호문이 된다 (IV가 무작위)', () => {
		expect(cipher.encrypt('same')).not.toBe(cipher.encrypt('same'));
	});

	it('암호문이 변조됐으면 복호화가 던진다', () => {
		const raw = Buffer.from(cipher.encrypt('secret'), 'base64');
		raw.writeUInt8(raw.readUInt8(raw.length - 1) ^ 1, raw.length - 1);
		expect(() => cipher.decrypt(raw.toString('base64'))).toThrow();
	});

	it('다른 키로는 복호화가 던진다', () => {
		const other = cipherWith(randomBytes(32).toString('base64'));
		expect(() => other.decrypt(cipher.encrypt('secret'))).toThrow();
	});

	it('문자열 API는 base64(iv + tag + 암호문) 형식 그대로다', () => {
		const encrypted = cipher.encrypt('secret');
		expect(Buffer.from(encrypted, 'base64').toString('base64')).toBe(encrypted);
		expect(Buffer.from(encrypted, 'base64')).toHaveLength(Buffer.byteLength('secret') + 28);
	});

	describe('바이트 API', () => {
		const samples = [Buffer.from([0xff, 0xfe, 0x00, 0x7b, 0x7d]), Buffer.alloc(0), Buffer.from('한글 본문', 'utf8'), randomBytes(1024 * 1024)];

		it('임의 바이트(UTF-8 아님·빈 값·1MiB 포함)를 암호화했다 복호화하면 원본과 같다', () => {
			for (const plain of samples) {
				const encrypted = cipher.encryptBytes(plain);
				expect(encrypted).toHaveLength(plain.length + 28);
				expect(encrypted.equals(plain)).toBe(false);
				expect(cipher.decryptBytes(encrypted).equals(plain)).toBe(true);
			}
		});

		it('같은 원본도 매번 다른 암호문이 된다', () => {
			const plain = Buffer.from('same');
			expect(cipher.encryptBytes(plain).equals(cipher.encryptBytes(plain))).toBe(false);
		});

		it('다른 키·변조된 본문·변조된 태그·잘린 입력은 복호화가 던진다', () => {
			const encrypted = cipher.encryptBytes(Buffer.from('secret'));
			const other = cipherWith(randomBytes(32).toString('base64'));
			const flipped = (index: number) => {
				const copy = Buffer.from(encrypted);
				copy.writeUInt8(copy.readUInt8(index) ^ 1, index);
				return copy;
			};

			expect(() => other.decryptBytes(encrypted)).toThrow();
			expect(() => cipher.decryptBytes(flipped(encrypted.length - 1))).toThrow();
			expect(() => cipher.decryptBytes(flipped(20))).toThrow();
			expect(() => cipher.decryptBytes(encrypted.subarray(0, 27))).toThrow();
		});

		it('Uint8Array(Prisma Bytes)도 받는다', () => {
			const encrypted = new Uint8Array(cipher.encryptBytes(Buffer.from('prisma')));
			expect(cipher.decryptBytes(encrypted).toString()).toBe('prisma');
		});
	});

	it('ENCRYPTION_KEY가 없거나 32바이트가 아니면 생성 시 던진다', () => {
		// ConfigService는 process.env로 폴백하는데 test/setup.ts가 기본값을 채워 둔다
		vi.stubEnv('ENCRYPTION_KEY', undefined);
		expect(() => new CipherService(new ConfigService({}))).toThrow('ENCRYPTION_KEY');
		expect(() => cipherWith(randomBytes(16).toString('base64'))).toThrow('32바이트');
	});
});
