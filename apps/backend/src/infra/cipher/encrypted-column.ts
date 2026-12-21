import type { CipherService } from './cipher.service';

// 받은 웹훅 내용을 암호문 컬럼(bytea)과 오가게 하는 함수. 여러 기능의 adapter가 같이 쓴다.
// 컬럼 이름에 _enc가 없지만 event의 path·query·source_ip·headers·body, rejected_request.headers,
// delivery_attempt.response_body는 모두 암호문이다(docs/adr/0008). 원래 값이 NULL이면 컬럼도 NULL이다.
// 복호화 실패(키가 다르거나 변조)는 던진다. 잡을지는 부르는 쪽이 정한다.

// Prisma Bytes 컬럼에 넣을 수 있는 형태
type Column = Uint8Array<ArrayBuffer>;

const column = (bytes: Buffer): Column => new Uint8Array(bytes);

export function encryptText(cipher: CipherService, value: string): Column;
export function encryptText(cipher: CipherService, value: string | null): Column | null;
export function encryptText(cipher: CipherService, value: string | null): Column | null {
	return value === null ? null : column(cipher.encryptBytes(Buffer.from(value, 'utf8')));
}

export function decryptText(cipher: CipherService, encrypted: Uint8Array): string;
export function decryptText(cipher: CipherService, encrypted: Uint8Array | null): string | null;
export function decryptText(cipher: CipherService, encrypted: Uint8Array | null): string | null {
	return encrypted === null ? null : cipher.decryptBytes(encrypted).toString('utf8');
}

export function encryptJson(cipher: CipherService, value: unknown): Column {
	return column(cipher.encryptBytes(Buffer.from(JSON.stringify(value), 'utf8')));
}

export function decryptJson<T>(cipher: CipherService, encrypted: Uint8Array): T {
	return JSON.parse(cipher.decryptBytes(encrypted).toString('utf8')) as T;
}

// event의 받은 내용. 인그레스와 리플레이가 같은 방식으로 저장하고, 조회·리플레이·워커가 같은 방식으로 읽는다
type EventContent<H> = { path: string; query: string; source_ip: string | null; headers: H };
type EncryptedEventContent = { path: Uint8Array; query: Uint8Array; source_ip: Uint8Array | null; headers: Uint8Array };

export function encryptEventContent(cipher: CipherService, content: EventContent<unknown> & { body: Uint8Array }) {
	return {
		path: encryptText(cipher, content.path),
		query: encryptText(cipher, content.query),
		source_ip: encryptText(cipher, content.source_ip),
		headers: encryptJson(cipher, content.headers),
		body: column(cipher.encryptBytes(content.body)),
	};
}

// 본문은 목록·상세에서 읽지 않으므로 따로 cipher.decryptBytes로 푼다
export function decryptEventContent<H>(cipher: CipherService, row: EncryptedEventContent): EventContent<H> {
	return {
		path: decryptText(cipher, row.path),
		query: decryptText(cipher, row.query),
		source_ip: decryptText(cipher, row.source_ip),
		headers: decryptJson<H>(cipher, row.headers),
	};
}
