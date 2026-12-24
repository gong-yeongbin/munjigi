// 받은 헤더를 `키: 값` 줄로. 배열 값은 `, `로 잇는다(웹 EventSheet와 같다)
export const headerLines = (headers: Record<string, string | string[]>) => Object.entries(headers).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : v}`);

export const requestLine = (e: { method: string; path: string; query: string }) => `${e.path || '/'}${e.query ? `?${e.query}` : ''}`;

export const bytes = (size: number) => `${size.toLocaleString()} B`;
