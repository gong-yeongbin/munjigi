import { reactNativeConfig } from '@repo/eslint-config/react-native';

// 기능별 구조(ADR 0011): shared는 features·app을, features는 app을 import하지 않는다
export default [
	...reactNativeConfig,
	{
		files: ['src/shared/**/*.{ts,tsx}'],
		rules: { 'no-restricted-imports': ['error', { patterns: ['@/features/*', '@/app/*'] }] },
	},
	{
		files: ['src/features/**/*.{ts,tsx}'],
		rules: { 'no-restricted-imports': ['error', { patterns: ['@/app/*'] }] },
	},
];
