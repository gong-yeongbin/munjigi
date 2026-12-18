import html from '../index.html?raw';
import robots from '../public/robots.txt?raw';
import sitemap from '../public/sitemap.xml?raw';

// 모든 경로가 같이 쓰는 index.html의 검색·미리보기 제목. 키워드를 앞에 둔다
describe('index.html', () => {
	const TITLE = '웹훅 게이트웨이 munjigi — 유실 없이 받고 자동 재시도';
	const doc = new DOMParser().parseFromString(html, 'text/html');
	const meta = (selector: string) => doc.head.querySelector(selector)?.getAttribute('content');

	it('title과 og:title은 웹훅 키워드가 앞에 오는 같은 문구다', () => {
		const titles = doc.head.querySelectorAll('title');
		expect(titles).toHaveLength(1);
		expect(titles[0]?.textContent).toBe(TITLE);
		expect(meta('meta[property="og:title"]')).toBe(TITLE);
	});

	it('description은 그대로다', () => {
		expect(meta('meta[name="description"]')).toBe('외부 서비스의 웹훅을 대신 받아 저장하고, 서버가 답할 때까지 재시도하며 전달합니다.');
	});
});

// public/의 검색엔진용 파일. 빌드가 그대로 dist/ 루트에 복사한다
describe('robots.txt', () => {
	it('대시보드·로그인·API는 막고 sitemap 위치를 알린다', () => {
		const lines = robots.split('\n').map((l) => l.trim());
		expect(lines).toEqual(
			expect.arrayContaining([
				'User-agent: *',
				'Disallow: /app',
				'Disallow: /login',
				'Disallow: /api/',
				'Sitemap: https://www.munjigi.dev/sitemap.xml',
			]),
		);
	});
});

describe('sitemap.xml', () => {
	it('메인 주소 하나만 담는다', () => {
		const doc = new DOMParser().parseFromString(sitemap, 'application/xml');
		expect(doc.getElementsByTagName('parsererror')).toHaveLength(0);
		expect(doc.documentElement.localName).toBe('urlset');
		expect(doc.documentElement.namespaceURI).toBe('http://www.sitemaps.org/schemas/sitemap/0.9');
		const urls = doc.getElementsByTagName('url');
		expect(urls).toHaveLength(1);
		expect(urls[0]?.getElementsByTagName('loc')[0]?.textContent).toBe('https://www.munjigi.dev/');
		expect(doc.getElementsByTagName('lastmod')).toHaveLength(0);
	});
});
