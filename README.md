# El Radyooon

Live radio from around the world. Thousands of stations via [Radio Browser](https://www.radio-browser.info/), local favorites and history, a player with a sleep timer, and UI in French, English, and Arabic. No account, no ads.

Mobile app built with **Expo / React Native** (Android, iOS).

## Features

- Home: trending stations, genres, recently played
- Tuner: turn an FM-style dial through the static until a station locks in
- Premium (Android): the globe, tuner, board and window are free for 3 days, then unlocked by one purchase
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

### Prepare a version

Nothing is sent to Google here. Several versions can wait while `main` moves on.

1. Raise the version in `app.json`, and write `changelogs/default.txt` in each language (500 characters at most).
2. If screens changed, start an emulator with a **release** build of the app and run `node scripts/store-screenshots.mjs`. Captions are in `fastlane/captions.json`.
3. `fastlane check`, then **commit**: the texts and images published are those of the commit that was built.
4. `npx eas-cli@latest build --platform android --profile production`
5. `fastlane prepare` downloads the bundle to `fastlane/build/<version>/` and tags its commit, `v<version>`. `git push origin v<version>` keeps the tag on GitHub too.

EAS deletes its builds after 30 days, and the bundles aren't in git: keep `fastlane/build/`.

### Publish it on a date

1. Once, in Play Console, turn on **Managed publishing** (Publishing overview). Without it, a version goes live as soon as Google approves it.
2. A few days before the date, since reviews can take days: `fastlane release version:1.2.3`
3. On the date, press **Publish** in Play Console.
4. Send the next version only once this one is live, or both are reviewed together.

### Fix a version that is waiting

Google wants a higher build number each time, so a version built after it must be built again.

1. `git switch -c fix-1.2.3 v1.2.3`, fix, commit, build, then `fastlane prepare`. It asks before moving the tag.
2. Bring the fix to `main`, then build and prepare the newer version again.

### Build on this computer

If the build fails on EAS for lack of memory, make it here. It is signed with the same key:

```bash
EAS_LOCAL_BUILD_ARTIFACTS_DIR="$PWD/fastlane/build" npx eas-cli@latest build --platform android --profile production --local
fastlane prepare aab:fastlane/build/build-<number>.aab
```

Don't use `--output`: the R8 mapping file is written to the same path and replaces the bundle.

| Command | What it does |
| --- | --- |
| `fastlane pull` | Downloads the online texts over the local ones; keeps your phone screenshots |
| `fastlane check` | Checks lengths and image sizes, then has Google validate the listing; publishes nothing. `version:1.2.3` checks a prepared version |
| `fastlane prepare` | Freezes the version in `app.json`, or `version:1.2.3`, once EAS has built it; sends nothing |
| `fastlane prepared` | Lists the prepared versions |
| `fastlane listing` | Publishes texts and images, without a new build. Not while a version waits: its features would be announced |
| `fastlane internal` | Puts the last EAS build on the internal track, as a draft |
| `fastlane release version:1.2.3` | Sends a prepared version for 100% of users, with the notes, texts and images it was built with |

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
