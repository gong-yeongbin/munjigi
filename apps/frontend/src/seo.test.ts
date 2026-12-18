import robots from '../public/robots.txt?raw';
import sitemap from '../public/sitemap.xml?raw';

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
