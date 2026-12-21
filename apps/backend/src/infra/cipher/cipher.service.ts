import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

const IV_BYTES = 12;
const TAG_BYTES = 16;

// AES-256-GCM. 서명 시크릿·목적지 헤더·빌링키는 문자열 API(base64(iv 12B + tag 16B + 암호문))를,
// 받은 웹훅 내용(event의 path·query·source_ip·headers·body, rejected_request.headers, delivery_attempt.response_body)은 바이트 API(iv 12B + tag 16B + 암호문 그대로)를 쓴다.
// 본문은 UTF-8이 아닐 수 있고 최대 10MiB라 base64로 33% 키우지 않는다.
// 키 버전 접두사는 두지 않는다. 키를 회전하게 되면 그때 넣는다.
@Injectable()
export class CipherService {
	private readonly key: Buffer;

	constructor(config: ConfigService) {
		this.key = Buffer.from(config.getOrThrow<string>('ENCRYPTION_KEY'), 'base64');
		// 키가 틀리면 첫 저장이 아니라 기동 단계에서 실패하게 한다
		if (this.key.length !== 32) throw new Error('ENCRYPTION_KEY는 base64로 인코딩한 32바이트여야 합니다.');
	}

	encrypt(plain: string): string {
		return this.encryptBytes(Buffer.from(plain, 'utf8')).toString('base64');
	}

	// 키가 다르거나 값이 변조됐으면 던진다
	decrypt(encoded: string): string {
		return this.decryptBytes(Buffer.from(encoded, 'base64')).toString('utf8');
	}

	encryptBytes(plain: Uint8Array): Buffer {
		const iv = randomBytes(IV_BYTES);
		const cipher = createCipheriv('aes-256-gcm', this.key, iv, { authTagLength: TAG_BYTES });
		const data = Buffer.concat([cipher.update(plain), cipher.final()]);
		return Buffer.concat([iv, cipher.getAuthTag(), data]);
	}

	// 키가 다르거나 값이 변조·잘렸으면 던진다
	decryptBytes(raw: Uint8Array): Buffer {
		if (raw.length < IV_BYTES + TAG_BYTES) throw new Error('암호문이 너무 짧습니다.');
		const bytes = Buffer.from(raw.buffer, raw.byteOffset, raw.byteLength);
		const decipher = createDecipheriv('aes-256-gcm', this.key, bytes.subarray(0, IV_BYTES), { authTagLength: TAG_BYTES });
		decipher.setAuthTag(bytes.subarray(IV_BYTES, IV_BYTES + TAG_BYTES));
		return Buffer.concat([decipher.update(bytes.subarray(IV_BYTES + TAG_BYTES)), decipher.final()]);
	}
}
