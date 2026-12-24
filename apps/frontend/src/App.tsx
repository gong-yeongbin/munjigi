import { Navigate, Route, Routes, useLocation } from 'react-router';
import { ProjectProvider } from './auth/project';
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
import { PrivacyPage } from './pages/privacy/PrivacyPage';
import { ProjectSettingsPage } from './pages/settings/ProjectSettingsPage';
import { SourcesPage } from './pages/sources/SourcesPage';
import { UsagePage } from './pages/usage/UsagePage';

// 라우트 표. 화면이 늘 때마다 한 줄씩. 경로가 바뀌면 key가 바뀌어 .page의 페이드인이 다시 돈다
export function App() {
	const { pathname } = useLocation();
	return (
		<>
			{/* 정식 주소는 www. apex로 들어와도, 쿼리가 붙어도 같은 주소를 가리킨다. React 19가 head로 올린다 */}
			<link rel="canonical" href={`https://www.munjigi.dev${pathname}`} />
			<div key={pathname} className="page">
				<Routes>
					<Route path="/" element={<LandingPage />} />
					<Route path="/pricing" element={<PricingPage />} />
					<Route path="/privacy" element={<PrivacyPage />} />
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
			</div>
		</>
	);
}
