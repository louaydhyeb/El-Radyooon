# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

## Where this project differs from AGENTS.md

- **There is no Expo Router and no `src/app/`.** Navigation is React Navigation, set up in `src/navigation/RootNavigator.tsx` with param types in `src/navigation/types.ts`. Follow that pattern for new screens.
- Use npm (`package-lock.json`), so `npx`, not `bunx`.

## Commands

```bash
npm start                                  # Metro
npx expo run:android --device Pixel_10_Pro # native build (recommended way to run)
npx expo run:ios
npx expo prebuild -p android                # recreates android/; needed after app.json changes
npm run lint                               # ESLint, including Prettier as errors
npm run lint -- --fix
npx tsc --noEmit
npx eas-cli@latest build --platform android --profile production
```

There is no test suite or test runner. Lint and typecheck are the only automated checks.

Expo Go is insufficient: lock-screen controls, audio sampling and the home widget need a native build. Code paths that need them are guarded (`isExpoGo` in `audioService`, `requireOptionalNativeModule` in the widget module).

`eas submit` with the production profile goes straight to the Play Store **production** track as a completed release. Pushing to `main` deploys `docs/` to GitHub Pages.

### Play Store listing (fastlane)

`fastlane release version:1.2.3` replaces `eas submit`. Versions are prepared in advance: `fastlane prepare` keeps the bundle in `fastlane/build/<version>/` and tags the commit it was built from; `release` sends that bundle with the texts, notes and screenshots of the tag, whatever the current branch holds. See the README for the commands.

- So the notes and screenshots must be committed before the build.
- Don't move or delete a `v*` tag, or `fastlane/build/`, of a version that is waiting.

- `release` and `listing` change what everybody sees, and replace the online screenshots. Never run them without the user's explicit go-ahead.
- Texts and images belong to no track: sent along with an internal release, they would go public. That's why `internal` skips them.
- `scripts/store-screenshots.mjs` starts the Premium trial itself, since it erases the app's data.
- `scripts/store-screenshots.mjs` finds buttons by their text in `translations.ts`. Screens that animate all the time (Explore, Home while a radio plays) can't be read by `uiautomator`, so positions are noted beforehand.

## Architecture

El Radyooon is a live radio app with no backend: stations come from the public Radio Browser API, and user data lives only in AsyncStorage.

### Playback

`playerStore` → `audioService` → `expo-audio`. UI, the alarm and the widget should all go through `usePlayerStore`, never drive playback through `audioService` directly.

- `src/services/audioService.ts` is a singleton holding one reused `AudioPlayer`. It reports status back through a single handler registered by `playerStore`. Lock-screen metadata and PCM sampling for the equalizer also live here; components subscribe with `subscribeSpectrum`. On Android, sampling requires the record-audio permission.
- `src/store/playerStore.ts` is the orchestrator. Beyond its Zustand state, it keeps module-level variables (`wantPlaying`, `deadSkip`, `autoNextLock`, `icyToken`, `fadeToken`, `fadeTarget`) that coordinate async work:
  - `wantPlaying` is user intent, as opposed to `isPlaying`, the actual status. Anything that stops playback deliberately must clear it, or the dead-stream watchdog will skip to another station.
  - A stream that errors or buffers for 15s triggers auto-skip to the next queue item, then recents, then favorites, up to a limit. Calls made by auto-skip pass `source: 'auto'` so the skip history isn't reset.
  - Tokens invalidate stale ICY polls and volume fades. Preserve the increment-then-compare pattern.
- Android freezes JS timers while the app is off screen; only native events such as the player's status still arrive. Anything that must happen with the phone locked belongs in `catchUpFrozenTimers()`, as the sleep timer does.
- `src/services/icy.ts` gets artist/title by polling the stream's ICY metadata separately from the audio player.

`startAlarmService()` (`src/services/alarm.ts`) and `startHomeWidgetSync()` (`src/services/homeWidget.ts`) start in `App.tsx` and work by subscribing to stores. Alarms are repeating local notifications (daily, or weekly per selected day):

- Any change to `alarmStore.alarms` reschedules everything through `syncAlarmSchedule()`, which runs serially and must keep a pending snooze.
- On Android, `expo-notifications` only notifies JS while the app is on screen. Otherwise playback starts when the user taps the notification.
- Android 14+ doesn't grant exact-alarm permission by default, so alarms may be delivered late (up to about an hour) until the user allows it. `AlarmsScreen` prompts for it when an alarm is turned on, using the local `modules/exact-alarm/` module, and alarms are rescheduled once it is granted.
- `playerStore.playWithFadeIn()` temporarily lowers the volume; `fadeTarget` holds the user's real one. Stop playback with `pause()`, which restores it.

### Launch and tutorial

`App.tsx` keeps the splash screen until fonts and `settingsStore` are loaded (1.5s at most), then opens `WelcomeScreen` if `welcomeSeen` is false, otherwise `Tabs`. `welcomeSeen` is set on skipping or finishing, not on opening. Settings opens the same screen again, so it must handle both having and not having a screen to go back to.

### In-app updates

`startAppUpdates()` (`src/services/appUpdate.ts`) offers Google Play's flexible update panel through the local `modules/app-update/` module, and `UpdateCard` asks to restart once the download ends.

- It only works in an app installed by the Play Store; elsewhere `check()` rejects and nothing is shown. Test with Play Console's internal app sharing, or by having `createManager()` return Google's `FakeAppUpdateManager`.
- The panel is only offered over `Tabs`, never while an alarm rings. A refused version isn't offered again for 7 days, but stays available in Settings.

### Premium

The globe, tuner, board and window are sold together on Android as `premium`, a one-time product of Play Console, after a free trial of 3 days. Elsewhere (`premiumSold` is false) everything is open.

- `PremiumGate` wraps the four screens in `RootNavigator.tsx`, so every way in is covered. A locked screen isn't mounted; an open one stays open until the user leaves.
- `premiumStore` holds the rules and `src/services/premium.ts` talks to Google. Only a successful "not owned" answer locks again, never an error.
- Purchases must be acknowledged within 3 days or Google refunds them. `refresh()` retries at every launch.
- The trial is saved only on the phone, so erasing the app's data restarts it. Google's device recall would prevent that, but it is a beta for apps that already sell enough.
- `settingsStore.onceFree` marks people who used the app before Premium: they keep the globe and tuner.
- Never import `expo-iap` statically, except for types: it can't start without its native part.

### Stores

- Import `create` from `src/store/create.ts`, **not** from `zustand`. It wraps `createWithEqualityFn` to avoid infinite re-renders under React 19.
- Select raw state slices; don't call methods that build new arrays (such as `sortedStations()`) inside a selector.
- Stores persist under `wave-*` AsyncStorage keys ("Wave" is the old project name). Renaming a key loses users' data. When changing a persisted shape, add a `version` and `migrate` as `settingsStore` does.
- Favorites, recents and lists store full `RadioStation` snapshots, not just UUIDs.

### Radio Browser API

`src/api/radioBrowserApi.ts` discovers servers, shuffles them, and tries each in turn for every request. Raw responses are converted by `mapStation` to the camelCase-ish `RadioStation` type (`src/types/radio.ts`). Servers cache results per query, even for `order: 'random'`; use `getRandomStations()` for a fresh draw. Get the playable URL with `streamUrl()` from `src/utils/station.ts`.

### Living globe

`GlobeScreen` is a Skia shader (`src/components/globe/globeShader.ts`) driven by Reanimated shared values.

- Places are not drawn one by one. `assets/globe/dots.png` stores, per pixel, the direction to the nearest place and must be sampled with `Nearest`; `land.png` stores the distance to the coast and is sampled with `Linear`. `places.json` holds names, time zones and station IDs. Regenerate all three with `node scripts/build-globe-data.mjs` before a release. The `*_RANGE` constants and the map size must match between the script and the shader.
- Per-pixel work is what costs on phones: compute anything constant across the frame in `GlobeCanvas` and pass it as a uniform.
- Station details are fetched on arrival (`src/services/globeStations.ts`), with stations from nearby places appended to the queue for dead streams.
- The globe plays with `source: 'browse'`: a station only reaches recents, song history and the directory's click count after 10 seconds of sound, and auto-skip never leaves its queue.
- "Follow the sun" (`useSunTrip`) is on while `playerStore.travelling` is true. `pause()` and any play with `source: 'user'` turn it off, as does a ringing alarm (which may reuse the radio already playing). Nothing counts as listened to until the trip ends.
- `fadeOut()` leaves the volume at zero for the next `playWithFadeIn()`. If nothing follows, call `undoFadeOut()`.
- `visit` in `GlobeScreen` is a token like the ones in `playerStore`: touching the globe or leaving invalidates a pending start.

### Tuner

`TunerScreen` puts up to 24 stations of a "band" (`src/services/tunerBands.ts`) on an FM scale, with static between them. The logic is in `src/components/tuner/useTuner.ts`.

- `src/utils/dial.ts` places a station at the frequency in its name when it has one ("Mosaïque 94.9"). Other frequencies are made up, but stay the same for a given list.
- It plays with `source: 'browse'`, like the globe.
- The static is a second player inside `audioService` (`setNoise`), mixed over the radio. Its level follows an animation, so it must be stopped explicitly when the app goes off screen or the screen closes: late animation callbacks can otherwise start it again.
- `node scripts/build-tuner-static.mjs` regenerates `assets/tuner/static.wav`.

### The window

`WindowScreen`, opened from the player, shows the sky over the radio playing, above a made-up city whose windows are the equalizer.

- `src/utils/sky.ts` places the sun and the moon. `src/services/stationPlace.ts` finds where a station is: the globe's places, then the directory's coordinates (only if they agree with the country), then the middle of the country. Without a single time zone, no clock is shown.
- `RadioStation.position` is missing from stations saved by older versions, which is different from `null` (the directory has none).
- `windowShader.ts` draws everything. Per-frame values are uniforms computed in `WindowCanvas`; `useCityLights` limits it to 30 pictures a second.

### The board

`BoardScreen` shows songs on air around the world on split flaps. `useSongBoard.ts` feeds it and `songBoard.ts` picks the stations.

- Titles are read from the streams themselves (`fetchStreamSong` in `icy.ts`), about 35 KB each with the burst stations send on connecting. One is read every 5 seconds, every 15 on mobile data, and none once the screen loses focus. Don't raise that without counting the data.
- `src/utils/songFilter.ts` rejects what isn't a song: ads, slogans, codes, programs, recitations. Check changes to it against real stations.
- `flapShader.ts` draws all the flaps. Each row's letters are pixels of a small picture (leaving in red, arriving in green), sampled with `Nearest`; the alphabet in `alphabet.ts` has at most 128 letters. Frames only run while letters turn.
- Writings whose letters aren't in the alphabet (Arabic, Japanese…) are shown as a `Text` over a plain strip.
- It plays with `source: 'browse'`, like the globe. `boardSound` is off by default, and the clatter is never played over a radio.
- `node scripts/build-flap-sound.mjs` regenerates `assets/board/flaps.wav`.

### i18n

- All UI text goes through `src/i18n/translations.ts`. `fr` is the source dictionary and fallback; `en` and `ar` are typed against its keys, so a new key must be added to all three or typecheck fails.
- Use `useT()` in components and `t()` outside React.
- Arabic is RTL. Text changes immediately, but flex layout flips only after relaunch.
- `languages/*.json` is separate: native app metadata, referenced by `locales` in `app.json`.
- Tab route names are French identifiers (`Accueil`, `Explorer`, `Favoris`), not display labels.

### Styling

Dark theme only. Use the tokens in `src/theme/tokens.ts` (`colors`, `typography`, `spacing`, `radii`, `shadows`) with `StyleSheet`, and `src/components/Icon.tsx` for icons.

### Native code

- Root `android/` and `ios/` are generated and gitignored; configure them through `app.json`.
- `modules/` holds hand-written, Android-only local Expo modules (Kotlin). Widget code lives in `modules/home-widget/`.
- Widget taps go to JS when the module is alive. Otherwise `WidgetPlayService` loads the JS without a screen and runs the `WidgetPlay` headless task (`src/services/widgetPlayTask.ts`), registered in `index.ts`. `App` isn't mounted then, so nothing the task needs may depend on `App.tsx`.
- Many stations stream over plain `http://`. Release builds only allow that through `usesCleartextTraffic` under `expo-build-properties` in `app.json`; debug builds always allow it, so a regression won't show in development.
- `plugins/with-gradle-memory.js` raises Gradle's memory limits; without it R8 fails with `OutOfMemoryError: Metaspace`.
- Release builds use R8 with optimization on. A new native library may need keep rules in `extraProguardRules` in `app.json`; keep them narrow, since a broad `-keep` turns optimization off for everything it matches.
- Google Play flags the `Window.setStatusBarColor`/`setNavigationBarColor` calls in React Native and Material. An `-assumenosideeffects` rule in `extraProguardRules` strips them from release builds, and `plugins/with-system-bar-theme.js` sets the same colours in the theme for Android 14 and older. Change one only with the other, and check the bars on an Android 9 and an Android 14 emulator.
