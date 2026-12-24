// 루트 package.json은 @repo/eslint-config에 의존하지 않아 패키지 이름으로는 못 찾는다. 파일을 직접 가리킨다
import { prettierConfig } from './packages/eslint-config/prettier.js';

export default prettierConfig;
