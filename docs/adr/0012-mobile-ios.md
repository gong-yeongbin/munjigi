# 0012. 모바일 앱 iOS 빌드와 TestFlight 배포

- 상태: 채택
- 0009의 앱을 iOS로도 빌드한다. 범위, 화면, 로그인 방식(구글만)은 0009·0010 그대로다.

## 배경

- 0009는 플랫폼을 Android로 정하지 않았지만, 실제 설정(`app.json`, `eas.json`, `deploy-mobile.yml`)은 Android만 있었다.
- 화면 코드는 플랫폼별 분기 없이 React Native 공용 요소만 쓴다. 앱 코드에서 iOS에 따로 필요한 것은 구글 로그인 설정뿐이다.
- `@react-native-google-signin`은 Firebase 설정 파일 없이 쓸 때 iOS에서 두 값이 필요하다. 하나는 `configure`에 넘기는 iOS client ID, 다른 하나는 Info.plist에 넣는 URL scheme이다. scheme은 iOS client ID를 뒤집은 값이다.
- App Store 심사 지침 4.8은 구글 같은 외부 로그인만 제공하는 앱에 개인정보를 덜 받는 다른 로그인(보통 Sign in with Apple)을 같이 두도록 요구한다. 지금 앱은 구글 로그인뿐이다.

## 결정

- iOS 번들 ID는 Android 패키지와 같은 `dev.munjigi.app`이다.
- iOS client ID는 `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` 한 곳에 둔다. 웹 client ID처럼 `eas.json` 프로필 `env`에 넣는다. `app.config.ts`가 이 값을 뒤집어 구글 로그인 플러그인의 `iosUrlScheme`으로 넣는다. 값이 없으면 `app.json`을 그대로 쓴다. 백엔드는 토큰 audience를 웹 client ID로 검증하므로 바꾸지 않는다.
- 배포 범위는 시뮬레이터와 TestFlight 내부 테스트까지다. App Store 출시는 이 결정에 포함하지 않는다.
- `deploy-mobile.yml`은 플랫폼을 고른다(android, ios). iOS preview는 등록한 기기에만 까는 ad hoc 빌드, production은 TestFlight 제출이다.
- iOS 서명 인증서·프로비저닝 프로필·App Store Connect API 키는 EAS가 보관한다. GitHub secret을 따로 두지 않는다.
- `build` 태스크의 번들 확인(`expo export`)은 Android와 iOS를 둘 다 한다.
- `ITSAppUsesNonExemptEncryption`은 `false`로 둔다. 앱은 OS가 주는 HTTPS 말고는 암호화를 쓰지 않는다. 이 값이 없으면 TestFlight에 올릴 때마다 수출 규정 질문에 답해야 한다.

## 결과

- 기기 설치와 TestFlight에는 Apple Developer Program 가입(연 $99)이 필요하다. 시뮬레이터(`pnpm ios`)는 Xcode만 있으면 된다.
- iOS 서명 정보는 Apple 로그인이 필요해서 비대화형 CI가 처음 만들 수 없다. 한 번은 로컬에서 `eas credentials -p ios`로 만든다.
- TestFlight 제출 전에 App Store Connect에 앱을 만들고, 그 ID를 `eas.json` `submit.production.ios.ascAppId`에 넣는다.
- App Store에 출시하려면 지침 4.8 때문에 Sign in with Apple 같은 두 번째 로그인이 필요하다. 백엔드에 Apple ID 토큰 검증이 들어가므로 새 ADR로 정한다.
- 화면을 iOS에서 돌려 본 적이 없다. 안전 영역, 키보드, 시트 동작은 시뮬레이터에서 확인한다.
- `app.json`에 없는 설정이 `app.config.ts`에서 생긴다. 앱 설정을 볼 때 두 파일을 같이 본다.
