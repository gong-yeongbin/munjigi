import tseslint from "typescript-eslint";
import reactPlugin from "eslint-plugin-react";
import reactHooksPlugin from "eslint-plugin-react-hooks";
import { baseConfig } from "./base.js";

/**
 * React Native(Expo) 앱용 공유 ESLint 설정.
 * react.js와 같되 DOM 전용인 jsx-a11y와 브라우저 전역 변수는 뺀다.
 *
 * @type {import("eslint").Linter.Config[]}
 * */
export const reactNativeConfig = tseslint.config(
  ...baseConfig,
  {
    files: ["**/*.{ts,tsx,js,jsx}"],
    plugins: {
      react: reactPlugin,
      "react-hooks": reactHooksPlugin,
    },
    languageOptions: {
      parserOptions: {
        ecmaFeatures: {
          jsx: true,
        },
      },
    },
    settings: {
      // react.js와 같은 이유로 버전을 고정한다(eslint-plugin-react의 ESLint 10 감지 문제)
      react: {
        version: "17.0",
      },
    },
    rules: {
      ...reactPlugin.configs.recommended.rules,
      ...reactHooksPlugin.configs.recommended.rules,
      "react/react-in-jsx-scope": "off",
      "react/prop-types": "off",
    },
  },
);
