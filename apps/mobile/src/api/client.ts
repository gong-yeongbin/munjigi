import axios from 'axios';
import { getToken } from '@/auth/token';

// 백엔드 API 호스트를 직접 부른다(ADR 0009). 401 처리는 auth/session이 붙인다(서로 import하면 순환이라)
export const api = axios.create();

api.interceptors.request.use(async (config) => {
	// 요청 때 읽는다(테스트가 바꿔 끼울 수 있게). 앱 번들에서는 빌드 때 값이 박힌다
	config.baseURL = process.env.EXPO_PUBLIC_API_URL;
	const token = await getToken();
	if (token) config.headers.Authorization = `Bearer ${token}`;
	return config;
});

let onUnauthorized: () => Promise<void> = () => Promise.resolve();
export function setUnauthorizedHandler(handler: () => Promise<void>): void {
	onUnauthorized = handler;
}

// 토큰이 없거나 만료됐다
api.interceptors.response.use(undefined, async (error: unknown) => {
	if (axios.isAxiosError(error) && error.response?.status === 401) await onUnauthorized();
	return Promise.reject(error instanceof Error ? error : new Error(String(error)));
});

export type Page<T> = { data: T[]; next_cursor: string | null };
// 총 건수는 첫 쪽 응답에만 있다(다음 쪽은 null)
export type CountedPage<T> = Page<T> & { total: number | null };

// 백엔드 오류 본문 { code, message }
export type ErrorBody = { code: string; message: string };

export function errorMessage(error: unknown): string {
	if (axios.isAxiosError<ErrorBody>(error) && error.response?.data?.message) return error.response.data.message;
	return '요청에 실패했습니다.';
}
