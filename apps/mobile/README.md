# @celis/mobile

The Android and iOS app: Expo SDK 58 (React Native 0.88, Hermes, New Architecture) with Expo Router, in Somali
(default), English and Arabic. Decisions: [ADR-0022](../../docs/decisions/ADR-0022-expo-foundation.md).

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
`adb reverse` after plugging the phone in again. **Language → Connection to the server** in the app shows whether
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

## Builds and updates (EAS)

| Profile       | App                    | For                                 | Update channel |
| ------------- | ---------------------- | ----------------------------------- | -------------- |
| `development` | `so.celis.app.dev`     | Us, with the developer menu         | `development`  |
| `preview`     | `so.celis.app.preview` | Testers: an APK to install directly | `preview`      |
| `production`  | `so.celis.app`         | Google Play (App Bundle), App Store | `production`   |

Once, by hand: `pnpm dlx eas-cli login`, then `eas init` in this folder. Set `EAS_PROJECT_ID` and `EXPO_PUBLIC_API_URL`
(https) for each environment on expo.dev. Expo keeps the signing keys; none belong in this repository.

`eas update --channel production --environment production` sends JavaScript changes without the store; set
`APP_VARIANT=production` with it. They only reach apps with the same `version`, so **raise `version` in `app.config.ts`
whenever native code changes**: a new native module, a new Expo SDK, or a change of that file.

## Tests

`pnpm --filter @celis/mobile test` runs Jest with React Native Testing Library. Jest does not lay screens out, so the tests
check that only logical styles are used and that the direction is set; look at Arabic on a phone too.
