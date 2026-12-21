import { randomBytes } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { CipherService } from './cipher.service';
import { decryptEventContent, decryptJson, decryptText, encryptEventContent, encryptJson, encryptText } from './encrypted-column';

describe('encrypted-column', () => {
	const cipher = new CipherService(new ConfigService({ ENCRYPTION_KEY: randomBytes(32).toString('base64') }));

	it('문자열을 암호화해 넣고 읽으면 원래 값이다', () => {
		for (const value of ['', '/orders/42', '한글?x=1']) {
			const encrypted = encryptText(cipher, value);
			expect(Buffer.from(encrypted).equals(Buffer.from(value))).toBe(false);
			expect(decryptText(cipher, encrypted)).toBe(value);
		}
	});

	it('JSON 객체를 암호화해 넣고 읽으면 같은 객체다', () => {
		const headers = { 'x-a': '1', 'x-b': ['a', 'b'] };
		expect(decryptJson(cipher, encryptJson(cipher, headers))).toEqual(headers);
	});

	it('원래 값이 NULL이면 컬럼도 NULL이고 읽으면 null이다', () => {
		expect(encryptText(cipher, null)).toBeNull();
		expect(decryptText(cipher, null)).toBeNull();
	});

	it('event의 받은 내용을 암호화해 넣고 읽으면 원래 값이다. 본문은 바이트 그대로다', () => {
		const content = { path: '/a', query: 'q=1', source_ip: null, headers: { 'x-v': '1' }, body: Buffer.from([0xff, 0x00]) };
		const encrypted = encryptEventContent(cipher, content);
		expect(decryptEventContent(cipher, encrypted)).toEqual({ path: '/a', query: 'q=1', source_ip: null, headers: { 'x-v': '1' } });
		expect(encrypted.source_ip).toBeNull();
		expect(cipher.decryptBytes(encrypted.body).equals(content.body)).toBe(true);
	});

	it('변조된 암호문은 던진다', () => {
		const encrypted = encryptText(cipher, 'secret');
		encrypted.set([encrypted.at(-1)! ^ 1], encrypted.length - 1);
		expect(() => decryptText(cipher, encrypted)).toThrow();
		expect(() => decryptJson(cipher, encrypted)).toThrow();
	});
});
