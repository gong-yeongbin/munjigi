// 로컬 개발용 시드. Node 24가 타입을 지우고 바로 실행한다(`prisma db seed` → `node prisma/seed.mts`).
// 그래서 enum·파라미터 프로퍼티처럼 타입 제거만으로 안 되는 문법을 쓰지 않는다.
import { createCipheriv, createHmac, randomBytes, randomInt, randomUUID } from 'node:crypto';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';
import { Redis } from 'ioredis';

// 구글 로그인은 인증된 이메일이 같은 유저에 연결된다. 내 구글 이메일을 넣으면 로그인이 이 시드 유저(관리자·free·시드 프로젝트)로 들어간다
const SEED_EMAIL = process.env.SEED_EMAIL || 'seed@munjigi.local';
const SEED_PROJECT = '시드 프로젝트';

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

// src/infra/cipher/cipher.service.ts와 같은 형식이다(iv 12B + tag 16B + 암호문). 시드는 타입만 지우고
// 실행해서 데코레이터가 있는 src를 import할 수 없어 여기 따로 둔다. 형식을 바꾸면 여기도 같이 바꾼다.
// 받은 웹훅 내용(event·rejected_request·delivery_attempt)은 바이트 그대로, 그 밖의 비밀 값은 base64 문자열로 넣는다
function encryptBytes(plain: Buffer): Uint8Array<ArrayBuffer> {
	const key = Buffer.from(process.env.ENCRYPTION_KEY ?? '', 'base64');
	if (key.length !== 32) throw new Error('ENCRYPTION_KEY는 base64로 인코딩한 32바이트여야 합니다.');
	const iv = randomBytes(12);
	const cipher = createCipheriv('aes-256-gcm', key, iv, { authTagLength: 16 });
	const data = Buffer.concat([cipher.update(plain), cipher.final()]);
	return new Uint8Array(Buffer.concat([iv, cipher.getAuthTag(), data]));
}
const encrypt = (plain: string): string => Buffer.from(encryptBytes(Buffer.from(plain, 'utf8'))).toString('base64');
const encryptText = (plain: string): Uint8Array<ArrayBuffer> => encryptBytes(Buffer.from(plain, 'utf8'));

// src/modules/sources/domain/slug.ts와 같은 모양(소문자·숫자 20자)
const ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';
const newSlug = (): string => Array.from({ length: 20 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');

// 시드 유저. free 플랜이라 보존 기간 3일이 지난 기록이 '보관 기간 만료'로 보인다. 시드 리소스(프로젝트 1·소스 2·목적지 2)는 free 상한 안이다.
// 서비스 관리자(is_admin)라 관리자 경로를 로컬에서 바로 볼 수 있다
async function seedAccount(): Promise<void> {
	if (await prisma.user.findUnique({ where: { email: SEED_EMAIL } })) {
		console.log('시드 유저가 이미 있어 계정 시드는 건너뜁니다.');
		return;
	}

	await prisma.user.create({
		data: {
			email: SEED_EMAIL,
			name: '시드 유저',
			plan: 'free',
			is_admin: true,
			identities: { create: { provider: 'google', provider_user_id: 'seed-google-sub' } },
		},
	});

	console.log('계정 시드 완료: 유저 1(free)');
}

// 계정 시드와 따로 멱등하게 둔다. 계정만 시드된 DB에도 다음 실행 때 들어간다.
async function seedGateway(): Promise<void> {
	const user = await prisma.user.findUniqueOrThrow({ where: { email: SEED_EMAIL } });
	if (await prisma.project.findFirst({ where: { user_id: user.id, name: SEED_PROJECT } })) {
		console.log('시드 프로젝트가 이미 있어 수신·전달 시드는 건너뜁니다.');
		return;
	}

	await prisma.$transaction(async (tx) => {
		const project = await tx.project.create({
			data: {
				user_id: user.id,
				name: SEED_PROJECT,
				sources: {
					create: [
						// 토스 결제 웹훅·포트원 V1처럼 서명을 보내지 않는 업체
						{ slug: newSlug(), name: '서명 없음' },
						{
							slug: newSlug(),
							name: '서명 있음 (GitHub 형식)',
							signing_secret_enc: encrypt('seed-signing-secret'),
							signature_config: {
								header: 'x-hub-signature-256',
								encoding: 'hex',
								secret_encoding: 'utf8',
								prefix: 'sha256=',
								signed_payload: '{body}',
								tolerance_sec: 300,
								event_id_header: 'x-github-delivery',
							},
						},
					],
				},
				destinations: {
					create: [{ name: '로컬 수신 서버', url: 'http://localhost:4010/webhooks', headers_enc: encrypt(JSON.stringify({ Authorization: 'Bearer seed-destination-token' })) }],
				},
			},
			include: { sources: { select: { id: true } }, destinations: { select: { id: true } } },
		});

		// 소스마다 모든 목적지로 잇는다
		await tx.connection.createMany({
			data: project.sources.flatMap((s) => project.destinations.map((d) => ({ source_id: s.id, destination_id: d.id }))),
		});
	});

	console.log('수신·전달 시드 완료: 프로젝트 1, 소스 2(서명 없음, 서명 있음), 목적지 1, 연결 2');
}

// src/modules/ingress/domain/usage-period.ts, src/modules/ingress/adapters/valkey-ingress.counters.ts와 같은 규칙이다.
// 사용량 달은 KST 기준 yyyymm이고 카운터 키는 user:{id}:usage:{yyyymm}. 바꾸면 여기도 같이 바꾼다.
const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
const usagePeriod = (now: Date): string => {
	const kst = new Date(now.getTime() + KST_OFFSET_MS);
	return `${kst.getUTCFullYear()}${String(kst.getUTCMonth() + 1).padStart(2, '0')}`;
};
const usagePeriodStart = (now: Date): Date => {
	const kst = new Date(now.getTime() + KST_OFFSET_MS);
	return new Date(Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth(), 1) - KST_OFFSET_MS);
};

const MINUTE = 60_000;

type Outcome = 'ok' | 'ok_after_retry' | 'failed' | 'dead' | 'canceled' | 'pending' | 'held' | 'manual' | 'bulk' | 'unpause';
type AttemptSeed = { attempt_no: number; trigger: 'initial' | 'automatic' | 'manual' | 'bulk_retry' | 'unpause'; status_code: number | null; error: string | null; duration_ms: number; response_body: string | null; attempted_at: Date };

// 이벤트 순서대로 돌려 쓰는 전달 결과. 성공을 많이 두고 나머지 상태를 한 번 이상 섞는다
const OUTCOMES: Outcome[] = ['ok', 'ok', 'ok_after_retry', 'failed', 'ok', 'dead', 'ok', 'manual', 'pending', 'ok', 'canceled', 'bulk', 'ok', 'unpause'];

// 결과 하나를 시도 기록과 delivery 상태로 푼다. 시각은 받은 시각 뒤로 5분씩 벌린다
function playOutcome(outcome: Outcome, receivedAt: Date, now: Date, seq: number) {
	const at = (k: number) => new Date(receivedAt.getTime() + k * 5 * MINUTE);
	const ms = (k: number) => 40 + ((seq * 37 + k * 53) % 400);
	const ok = (no: number, trigger: AttemptSeed['trigger'], k: number): AttemptSeed => ({ attempt_no: no, trigger, status_code: 200, error: null, duration_ms: ms(k), response_body: '{"ok":true}', attempted_at: at(k) });
	const http500 = (no: number, trigger: AttemptSeed['trigger'], k: number): AttemptSeed => ({ attempt_no: no, trigger, status_code: 500, error: null, duration_ms: ms(k), response_body: 'Internal Server Error', attempted_at: at(k) });
	const fail = (no: number, trigger: AttemptSeed['trigger'], k: number, error: string): AttemptSeed => ({ attempt_no: no, trigger, status_code: null, error, duration_ms: error === 'timeout' ? 5000 : ms(k), response_body: null, attempted_at: at(k) });

	const attempts: AttemptSeed[] = (() => {
		switch (outcome) {
			case 'ok':
				return [ok(1, 'initial', 0)];
			case 'ok_after_retry':
				return [{ ...http500(1, 'initial', 0), status_code: 503, response_body: 'Service Unavailable' }, ok(2, 'automatic', 1)];
			case 'failed':
				return [http500(1, 'initial', 0), fail(2, 'automatic', 1, 'timeout')];
			case 'dead':
				return Array.from({ length: 10 }, (_, i) => (i % 3 === 2 ? fail(i + 1, i === 0 ? 'initial' : 'automatic', i, 'ECONNREFUSED') : http500(i + 1, i === 0 ? 'initial' : 'automatic', i)));
			case 'canceled':
				return [http500(1, 'initial', 0)];
			case 'pending':
			case 'held':
				return [];
			case 'manual':
				return [http500(1, 'initial', 0), http500(2, 'automatic', 1), ok(3, 'manual', 2)];
			case 'bulk':
				return [fail(1, 'initial', 0, 'ECONNREFUSED'), ok(2, 'bulk_retry', 3)];
			case 'unpause':
				return [ok(1, 'unpause', 2)];
		}
	})();

	const last = attempts.at(-1);
	const status = { ok: 'succeeded', ok_after_retry: 'succeeded', manual: 'succeeded', bulk: 'succeeded', unpause: 'succeeded', failed: 'failed', dead: 'dead', canceled: 'canceled', pending: 'pending', held: 'held' }[outcome] as 'succeeded' | 'failed' | 'dead' | 'canceled' | 'pending' | 'held';
	return {
		status,
		attempt: attempts.length,
		// 실패는 다음 재시도를 앞으로 예약해 둔다. dev는 워커를 띄우지 않아 상태가 그대로 남는다
		next_attempt_at: status === 'failed' ? new Date(now.getTime() + 20 * MINUTE) : null,
		last_status_code: last?.status_code ?? null,
		last_error: status === 'succeeded' ? null : (last?.error ?? null),
		created_at: receivedAt,
		updated_at: last?.attempted_at ?? receivedAt,
		attempts: { create: attempts.map((a) => ({ ...a, response_body: a.response_body === null ? null : encryptText(a.response_body) })) },
	};
}

// 받은 웹훅 본문과 헤더. 서명 있는 소스는 GitHub 형식으로 실제 서명을 붙인다(seedGateway의 seed-signing-secret)
function webhook(signed: boolean, seq: number, receivedAt: Date) {
	if (signed) {
		const delivery = randomUUID();
		const event = ['push', 'pull_request', 'issues'][seq % 3];
		const body = JSON.stringify({ action: event === 'push' ? undefined : 'opened', ref: 'refs/heads/main', repository: { full_name: 'munjigi/sample' }, sender: { login: 'seed-bot' }, seq });
		const signature = `sha256=${createHmac('sha256', 'seed-signing-secret').update(body).digest('hex')}`;
		return {
			idempotency_key: delivery,
			verified: true,
			headers: { 'content-type': 'application/json', 'user-agent': 'GitHub-Hookshot/seed', 'x-github-event': event, 'x-github-delivery': delivery, 'x-hub-signature-256': signature },
			body,
		};
	}
	const orderId = `order-${String(1000 + seq)}`;
	const body = JSON.stringify({ type: seq % 4 === 3 ? 'payment.canceled' : 'payment.done', data: { order_id: orderId, amount: 9900 + seq * 1000, currency: 'KRW', approved_at: receivedAt.toISOString() } });
	return { idempotency_key: randomUUID(), verified: false, headers: { 'content-type': 'application/json', 'user-agent': 'seed-payments/1.0' }, body };
}

// 이벤트·전달·시도·거부 기록·사용량. 대시보드 화면이 비지 않게 상태를 골고루 섞는다.
// 시드 프로젝트에 이벤트가 하나라도 있으면 건너뛴다
async function seedActivity(): Promise<void> {
	const user = await prisma.user.findUniqueOrThrow({ where: { email: SEED_EMAIL } });
	const project = await prisma.project.findFirstOrThrow({
		where: { user_id: user.id, name: SEED_PROJECT },
		include: { sources: { orderBy: { id: 'asc' } }, destinations: { orderBy: { id: 'asc' } } },
	});
	if (await prisma.event.findFirst({ where: { project_id: project.id } })) {
		console.log('시드 이벤트가 이미 있어 활동 시드는 건너뜁니다.');
		return;
	}

	const [plainSource, signedSource] = project.sources;
	const [localDestination] = project.destinations;
	if (!plainSource || !signedSource || !localDestination) throw new Error('시드 프로젝트에 소스 2개와 목적지 1개가 있어야 합니다.');
	const now = new Date();

	// 일시 정지된 연결을 보여 주려고 목적지를 하나 더 두고 서명 없음 소스와 잇는다. 이 연결로 가는 전달은 held다
	const staging = await prisma.destination.create({ data: { project_id: project.id, name: '스테이징 서버', url: 'http://localhost:4011/hooks', timeout_ms: 3000, concurrency: 2 } });
	const paused = await prisma.connection.create({
		data: { source_id: plainSource.id, destination_id: staging.id, retry_strategy: 'linear', retry_interval_ms: 60_000, retry_count: 3, paused_at: new Date(now.getTime() - 3 * 24 * 60 * MINUTE) },
	});
	const connections = await prisma.connection.findMany({ where: { destination_id: localDestination.id } });
	const toLocal = new Map(connections.map((c) => [c.source_id, c.id]));

	// 최근 약 5일에 걸쳐 24건. 세 건에 한 건은 서명 있는 소스로 받는다.
	// 목록은 id 내림차순이라 실제 수신처럼 오래된 것(seq가 큰 것)부터 만들어 id와 받은 시각 순서를 맞춘다
	const EVENT_COUNT = 24;
	let thisPeriod = 0;
	for (let seq = EVENT_COUNT - 1; seq >= 0; seq--) {
		const signed = seq % 3 === 2;
		const source = signed ? signedSource : plainSource;
		const receivedAt = new Date(now.getTime() - (seq * 290 + 7) * MINUTE);
		if (receivedAt >= usagePeriodStart(now)) thisPeriod++;
		const hook = webhook(signed, seq, receivedAt);
		const outcome = OUTCOMES[seq % OUTCOMES.length] ?? 'ok';

		const deliveries = [{ destination_id: localDestination.id, connection_id: toLocal.get(source.id), ...playOutcome(outcome, receivedAt, now, seq) }];
		if (!signed && paused.paused_at && receivedAt >= paused.paused_at) {
			deliveries.push({ destination_id: staging.id, connection_id: paused.id, ...playOutcome('held', receivedAt, now, seq) });
		}

		const put = seq === 4;
		await prisma.event.create({
			data: {
				project_id: project.id,
				source_id: source.id,
				idempotency_key: hook.idempotency_key,
				method: put ? 'PUT' : 'POST',
				path: encryptText(put ? '/orders' : ''),
				query: encryptText(put ? 'v=2' : ''),
				source_ip: encryptText(`203.0.113.${10 + (seq % 40)}`),
				verified: hook.verified,
				headers: encryptText(JSON.stringify(hook.headers)),
				body: encryptText(hook.body),
				content_type: 'application/json',
				size: Buffer.byteLength(hook.body),
				received_at: receivedAt,
				deliveries: { create: deliveries },
			},
		});
	}

	// 거부 기록. 사유마다 한 건씩, 서명 불일치는 두 건
	const rejected: { source_id: number; reason: 'signature_mismatch' | 'signature_missing' | 'timestamp_out_of_range' | 'payload_too_large' | 'usage_exceeded'; size: number; minutesAgo: number }[] = [
		{ source_id: signedSource.id, reason: 'signature_mismatch', size: 812, minutesAgo: 35 },
		{ source_id: signedSource.id, reason: 'signature_missing', size: 640, minutesAgo: 190 },
		{ source_id: signedSource.id, reason: 'timestamp_out_of_range', size: 702, minutesAgo: 900 },
		{ source_id: plainSource.id, reason: 'payload_too_large', size: 11 * 1024 * 1024, minutesAgo: 1500 },
		{ source_id: signedSource.id, reason: 'signature_mismatch', size: 799, minutesAgo: 2600 },
		{ source_id: plainSource.id, reason: 'usage_exceeded', size: 256, minutesAgo: 4100 },
	];
	// 이벤트와 같이 오래된 것부터 넣어 id와 받은 시각 순서를 맞춘다
	await prisma.rejected_request.createMany({
		data: [...rejected].reverse().map((r) => ({
			project_id: project.id,
			source_id: r.source_id,
			reason: r.reason,
			headers: encryptText(JSON.stringify({ 'content-type': 'application/json', 'user-agent': r.source_id === signedSource.id ? 'GitHub-Hookshot/seed' : 'seed-payments/1.0' })),
			size: r.size,
			received_at: new Date(now.getTime() - r.minutesAgo * MINUTE),
		})),
	});

	// 사용량 화면의 used는 인그레스가 세는 Valkey 카운터다. 이번 달에 받은 이벤트 수로 맞춘다
	const valkey = new Redis(process.env.REDIS_URL ?? 'redis://localhost:6379');
	try {
		await valkey.set(`user:${user.id}:usage:${usagePeriod(now)}`, String(thisPeriod));
	} finally {
		valkey.disconnect();
	}

	console.log(`활동 시드 완료: 이벤트 ${EVENT_COUNT}, 거부 기록 ${rejected.length}, 목적지 +1, 일시 정지 연결 +1, 이번 달 사용량 ${thisPeriod}`);
}

try {
	await seedAccount();
	await seedGateway();
	await seedActivity();
} finally {
	await prisma.$disconnect();
}
