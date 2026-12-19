import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter, useLocation } from 'react-router';
import { App } from '@/App';
import { Toaster } from '@/components/ui/sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import type { Scope } from '@/config';

// 앱 전체를 main.tsx와 같은 제공자(쿼리·툴팁·토스트)로 그린다. 재시도는 끈다(실패 테스트가 느려진다).
// 공개 범위(SCOPE)와 무관하게 전체 화면을 검사하도록 기본은 all이다
export function renderApp(path: string, { scope = 'all' }: { scope?: Scope | 'admin' } = {}) {
	const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
	return render(
		<QueryClientProvider client={client}>
			<TooltipProvider>
				<MemoryRouter initialEntries={[path]}>
					<App scope={scope} />
					<LocationProbe />
				</MemoryRouter>
				<Toaster />
			</TooltipProvider>
		</QueryClientProvider>
	);
}

// MemoryRouter의 현재 주소를 테스트가 읽게 숨겨 둔다
function LocationProbe() {
	const { search } = useLocation();
	return <output hidden data-testid="location-search">{search}</output>;
}

// 지금 주소의 검색 파라미터(?id=… 등)
export const currentSearch = () => new URLSearchParams(screen.getByTestId('location-search').textContent ?? '');

export function withQuery(children: ReactNode) {
	const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
	return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
