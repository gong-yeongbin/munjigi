import { EventEmitter } from 'node:events';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { pinoHttp as pinoHttpLogger } from 'pino-http';
import { loggerOptions, scrubRequest } from './logger-options';

describe('loggerOptions', () => {
	afterEach(() => vi.unstubAllEnvs());

	const pinoHttp = () => loggerOptions().pinoHttp as { level: string; transport?: { target: string }; redact: { paths: string[] } };

	it('운영에서는 JSON 그대로 내고, 그 밖에서는 사람이 읽는 형태로 바꾼다', () => {
		vi.stubEnv('NODE_ENV', 'production');
		expect(pinoHttp().transport).toBeUndefined();

		vi.stubEnv('NODE_ENV', 'development');
		expect(pinoHttp().transport).toMatchObject({ target: 'pino-pretty' });
	});

	it('로그 레벨은 LOG_LEVEL을 따르고 없으면 info다', () => {
		vi.stubEnv('LOG_LEVEL', 'warn');
		expect(pinoHttp().level).toBe('warn');

		vi.stubEnv('LOG_LEVEL', undefined);
		expect(pinoHttp().level).toBe('info');
	});

	it('인증 헤더와 쿠키는 로그에서 가린다', () => {
		expect(pinoHttp().redact.paths).toEqual(['req.headers.authorization', 'req.headers.cookie']);
	});

	it('요청 로그에는 쿼리를 빼고 경로만 남긴다', () => {
		expect(scrubRequest({ url: '/projects/1/events?cursor=9', query: { cursor: '9' } })).toEqual({ url: '/projects/1/events', query: undefined });
		expect(scrubRequest({ url: '/health' })).toEqual({ url: '/health', query: undefined });
	});

	it('인그레스 경로의 소스 slug는 앞 4자만 남기고 가린다', () => {
		expect(scrubRequest({ url: '/in/k3x9a8b2c7d1e6f5g4h3' }).url).toBe('/in/k3x9****');
		expect(scrubRequest({ url: '/in/k3x9a8b2c7d1e6f5g4h3/orders?email=a@b.c' }).url).toBe('/in/k3x9****/orders');
		expect(scrubRequest({ url: '/in/ab' }).url).toBe('/in/ab****');
		expect(scrubRequest({ url: '/projects/1/in/abcdef' }).url).toBe('/projects/1/in/abcdef');
	});

	it('헤더는 content-type·content-length·user-agent만 남긴다', () => {
		const headers = { 'content-type': 'application/json', 'content-length': '42', 'user-agent': 'Stripe/1.0', 'x-forwarded-for': '203.0.113.7', 'x-customer-email': 'a@b.c' };
		expect(scrubRequest({ url: '/in/abc', headers }).headers).toEqual({ 'content-type': 'application/json', 'content-length': '42', 'user-agent': 'Stripe/1.0' });
		expect(scrubRequest({ url: '/in/abc', headers: { 'x-forwarded-for': '203.0.113.7' } }).headers).toEqual({});
	});

	it('요청 완료 로그는 남기지 않고, 요청 안에서 남긴 오류 로그의 req에는 쿼리 값·slug·IP가 나오지 않는다', () => {
		vi.stubEnv('NODE_ENV', 'production');
		const lines: string[] = [];
		const log = pinoHttpLogger({ ...pinoHttp(), level: 'info' }, { write: (line: string) => lines.push(line) });
		const req = Object.assign(new EventEmitter(), { method: 'POST', url: '/in/k3x9a8b2c7d1e6f5g4h3/orders?email=a@b.c', headers: { 'user-agent': 'Stripe/1.0', 'x-forwarded-for': '203.0.113.7' }, socket: {} });
		const res = Object.assign(new EventEmitter(), { statusCode: 200, getHeaders: () => ({}) });

		log(req as unknown as IncomingMessage, res as unknown as ServerResponse);
		res.emit('finish');
		expect(lines).toEqual([]);

		(req as unknown as { log: { error: (msg: string) => void } }).log.error('처리 실패');
		expect(lines.join('')).toContain('"url":"/in/k3x9****/orders"');
		expect(lines.join('')).not.toContain('a@b.c');
		expect(lines.join('')).not.toContain('k3x9a8b2c7d1e6f5g4h3');
		expect(lines.join('')).toContain('"user-agent":"Stripe/1.0"');
		expect(lines.join('')).not.toContain('203.0.113.7');
	});
});
