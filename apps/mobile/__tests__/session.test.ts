import { renderHook, act } from '@testing-library/react-native';
import { http, HttpResponse } from 'msw';
import { api } from '@/shared/api/client';
import { queryClient } from '@/shared/api/query-client';
import { restoreSession, signIn, signOut, useSession } from '@/features/auth/session';
import { getProjectId, getToken, setProjectId, setToken } from '@/shared/api/token';
import { server, url } from '../test/server';

describe('로그인 상태', () => {
	it('시작 시 토큰이 없으면 signedOut, 있으면 signedIn', async () => {
		const { result } = await renderHook(() => useSession());
		await act(() => restoreSession());
		expect(result.current).toBe('signedOut');
		await setToken('t');
		await act(() => restoreSession());
		expect(result.current).toBe('signedIn');
	});

	it('signIn은 토큰을 저장하고 signedIn', async () => {
		const { result } = await renderHook(() => useSession());
		await act(() => signIn('jwt'));
		expect(await getToken()).toBe('jwt');
		expect(result.current).toBe('signedIn');
	});

	it('signOut은 토큰·선택 프로젝트·Query 캐시를 지우고 signedOut', async () => {
		await signIn('jwt');
		await setProjectId('3');
		queryClient.setQueryData(['projects'], [1]);
		const { result } = await renderHook(() => useSession());
		await act(() => signOut());
		expect(result.current).toBe('signedOut');
		expect(await getToken()).toBeNull();
		expect(await getProjectId()).toBeNull();
		expect(queryClient.getQueryData(['projects'])).toBeUndefined();
	});

	it('401이면 로그아웃한다. 여러 개가 와도 지우는 건 한 번', async () => {
		server.use(http.get(url('/me'), () => HttpResponse.json({ code: 'UNAUTHORIZED', message: 'x' }, { status: 401 })));
		await signIn('jwt');
		const store = jest.requireMock('expo-secure-store') as { deleteItemAsync: jest.Mock };
		store.deleteItemAsync.mockClear();
		await Promise.allSettled([api.get('/me'), api.get('/me')]);
		expect(await getToken()).toBeNull();
		expect(store.deleteItemAsync).toHaveBeenCalledTimes(2); // 토큰·선택 프로젝트 각 한 번
	});

	it('401이 아닌 오류는 토큰을 그대로 둔다', async () => {
		server.use(http.get(url('/boom'), () => HttpResponse.json({}, { status: 500 })));
		await signIn('jwt');
		await expect(api.get('/boom')).rejects.toBeInstanceOf(Error);
		expect(await getToken()).toBe('jwt');
	});
});
