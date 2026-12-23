// 테스트는 jest-expo(ADR 0009). 커버리지 4지표 90% 미만이면 실패한다(루트 CLAUDE.md "완료 기준")
module.exports = {
	preset: 'jest-expo',
	collectCoverageFrom: ['src/**/*.{ts,tsx}'],
	coverageThreshold: {
		global: { lines: 90, branches: 90, functions: 90, statements: 90 },
	},
};
