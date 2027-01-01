# @celis/mobile

The Android and iOS app: Expo SDK 58 (React Native 0.88, Hermes, New Architecture) with Expo Router, in Somali
(default), English and Arabic. Decisions:
[ADR-0022](../../docs/decisions/ADR-0022-expo-foundation.md),
[ADR-0023](../../docs/decisions/ADR-0023-mobile-sign-in.md).

**Expo Go does not work.** MMKV has native code of its own, so the app needs a development build: our own app with
Expo's developer menu in it.

## Prepare the computer (once)

1. Install [Android Studio](https://developer.android.com/studio). It brings the SDK, an emulator and Java.
2. Add to `~/.zshrc`, then open a new terminal:

   ```sh
   export ANDROID_HOME="$HOME/Library/Android/sdk"
   export JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home"
   export PATH="$PATH:$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator"
   ```

3. Make an emulator in Android Studio (Device Manager), or plug in a phone with USB debugging on. `adb devices` lists it.

## Start

```sh
cp apps/mobile/.env.example apps/mobile/.env
pnpm turbo run build --filter='@celis/mobile^...'   # the shared packages
pnpm --filter @celis/api dev                        # the API on port 3000, in its own terminal
adb reverse tcp:3000 tcp:3000                       # lets the phone reach it as localhost
pnpm --filter @celis/mobile android                 # builds and installs the development app, then starts Metro
```

Later `pnpm --filter @celis/mobile start` is enough, until a native module or `app.config.ts` changes. Repeat
`adb reverse` after plugging the phone in again. **Account → Connection to the server** in the app shows whether
`/health/live` answers.

`android/` and `ios/` are written from `app.config.ts` and not committed. Change the config, never these folders. After a
change, `npx expo prebuild --clean -p android` writes them again.

Without Android Studio, Expo can build in the cloud: `pnpm dlx eas-cli build --profile development -p android`.

## How it works

- **Language:** `src/i18n`. The choice is kept in MMKV; the first start takes the phone's language. Texts change at once,
  but the phone turns the screens around only at a start, so a message offers it (`src/components/banners.tsx`).
- **Mirroring:** write `marginStart`, `paddingEnd`, `start`, `textAlign: 'start'`. ESLint refuses "left" and "right"
  (`celis-native/logical-styles`). Arrows get `logical.mirrored()`, phone numbers and codes `<Input isLatin>`.
- **Look:** colours, distances and sizes come from `@celis/ui-tokens` through `src/theme`.
- **API:** `api.request(…)` from `src/lib/api.ts` adds the tokens, device ID and `X-App-Version`, and renews expired tokens.
- **Without internet:** queries with `meta: { persist: true }` are kept in MMKV for 7 days, of lists the first page. Keys of
  the user's own data start with `PRIVATE`, and are removed at sign-out. Raise `CACHE_VERSION` in `src/lib/query.ts` when a
  cached answer changes shape.
- **Secrets:** tokens and device ID are in the Keystore / Keychain (`expo-secure-store`). MMKV is not encrypted.
- **Packages:** add native ones with `pnpm --filter @celis/mobile exec expo install <name>`, which picks the version that
  fits. `pnpm --filter @celis/mobile run doctor` checks them all.

## Login

`src/login` has the steps, `src/lib/session.ts` the state that all screens follow:

| State                 | Tokens  | What people see                                               |
| --------------------- | ------- | ------------------------------------------------------------- |
| `signedOut`           | none    | Everything public                                             |
| `signedIn`            | kept    | Their account too. Access tokens are renewed when they expire |
| `expired`             | removed | Everything public, and a message that offers to sign in again |
| `suspended`, `banned` | kept    | Only a screen that explains it, with "check again"            |

In development the API prints codes and links to its terminal instead of sending them: `[sms:console] to +252…` and
`[email:console] to …`.

### Codes from the SMS

`modules/sms-code` is a small native module around Google's
[SMS User Consent API](https://developers.google.com/identity/sms-retriever/user-consent/request). When an SMS with a code
arrives, Android asks "Allow Celis to read this message?"; one tap fills in the code and signs in. The app has **no SMS
permission**, and the text of our SMS needs nothing special. iPhones offer the code above the keyboard by themselves.

To try it on an emulator with Google Play: ask for a code, then
`adb emu sms send +252611111111 "Celis: your code is 123456"`. The sender must not be in the contacts.

**If you ever want it without the question** (SMS Retriever API), the SMS must end with a hash of 11 characters that
identifies the app. The template is `packages/i18n` → `otpSmsText`. Two things to know first:

- The whole SMS may have [140 bytes](https://developers.google.com/identity/sms-retriever/verify) at most. Our Arabic text
  has 138 without the hash, so it would have to become shorter.
- The hash depends on the package name **and** the signing certificate: development, preview and Google Play each have their
  own. For Google Play, use the certificate of Play Console → App integrity. With a keystore:

  ```sh
  keytool -exportcert -alias <alias> -keystore <file> | xxd -p | tr -d '[:space:]' \
    | (printf '%s ' so.celis.app; cat) | shasum -a 256 | cut -c1-64 | xxd -r -p | base64 | cut -c1-11
  ```

### Links that open the app

| Link                                  | Opens the app                                                               |
| ------------------------------------- | --------------------------------------------------------------------------- |
| `https://<SITE_URL>/auth/email#token` | Once phone and website know each other (below). Until then: the website     |
| `celis://auth/verify#token`           | Always, in every variant. Only for tests: any app may claim such an address |

Emails hold the https link, which also works on phones without the app. To connect app and website:

1. Build the app with `SITE_URL`, and set `MAGIC_LINK_URL` of the API to `<SITE_URL>/auth/email`.
2. Give the website the apps, in `ANDROID_APPS` (`so.celis.app=<SHA-256 of the certificate>`) and `IOS_APPS`
   (`TEAMID.so.celis.app`). `pnpm dlx eas-cli credentials` shows the fingerprint; an app from Google Play is signed with the
   one in Play Console → App integrity. The website then serves `/.well-known/assetlinks.json` and
   `/.well-known/apple-app-site-association`.
3. Check: `adb shell pm verify-app-links --re-verify so.celis.app`, and a little later
   `adb shell pm get-app-links so.celis.app` says `verified`.

In development, test with the token from the API's terminal:
`adb shell am start -a android.intent.action.VIEW -d 'celis-dev://auth/verify#token=<token>'`.

### Login on a phone, by Maestro

`e2e/login.yaml` goes through a first start: language, city, number, code, terms, name. Maestro is not part of the
workspace; [install it](https://docs.maestro.dev) yourself (it needs Java). Then, with the
development app installed on one emulator or phone:

```sh
pnpm --filter @celis/api dev 2>&1 | node apps/mobile/e2e/otp-relay.mjs   # terminal 1: API; hands codes to Maestro
pnpm --filter @celis/mobile start                                        # terminal 2: Metro
adb reverse tcp:3000 tcp:3000 && adb reverse tcp:8081 tcp:8081
maestro test apps/mobile/e2e/login.yaml                                  # terminal 3: in Somali
maestro test -e LANGUAGE=en apps/mobile/e2e/login.yaml
maestro test -e LANGUAGE=ar apps/mobile/e2e/login.yaml
```

Each run signs up a new random number. The API allows 30 codes per hour from one address.

## Builds and updates (EAS)

| Profile       | App                    | For                                 | Update channel |
| ------------- | ---------------------- | ----------------------------------- | -------------- |
| `development` | `so.celis.app.dev`     | Us, with the developer menu         | `development`  |
| `preview`     | `so.celis.app.preview` | Testers: an APK to install directly | `preview`      |
| `production`  | `so.celis.app`         | Google Play (App Bundle), App Store | `production`   |

Once, by hand: `pnpm dlx eas-cli login`, then `eas init` in this folder. Set `EAS_PROJECT_ID`, `EXPO_PUBLIC_API_URL`
and `SITE_URL` (both https) for each environment on expo.dev. Expo keeps the signing keys; none belong in this repository.

`eas update --channel production --environment production` sends JavaScript changes without the store; set
`APP_VARIANT=production` with it. They only reach apps with the same `version`, so **raise `version` in `app.config.ts`
whenever native code changes**: a new native module, a new Expo SDK, or a change of that file.

## Tests

`pnpm --filter @celis/mobile test` runs Jest with React Native Testing Library. Jest does not lay screens out, so the tests
check that only logical styles are used and that the direction is set; look at Arabic on a phone too.
