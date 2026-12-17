# El Radyooon

Live radio from around the world. Thousands of stations via [Radio Browser](https://www.radio-browser.info/), local favorites and history, a player with a sleep timer, and UI in French, English, and Arabic. No account, no ads.

Mobile app built with **Expo / React Native** (Android, iOS).

## Features

- Home: trending stations, genres, recently played
- Tuner: turn an FM-style dial through the static until a station locks in
- Explore: search, country, tags, codecs, hide offline streams
- Player: live playback, volume, sleep timer, share
- Local favorites (sort, export) — nothing is uploaded to your own server
- Persistent mini player and lock-screen controls (native build)
- Languages: Français, English, العربية (RTL applies on the next launch)

Stations are not hardcoded. Everything comes from the Radio Browser API.

## Screenshots

| Home | Explore | Player |
| --- | --- | --- |
| ![Home](store-assets/android/01-accueil.png) | ![Explore](store-assets/android/02-explorer.png) | ![Player](store-assets/android/03-lecteur.png) |

## Stack

- Expo SDK 57, React Native 0.86, React 19
- `expo-audio` (background playback and media notification)
- Zustand + AsyncStorage
- React Navigation
- Custom i18n + `expo-localization`

Android / iOS package: `com.elradyooon.app`.

## Requirements

- Node 20.19+ (see `.nvmrc`)
- npm
- For a real Android build: Android SDK (`ANDROID_HOME`) and a **phone** emulator (e.g. Pixel) or a device

Expo Go is not enough for lock-screen controls or the native audio service.

## Install

```bash
git clone https://github.com/louaydhyeb/El-Radyooon.git
cd El-Radyooon
npm install
```

## Run

```bash
npx expo start
```

Native Android build (recommended):

```bash
npx expo run:android --device Pixel_10_Pro
```

iOS:

```bash
npx expo run:ios
```

`android/` and `ios/` are generated (Continuous Native Generation) and gitignored. Do not edit them by hand — use `app.json` and config plugins.

## Scripts

| Command | Purpose |
| --- | --- |
| `npm start` | Metro / Expo |
| `npm run android` | `expo run:android` |
| `npm run ios` | `expo run:ios` |
| `npm run lint` | ESLint |
| `npm run format` | Prettier |

## Quality checks

```bash
npx expo lint
npx tsc --noEmit
```

## Play Store build (EAS)

```bash
npx eas-cli@latest build --platform android --profile production
```

The production profile outputs an AAB, with R8 minify and `mapping.txt`.

## Publishing on Google Play (fastlane)

EAS builds and signs the app; [fastlane](https://docs.fastlane.tools/actions/supply/) publishes it with the texts, release notes and screenshots kept in `fastlane/metadata/android/<language>/`. Use it instead of `eas submit`, which sends only the build.

Set up once:

1. `brew install fastlane`
2. In [Google Cloud](https://console.cloud.google.com/), enable the **Google Play Android Developer API**, create a service account, then a JSON key for it.
3. Save the key as `~/.config/el-radyooon/play-key.json` (or set `PLAY_KEY` to its path). Never commit it.
4. In Play Console, **Users and permissions**, invite the service account's email for this app, with the right to manage releases and the store listing.
5. `fastlane pull` downloads the texts that are online now.

For each version:

1. Raise the version in `app.json`, and write `changelogs/default.txt` in each language (500 characters at most).
2. If screens changed, start an emulator with a **release** build of the app and run `node scripts/store-screenshots.mjs`. Captions are in `fastlane/captions.json`.
3. `npx eas-cli@latest build --platform android --profile production`
4. `fastlane check`, then `fastlane release`

If the build fails on EAS for lack of memory, make it on your computer. It is signed with the same key:

```bash
EAS_LOCAL_BUILD_ARTIFACTS_DIR="$PWD/fastlane/build" npx eas-cli@latest build --platform android --profile production --local
fastlane release aab:fastlane/build/build-<number>.aab
```

Don't use `--output`: the R8 mapping file is written to the same path and replaces the bundle.

| Command | What it does |
| --- | --- |
| `fastlane pull` | Downloads the online texts over the local ones; keeps your phone screenshots |
| `fastlane check` | Checks lengths and image sizes, then has Google validate the listing; publishes nothing |
| `fastlane listing` | Publishes texts and images, without a new build |
| `fastlane internal` | Puts the last EAS build on the internal track, as a draft |
| `fastlane release` | Publishes the last EAS build to 100% of users, with its notes, texts and images |

## Project layout

```
src/
  api/          Radio Browser (DNS failover)
  screens/      Home, Explore, Favorites, Player, Settings
  components/   UI (cards, mini player, nav)
  store/        player, favorites, recents, settings
  i18n/         fr / en / ar + RTL
  services/     expo-audio
```

## Data

- API: [Radio Browser](https://api.radio-browser.info/) (public servers, app User-Agent)
- Favorites, recents, language: AsyncStorage on device only

Some listed streams are dead or unplayable on Android (codec, HTTP, geo-block). “Hide offline” uses Radio Browser’s `lastcheckok` — it is not a guarantee the stream will play.

## License

Personal / project use. Stations and logos belong to their rights holders. See Radio Browser’s terms for the directory API.
