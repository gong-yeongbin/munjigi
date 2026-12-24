// 테스트는 jest-expo(ADR 0009). 커버리지 4지표 90% 미만이면 실패한다(루트 CLAUDE.md "완료 기준")
const { transform, transformIgnorePatterns } = require('jest-expo/jest-preset');

module.exports = {
	preset: 'jest-expo',
	globalSetup: '<rootDir>/jest.global-setup.js',
	setupFilesAfterEnv: ['<rootDir>/jest.setup.ts'],
	// MSW와 그 의존성이 쓰는 ESM 파일(.mjs, 그리고 .js인 until-async)도 babel로 변환한다
	transform: { ...transform, '\\.mjs$': transform['\\.[jt]sx?$'] },
	transformIgnorePatterns: transformIgnorePatterns.map((pattern, i) => (i === 0 ? `${pattern.replace('(?!(', '(?!(until-async|')}(?!.*\\.mjs$)` : pattern)),
	collectCoverageFrom: ['src/**/*.{ts,tsx}'],
	coverageThreshold: {
		global: { lines: 90, branches: 90, functions: 90, statements: 90 },
	},
};
