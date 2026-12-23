import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';

// 테스트용 API 호스트. jest.setup.ts가 EXPO_PUBLIC_API_URL로 넣는다
export const API = 'http://api.test';
export const url = (path: string) => `${API}${path}`;

export const project = (id: number, name: string) => ({ id, user_id: 1, name, suspended_at: null });

// 기본 응답. 테스트마다 server.use로 바꾼다
export const server = setupServer(
	http.get(url('/projects'), () => HttpResponse.json({ data: [project(1, 'default')], next_cursor: null })),
	http.post(url('/auth/google'), () => HttpResponse.json({ access_token: 'jwt-google' })),
);
