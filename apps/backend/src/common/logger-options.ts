import type { Params } from 'nestjs-pino';

// API 서버와 워커가 같은 로그 설정을 쓴다.
// 웹훅 게이트웨이의 제품 가치가 "무슨 일이 있었는지 볼 수 있다"이므로 로그는 처음부터 구조화한다.
// 평문 로그는 CloudWatch Logs Insights에서 목적지별 실패율 같은 집계가 불가능하다.
export function loggerOptions(): Params {
	return {
		pinoHttp: {
			level: process.env.LOG_LEVEL ?? 'info',
			// prod는 CloudWatch가 파싱할 JSON 그대로, 로컬만 사람이 읽을 형태로 바꾼다.
			transport: process.env.NODE_ENV === 'production' ? undefined : { target: 'pino-pretty', options: { singleLine: true } },
			// 요청마다 남는 "request completed" 줄을 끈다. CloudWatch 수집 비용이 요청 수에 비례하고,
			// 웹훅 기록은 DB(이벤트·거부 기록)에 이미 있다. 요청 안에서 남긴 오류 로그에는 req가 계속 붙는다
			autoLogging: false,
			redact: {
				paths: ['req.headers.authorization', 'req.headers.cookie'],
				censor: '[redacted]',
			},
			serializers: { req: scrubRequest },
		},
	};
}

// 요청 로그에서 두 가지를 지운다.
// 쿼리: 발신자가 넣은 개인정보가 있을 수 있어 경로만 남긴다. 쿼리는 이벤트에 저장되어 있다.
// 소스 slug: 서명 없는 소스에서는 URL이 유일한 보호막이라 앞 4자만 남기고 가린다.
export function scrubRequest<T extends { url: string; query?: unknown }>(req: T): T {
	const mark = req.url.indexOf('?');
	const path = mark < 0 ? req.url : req.url.slice(0, mark);
	req.url = path.replace(/^(\/in\/[^/]{0,4})[^/]*/, '$1****');
	req.query = undefined;
	return req;
}
