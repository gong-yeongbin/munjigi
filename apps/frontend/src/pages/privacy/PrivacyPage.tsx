import type { ReactNode } from 'react';
import { PublicLayout } from '@/layout/PublicLayout';

// 개인정보처리방침. 스토어(Play·App Store) 등록에 이 페이지 주소(/privacy)를 쓴다.
// 내용은 실제로 모으는 것과 같아야 한다: 계정은 prisma schema의 user·user_identity, 보존일은 백엔드 plan-limits.ts의 RETENTION_DAYS,
// 서버 로그 14일은 infra/backend/logs.tf, 암호화 대상은 ADR 0008. 이 중 하나가 바뀌면 여기도 고치고 시행일을 올린다
export const EFFECTIVE_DATE = '2026년 12월 28일';
export const OPERATOR = '공영빈';
export const CONTACT_EMAIL = 'youngbin816@gmail.com';

function Section({ id, title, children }: { id?: string; title: string; children: ReactNode }) {
	return (
		<section id={id} className="mt-12">
			<h2 className="text-2xl font-bold tracking-tight">{title}</h2>
			<div className="mt-4 space-y-3 text-[17px] leading-relaxed text-ink-muted">{children}</div>
		</section>
	);
}

const Items = ({ items }: { items: ReactNode[] }) => (
	<ul className="list-disc space-y-2 pl-6">
		{items.map((item, i) => (
			<li key={i}>{item}</li>
		))}
	</ul>
);

const Mail = () => (
	<a href={`mailto:${CONTACT_EMAIL}`} className="text-primary underline-offset-4 hover:underline">
		{CONTACT_EMAIL}
	</a>
);

export function PrivacyPage() {
	return (
		<PublicLayout>
			<article className="wrap pt-[110px] pb-10">
				<div className="mx-auto max-w-[880px]">
					<h1 className="text-[40px] font-bold tracking-tight">개인정보처리방침</h1>
					<p className="mt-4 text-lg text-ink-muted">
						munjigi(이하 “서비스”)는 웹사이트(munjigi.dev)와 모바일 앱에서 이용자의 개인정보를 아래와 같이 처리합니다. 시행일: {EFFECTIVE_DATE}
					</p>

					<Section title="1. 수집하는 개인정보">
						<p>회원 가입과 로그인은 Google 계정으로만 합니다. 이때 Google에서 다음 정보를 받습니다.</p>
						<Items items={['이메일 주소', '이름', '프로필 사진 주소', 'Google 계정 식별자']} />
						<p>서비스를 쓰는 동안 다음 정보가 생기거나 저장됩니다.</p>
						<Items
							items={[
								'이용자가 만든 프로젝트, 소스, 목적지(전달 주소와 이용자가 넣은 헤더), 연결 설정',
								'서비스로 들어온 웹훅 요청: 경로, 쿼리, 헤더, 본문, 보낸 곳의 IP 주소, 받은 시각',
								'목적지로 전달한 결과: 응답 코드, 응답 본문, 오류 내용, 시도 시각',
								'월별 사용량(받은 이벤트 수)',
								'서버 로그(요청 처리 기록과 오류 내용)',
							]}
						/>
						<p>웹훅 요청에 담긴 내용은 이용자가 연결한 외부 서비스가 보낸 것이며, 서비스는 그 내용을 이용자가 정한 목적지로 전달하는 데만 씁니다.</p>
					</Section>

					<Section title="2. 이용 목적">
						<Items
							items={[
								'회원 식별과 로그인 유지',
								'웹훅 수신, 목적지 전달, 재시도, 대시보드에서 기록 조회와 재전송',
								'요금제별 사용량 집계와 한도 적용',
								'장애 대응, 부정 이용 방지, 문의 응대',
							]}
						/>
						<p>광고나 마케팅에 쓰지 않으며, 방문 분석 도구를 쓰지 않습니다.</p>
					</Section>

					<Section title="3. 보유 기간과 파기">
						<Items
							items={[
								'계정 정보와 프로젝트 설정: 회원 탈퇴 때까지. 탈퇴하면 지체 없이 파기합니다.',
								'웹훅 요청과 전달 기록: 요금제별 보존 기간(Starter 3일, Pro 7일)이 지나면 본문·헤더·보낸 IP를 볼 수도 다시 보낼 수도 없게 막고(목록에는 받은 시각과 요청 경로만 남습니다), 프로젝트를 지우거나 회원 탈퇴할 때까지 보관한 뒤 함께 삭제합니다.',
								'서버 로그: 14일 뒤 자동으로 삭제합니다.',
							]}
						/>
						<p>법령에 따라 보존해야 하는 정보가 생기면 그 기간 동안 따로 보관한 뒤 파기합니다. 전자 파일은 복구할 수 없는 방법으로 삭제합니다.</p>
					</Section>

					<Section title="4. 제3자 제공">
						<p>
							이용자의 개인정보를 제3자에게 제공하지 않습니다. 다만 이용자가 직접 설정한 목적지로 웹훅을 전달하는 것은 이용자의 지시에 따른 서비스 동작이며, 법령에 따라 수사기관 등이 적법하게 요구하는 경우에는 예외로
							합니다.
						</p>
					</Section>

					<Section title="5. 처리 위탁과 외부 서비스">
						<Items
							items={[
								'Amazon Web Services: 서버와 데이터베이스 운영(서울 리전)',
								'Google: 로그인 인증(Google 계정 로그인)',
							]}
						/>
					</Section>

					{/* Play 데이터 보안 양식의 "계정 삭제 요청 URL"이 이 절(/privacy#delete-account)을 가리킨다 */}
					<Section id="delete-account" title="6. 이용자의 권리">
						<p>
							이용자는 언제든 자기 개인정보의 열람, 정정, 삭제, 처리 정지를 요청할 수 있습니다. 프로젝트와 그 기록은 대시보드에서 직접 지울 수 있습니다. 회원 탈퇴(계정과 모든 데이터 삭제)는 웹 대시보드의 내 정보 화면이나 앱의 내 정보 화면에서 “계정 삭제”로 직접 할 수 있고, 누르는 즉시 계정·프로젝트·웹훅 기록이 모두 지워지며 Google 계정과의 연결도 해제됩니다. 로그인할 수 없다면 가입한 이메일로 <Mail />에
							요청하면 확인 후 지체 없이 처리합니다.
						</p>
					</Section>

					<Section title="7. 안전성 확보 조치">
						<Items
							items={[
								'모든 통신은 HTTPS로 암호화합니다.',
								'웹훅 요청의 경로·쿼리·헤더·본문·IP 주소, 전달 응답 본문, 목적지 헤더, 서명 비밀값은 AES-256-GCM으로 암호화해 저장합니다.',
								'데이터베이스 접속 정보와 암호화 키는 비밀 저장소에 두고 서비스 서버만 읽습니다.',
							]}
						/>
					</Section>

					<Section title="8. 쿠키와 기기 저장소">
						<p>
							쿠키를 쓰지 않습니다. 로그인 상태를 유지하기 위한 토큰만 웹에서는 브라우저 저장소(localStorage)에, 앱에서는 기기의 보안 저장소에 보관합니다. 로그아웃하면 지워집니다.
						</p>
					</Section>

					<Section title="9. 아동의 개인정보">
						<p>서비스는 만 14세 미만 아동을 대상으로 하지 않으며, 만 14세 미만 아동의 개인정보를 알면서 수집하지 않습니다.</p>
					</Section>

					<Section title="10. 개인정보 보호책임자">
						<Items items={[`책임자: ${OPERATOR}`, <>연락처: <Mail /></>]} />
						<p>개인정보 침해에 대한 신고나 상담은 개인정보침해신고센터(privacy.kisa.or.kr, 국번 없이 118)에도 할 수 있습니다.</p>
					</Section>

					<Section title="11. 변경">
						<p>이 방침을 바꾸면 시행 7일 전에 이 페이지에 알립니다. 이용자의 권리에 중요한 변경은 30일 전에 알립니다.</p>
					</Section>
				</div>
			</article>
		</PublicLayout>
	);
}
