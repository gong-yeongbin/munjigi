import { http, HttpResponse } from 'msw';
import { api, errorMessage } from '@/shared/api/client';
import { setToken } from '@/shared/api/token';
import { server, url } from '../test/server';

describe('API 클라이언트', () => {
	it('저장된 토큰이 있으면 Bearer를 붙인다', async () => {
		let auth: string | null = 'none';
		server.use(
			http.get(url('/ping'), ({ request }) => {
				auth = request.headers.get('authorization');
				return HttpResponse.json({});
			}),
		);
		await setToken('abc');
		await api.get('/ping');
		expect(auth).toBe('Bearer abc');
	});

	it('토큰이 없으면 Authorization 헤더가 없다', async () => {
		let auth: string | null = 'none';
		server.use(
			http.get(url('/ping'), ({ request }) => {
				auth = request.headers.get('authorization');
				return HttpResponse.json({});
			}),
		);
		await api.get('/ping');
		expect(auth).toBeNull();
	});
});

describe('errorMessage', () => {
	// api 요청이 실제로 받은 오류를 넣는다
	const failWith = async (response: () => Response) => {
		server.use(http.get(url('/fail'), response));
		try {
			await api.get('/fail');
		} catch (error) {
			return errorMessage(error);
		}
		throw new Error('요청이 성공했다');
	};

	it('백엔드 오류 본문의 message를 돌려준다', async () => {
		expect(await failWith(() => HttpResponse.json({ code: 'X', message: '이름이 너무 깁니다.' }, { status: 400 }))).toBe('이름이 너무 깁니다.');
	});
	it('본문에 message가 없으면 기본 문구', async () => {
		expect(await failWith(() => new HttpResponse(null, { status: 500 }))).toBe('요청에 실패했습니다.');
	});
	it('네트워크 오류도 기본 문구', async () => {
		expect(await failWith(() => HttpResponse.error())).toBe('요청에 실패했습니다.');
	});
	it('axios 오류가 아니어도 기본 문구', () => {
		expect(errorMessage('문자열')).toBe('요청에 실패했습니다.');
	});
});
