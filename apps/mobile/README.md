# @celis/mobile

The Android and iOS app: Expo SDK 58 (React Native 0.88, Hermes, New Architecture) with Expo Router, in Somali
(default), English and Arabic. Decisions:
[ADR-0022](../../docs/decisions/ADR-0022-expo-foundation.md),
[ADR-0023](../../docs/decisions/ADR-0023-mobile-sign-in.md),
[ADR-0024](../../docs/decisions/ADR-0024-mobile-browsing.md),
[ADR-0025](../../docs/decisions/ADR-0025-mobile-posting.md).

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
- **Saved listings:** the list is kept like the others, and a listing that was opened is kept only if it is a saved one
  (`persist: 'favorites'`).
- **Low-data mode:** `src/lib/low-data.ts`. Photos stay blurred until a tap. Offered when several answers in a row were slow
  (`src/lib/connection.ts`).
- **Icons:** PNG files made from Lucide. Add a name to `scripts/make-icons.mjs`, then `pnpm --filter @celis/mobile run icons`.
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
| `https://<SITE_URL>/so/listing/<id>…` | The same, with the listing                                                  |
| `celis://listing/<id>`                | Always: the listing                                                         |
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

## Selling

The rules, the drafts and the upload queue are in `@celis/selling`, which the website uses too. `src/selling` adds what only
a phone has:

| File                     | What it does                                                                                       |
| ------------------------ | -------------------------------------------------------------------------------------------------- |
| `runner.tsx`             | Runs as long as the app is open: goes on with every draft as soon as somebody is signed in         |
| `host.ts`                | All open drafts of this person. Screens come and go, drafts stay                                   |
| `drafts.ts`              | Drafts in MMKV, one key per person and listing. Deletes photos that no draft needs any more        |
| `files.ts`               | Photos in `documents/selling`. Drafts hold only the name: iPhones move the folder with each update |
| `compress.ts`            | 1600 px WebP, at most 400 KB, one at a time. `strip-metadata.ts` makes sure that no place is left  |
| `data-guard.ts`          | Low-data mode: asks before photos of more than 3 MB together leave on mobile data                  |
| `phone-api.ts`           | API and uploads. A file goes straight from the disk, never through JavaScript                      |
| `flow.tsx` and the steps | The screens                                                                                        |

A draft is written 50 ms after a change, and at once when the app goes to the background. A chosen photo is kept until its
small version is saved, so the app can be killed at any moment. Uploads do not run while the app is closed; they go on at
the next start.

## Maestro

`e2e/login.yaml` goes through a first start: language, city, number, code, terms, name. `e2e/browse.yaml` does the same,
then searches, filters, opens a listing and gets the phone number. Maestro is not part of the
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

`browse.yaml` needs a Samsung phone in good condition for sale in Mogadishu. An API with 60 demo listings, in throwaway
containers, instead of the one in terminal 1 (port 3000 must be free):

```sh
node apps/api/scripts/staff-env.mjs --port=3000 --messages=/tmp/celis-messages.log --listings=60
tail -n +1 -F /tmp/celis-messages.log | node apps/mobile/e2e/otp-relay.mjs     # in another terminal
maestro test apps/mobile/e2e/browse.yaml
```

`post.yaml` posts something with three photos and kills the app during the upload. It needs a photo storage, which
`slow-storage.mjs` stands in front of, so that the app is certainly killed in the middle and not before or after. The
emulator's language must be English, because the flow taps on Android's own photo picker:

```sh
node apps/mobile/e2e/make-photos.mjs                                           # once: three photos of 12 megapixels
node apps/api/scripts/staff-env.mjs --port=3000 --storage=3197 --messages=/tmp/celis-messages.log
tail -n +1 -F /tmp/celis-messages.log | node apps/mobile/e2e/otp-relay.mjs     # in another terminal
node apps/mobile/e2e/slow-storage.mjs --port=3198 --storage=3197               # in another terminal
adb reverse tcp:3000 tcp:3000 && adb reverse tcp:8081 tcp:8081 && adb reverse tcp:3197 tcp:3198
maestro test apps/mobile/e2e/post.yaml
```

Each run signs up a new random number. The API allows 30 codes per hour from one address.

## Speed

The goal: 60 frames per second in the feed on a phone with 2 GB of memory, at most 15 KB for 20 cards and 25 KB for each
photo. To measure the frames:

1. Use a real cheap phone if there is one. Otherwise, in Android Studio → Device Manager: a phone with a 720 × 1600 screen,
   RAM 2048 MB, VM heap 192 MB, 2 CPU cores. An emulator borrows the computer's graphics card, so it says little about
   drawing, but memory and JavaScript are comparable.
2. Install the app with fast native code and the JavaScript that people get, against an API **with photos**:

   ```sh
   cd apps/mobile
   pnpm exec expo run:android --variant debugOptimized --no-bundler
   EXPO_PUBLIC_MEASURE=1 pnpm exec expo start --dev-client --no-dev --minify
   ```

   The final word has a `preview` build made with `EXPO_PUBLIC_MEASURE=1`.

3. Open the home screen, then run `pnpm --filter @celis/mobile run measure` (with `so.celis.app.preview` at the end for that
   build). It swipes for about 30 seconds and prints late frames, time per frame, frames per second of JavaScript, and memory.

What keeps the list fast: cards have a fixed size that is known before the photo comes, a card is only drawn again when its
listing changes (a test counts this), and text below the cards does not depend on the scroll position.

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
