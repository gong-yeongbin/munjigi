import { type ArgumentsHost, type CanActivate, ConflictException, Controller, type ExecutionContext, ForbiddenException, Get, HttpException, Logger, Module, NotFoundException } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import { LoggerModule, Logger as PinoNestLogger } from 'nestjs-pino';
import type { RequestWithActor } from '@/common/auth/decorators';
import { HttpExceptionFilter, toErrorBody } from './http-exception.filter';

describe('toErrorBody', () => {
	it('예외에 넘긴 { code, message }를 그대로 쓴다', () => {
		const body = { code: 'source_not_found', message: '소스가 없습니다.' };
		expect(toErrorBody(new NotFoundException(body))).toEqual({ status: 404, body });
	});

	it('객체 없이 던진 예외는 상태 코드별 기본 code로 바꾼다', () => {
		expect(toErrorBody(new ForbiddenException())).toEqual({ status: 403, body: { code: 'forbidden', message: '권한이 없습니다.' } });
		expect(toErrorBody(new ConflictException('중복')).body.code).toBe('conflict');
	});

	it('기본 code가 없는 상태 코드는 internal_error', () => {
		expect(toErrorBody(new HttpException('teapot', 418))).toEqual({ status: 418, body: { code: 'internal_error', message: '서버 오류가 발생했습니다.' } });
	});

	it('HttpException이 아니면 500 internal_error', () => {
		expect(toErrorBody(new Error('boom'))).toEqual({ status: 500, body: { code: 'internal_error', message: '서버 오류가 발생했습니다.' } });
		expect(toErrorBody(null).status).toBe(500);
		expect(toErrorBody(Object.assign(new Error('upstream'), { statusCode: 502 })).status).toBe(500);
	});

	it('Fastify가 본문을 읽다 낸 4xx 오류는 statusCode대로 낸다', () => {
		const tooLarge = Object.assign(new Error('Request body is too large'), { statusCode: 413, code: 'FST_ERR_CTP_BODY_TOO_LARGE' });
		expect(toErrorBody(tooLarge)).toEqual({ status: 413, body: { code: 'payload_too_large', message: '요청 본문이 너무 큽니다.' } });

		const unsupported = Object.assign(new Error('Unsupported Media Type'), { statusCode: 415 });
		expect(toErrorBody(unsupported)).toEqual({ status: 415, body: { code: 'bad_request', message: '요청을 처리할 수 없습니다.' } });
	});
});

describe('HttpExceptionFilter', () => {
	afterEach(() => vi.restoreAllMocks());

	function hostWith(send: (body: unknown) => void, status: (code: number) => void, request: RequestWithActor = {}): ArgumentsHost {
		const reply = {
			status: (code: number) => {
				status(code);
				return { send };
			},
		};
		return { switchToHttp: () => ({ getResponse: () => reply, getRequest: () => request }) } as unknown as ArgumentsHost;
	}

	it('상태 코드와 본문을 응답에 쓰고 4xx는 로그를 남기지 않는다', () => {
		const send = vi.fn();
		const status = vi.fn();
		const log = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);

		new HttpExceptionFilter().catch(new NotFoundException(), hostWith(send, status));

		expect(status).toHaveBeenCalledWith(404);
		expect(send).toHaveBeenCalledWith({ code: 'not_found', message: '찾을 수 없습니다.' });
		expect(log).not.toHaveBeenCalled();
	});

	it('5xx는 원인을 로그로 남긴다', () => {
		const log = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
		const error = new Error('boom');

		new HttpExceptionFilter().catch(error, hostWith(vi.fn(), vi.fn()));

		expect(log).toHaveBeenCalledWith(error);
	});

	it('로그인한 요청의 5xx는 user_id를 같이 남긴다', () => {
		const log = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
		const error = new Error('boom');

		new HttpExceptionFilter().catch(error, hostWith(vi.fn(), vi.fn(), { actor: { kind: 'user', user_id: 42, project_id: 7 } }));

		expect(log).toHaveBeenCalledWith({ user_id: 42, err: error });
	});
});

// 실제 Nest + Fastify + nestjs-pino 위에서 5xx 로그 줄이 어떻게 찍히는지 본다
describe('HttpExceptionFilter (nestjs-pino 연동)', () => {
	const lines: string[] = [];
	let app: NestFastifyApplication;

	@Controller('boom')
	class BoomController {
		@Get()
		boom(): never {
			throw new Error('터짐');
		}
	}

	// 실제 AuthGuard 대신 x-user 헤더로 actor를 붙인다
	class HeaderActorGuard implements CanActivate {
		canActivate(ctx: ExecutionContext) {
			const request = ctx.switchToHttp().getRequest<{ headers: Record<string, string | undefined> } & RequestWithActor>();
			const user = request.headers['x-user'];
			if (user) request.actor = { kind: 'user', user_id: Number(user), project_id: null };
			return true;
		}
	}

	@Module({
		imports: [LoggerModule.forRoot({ pinoHttp: [{ autoLogging: false }, { write: (line: string) => lines.push(line) }] })],
		controllers: [BoomController],
		providers: [{ provide: APP_GUARD, useClass: HeaderActorGuard }],
	})
	class BoomModule {}

	beforeAll(async () => {
		const moduleRef = await Test.createTestingModule({ imports: [BoomModule] }).compile();
		app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter(), { bufferLogs: true });
		app.useLogger(app.get(PinoNestLogger));
		app.useGlobalFilters(new HttpExceptionFilter());
		await app.init();
		await app.getHttpAdapter().getInstance().ready();
	});

	afterAll(() => app.close());
	beforeEach(() => {
		lines.length = 0;
	});

	const errorLine = () => lines.map((line) => JSON.parse(line) as { level: number; user_id?: number; err?: { message: string } }).find((entry) => entry.level === 50);

	it('로그인한 요청이면 user_id와 오류 원인이 한 줄에 남는다', async () => {
		const res = await app.getHttpAdapter().getInstance().inject({ method: 'GET', url: '/boom', headers: { 'x-user': '42' } });

		expect(res.statusCode).toBe(500);
		expect(errorLine()).toMatchObject({ user_id: 42, err: { message: '터짐' } });
	});

	it('로그인 없는 요청이면 user_id 없이 오류 원인만 남는다', async () => {
		const res = await app.getHttpAdapter().getInstance().inject({ method: 'GET', url: '/boom' });

		expect(res.statusCode).toBe(500);
		expect(errorLine()).toMatchObject({ err: { message: '터짐' } });
		expect(errorLine()?.user_id).toBeUndefined();
	});
});
