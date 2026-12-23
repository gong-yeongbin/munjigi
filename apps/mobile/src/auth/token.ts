import * as SecureStore from 'expo-secure-store';

// 로그인 토큰(JWT 7일)과 고른 프로젝트 ID. 기기의 보안 저장소에 둔다(ADR 0009)
const TOKEN = 'munjigi.token';
const PROJECT = 'munjigi.project';

export const getToken = (): Promise<string | null> => SecureStore.getItemAsync(TOKEN);
export const setToken = (token: string): Promise<void> => SecureStore.setItemAsync(TOKEN, token);
export const clearToken = (): Promise<void> => SecureStore.deleteItemAsync(TOKEN);

export const getProjectId = (): Promise<string | null> => SecureStore.getItemAsync(PROJECT);
export const setProjectId = (id: string): Promise<void> => SecureStore.setItemAsync(PROJECT, id);
export const clearProjectId = (): Promise<void> => SecureStore.deleteItemAsync(PROJECT);
