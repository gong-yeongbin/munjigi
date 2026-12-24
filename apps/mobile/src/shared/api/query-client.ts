import { QueryClient } from '@tanstack/react-query';

// 앱 전체가 쓰는 QueryClient 하나. 로그아웃·401 처리가 같은 캐시를 비우려고 모듈로 뺐다
export const queryClient = new QueryClient();
