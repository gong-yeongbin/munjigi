import { useQuery } from '@tanstack/react-query';
import { Navigate, Route, Routes, useLocation } from 'react-router';
import { getMe } from './api/users';
import { ProjectProvider } from './auth/project';
import { getToken } from './auth/token';
import { SCOPE, type Scope, ScopeContext } from './config';
import { RequireAuth } from './auth/RequireAuth';
import { AppShell, Placeholder } from './layout/AppShell';
import { ComingSoon } from './layout/PublicLayout';
import { LandingPage } from './pages/landing/LandingPage';
import { ConnectionsPage } from './pages/connections/ConnectionsPage';
import { DocsPage } from './pages/docs/DocsPage';
import { DeliveriesPage } from './pages/deliveries/DeliveriesPage';
import { DestinationsPage } from './pages/destinations/DestinationsPage';
import { EventsPage } from './pages/events/EventsPage';
import { LoginPage } from './pages/login/LoginPage';
import { MePage } from './pages/me/MePage';
import { PricingPage } from './pages/pricing/PricingPage';
import { ProjectSettingsPage } from './pages/settings/ProjectSettingsPage';
import { SourcesPage } from './pages/sources/SourcesPage';
import { UsagePage } from './pages/usage/UsagePage';

// admin 범위를 푼다. 관리자면 all, 아니면(로그인 전 포함) login. 로그인했는데 아직 내 정보를 못 읽었으면 null(그리지 않는다).
// 키에 토큰을 넣어 계정을 바꿔 로그인하면 앞 사람의 결과를 쓰지 않는다
function useResolvedScope(scope: Scope | 'admin'): Scope | null {
	const token = getToken();
	const me = useQuery({ queryKey: ['me', token], queryFn: getMe, enabled: scope === 'admin' && token !== null });
	if (scope !== 'admin') return scope;
	if (token === null) return 'login';
	if (me.isPending) return null;
	return me.data?.is_admin ? 'all' : 'login';
}

// 라우트 표. 화면이 늘 때마다 한 줄씩. 경로가 바뀌면 key가 바뀌어 .page의 페이드인이 다시 돈다
export function App({ scope: deployed = SCOPE }: { scope?: Scope | 'admin' }) {
	const { pathname } = useLocation();
	const scope = useResolvedScope(deployed);
	if (scope === null) return null;
	return (
		<ScopeContext.Provider value={scope}>
			{/* 정식 주소는 www. apex로 들어와도, 쿼리가 붙어도 같은 주소를 가리킨다. React 19가 head로 올린다 */}
			<link rel="canonical" href={`https://www.munjigi.dev${pathname}`} />
			<div key={pathname} className="page">
				{scope === 'landing' && (
					<Routes>
						<Route path="/" element={<LandingPage />} />
						<Route path="*" element={<Navigate to="/" replace />} />
					</Routes>
				)}
				{scope === 'login' && (
					<Routes>
						<Route path="/" element={<LandingPage />} />
						<Route path="/login" element={<LoginPage />} />
						<Route path="/pricing" element={<PricingPage />} />
						<Route path="/docs" element={<DocsPage />} />
						<Route path="/docs/:chapter" element={<DocsPage />} />
						{/* 대시보드는 아직 열지 않는다. 로그인 뒤에도 랜딩으로 */}
						<Route path="*" element={<Navigate to="/" replace />} />
					</Routes>
				)}
				{scope === 'all' && (
					<Routes>
						<Route path="/" element={<LandingPage />} />
						<Route path="/pricing" element={<PricingPage />} />
						<Route path="/docs" element={<DocsPage />} />
						<Route path="/docs/:chapter" element={<DocsPage />} />
						<Route path="/developers" element={<ComingSoon title="개발자" />} />
						<Route path="/login" element={<LoginPage />} />
						<Route element={<RequireAuth />}>
							<Route
								path="/app"
								element={
									<ProjectProvider>
										<AppShell />
									</ProjectProvider>
								}
							>
								<Route index element={<Navigate to="/app/events" replace />} />
								<Route path="events" element={<EventsPage />} />
								<Route path="deliveries" element={<DeliveriesPage />} />
								<Route path="connections" element={<ConnectionsPage />} />
								<Route path="sources" element={<SourcesPage />} />
								<Route path="destinations" element={<DestinationsPage />} />
								<Route path="settings" element={<ProjectSettingsPage />} />
								<Route path="usage" element={<UsagePage />} />
								<Route path="me" element={<MePage />} />
								<Route path="*" element={<Placeholder />} />
							</Route>
						</Route>
					</Routes>
				)}
			</div>
		</ScopeContext.Provider>
	);
}
