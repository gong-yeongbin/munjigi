import * as SecureStore from 'expo-secure-store';
import { clearProjectId, clearToken, getProjectId, getToken, setProjectId, setToken } from '@/shared/api/token';

describe('토큰 보관', () => {
	it('토큰: SecureStore에 저장한 값을 읽고, 지우면 null', async () => {
		await setToken('jwt');
		expect(SecureStore.setItemAsync).toHaveBeenCalledWith('munjigi.token', 'jwt');
		expect(await getToken()).toBe('jwt');
		expect(SecureStore.getItemAsync).toHaveBeenCalledWith('munjigi.token');
		await clearToken();
		expect(SecureStore.deleteItemAsync).toHaveBeenCalledWith('munjigi.token');
		expect(await getToken()).toBeNull();
	});

	it('선택 프로젝트 ID: SecureStore에 저장한 값을 읽고, 지우면 null', async () => {
		await setProjectId('7');
		expect(SecureStore.setItemAsync).toHaveBeenCalledWith('munjigi.project', '7');
		expect(await getProjectId()).toBe('7');
		await clearProjectId();
		expect(SecureStore.deleteItemAsync).toHaveBeenCalledWith('munjigi.project');
		expect(await getProjectId()).toBeNull();
	});

	it('토큰과 프로젝트 ID는 따로 지워진다', async () => {
		await setToken('jwt');
		await setProjectId('7');
		await clearProjectId();
		expect(await getToken()).toBe('jwt');
		await setProjectId('8');
		await clearToken();
		expect(await getProjectId()).toBe('8');
	});
});
