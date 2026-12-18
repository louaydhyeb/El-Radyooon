/**
 * Takes the Play Store screenshots on an Android emulator and frames them with the captions of
 * fastlane/captions.json, into fastlane/metadata/android/<language>/images/phoneScreenshots.
 *
 * Usage: node scripts/store-screenshots.mjs [language...]     e.g. fr-FR ar
 *        node scripts/store-screenshots.mjs --frame-only      after changing only the captions
 *
 * Needs a running emulator with the RELEASE app installed, and Google Chrome. The app's data on
 * the emulator is erased. Real phones are never touched.
 */
import { execFileSync } from 'node:child_process';
import { Buffer } from 'node:buffer';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

const APP = 'com.elradyooon.app';
/**
 * Store language → the app's dictionary, the phone language, which also sets the country, and part
 * of the name of the station to show, a popular one of that country whose logo loads.
 */
const LANGUAGES = {
  'fr-FR': { dictionary: 'fr', locale: 'fr-FR', station: 'France Culture' },
  'en-US': { dictionary: 'en', locale: 'en-US', station: 'Classic Vinyl' },
  ar: { dictionary: 'ar', locale: 'ar-TN', station: 'Radio Misk' },
};
/** In the order of the store, which takes 8 at most: the settings have a caption but no room. */
const SCREENS = ['home', 'globe', 'board', 'window', 'tuner', 'player', 'explore', 'favorites'];
/** Stations passed on the way that are also made favorites. */
const FAVORITES = 3;
const MAX_STATIONS = 26;
const WIDTH = 1440;
const HEIGHT = 2560;
const STATUS_BAR = 0.054;
/** Of the Pixel 10 Pro emulator, which the fixed positions below are for. */
const SCREEN_WIDTH = 1280;
const CHROME_TRIES = 3;
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const ADB = process.env.ANDROID_HOME
  ? join(process.env.ANDROID_HOME, 'platform-tools/adb')
  : join(homedir(), 'Library/Android/sdk/platform-tools/adb');

const RAW = resolve('store-assets/android/raw');
const captions = JSON.parse(readFileSync('fastlane/captions.json', 'utf8'));

const wait = (ms) => new Promise((done) => setTimeout(done, ms));

async function loadDictionaries() {
  const source = readFileSync('src/i18n/translations.ts', 'utf8').replace(/^import .*$/gm, '');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}

function findEmulator() {
  const devices = execFileSync(ADB, ['devices'], { encoding: 'utf8' });
  const serial = devices.match(/^(emulator-\d+)\tdevice$/m)?.[1];
  if (!serial) {
    throw new Error('No emulator is running. Start one, for example Pixel_10_Pro.');
  }
  return serial;
}

function createPhone(serial) {
  const adb = (...args) =>
    execFileSync(ADB, ['-s', serial, ...args], { maxBuffer: 64 * 1024 * 1024, stdio: 'pipe' });
  const shell = (...args) => adb('shell', ...args).toString();
  if (!shell('pm', 'list', 'packages', APP).includes(APP)) {
    throw new Error(`${APP} is not installed on ${serial}.`);
  }
  if (shell('dumpsys', 'package', APP).includes('DEBUGGABLE')) {
    throw new Error(`${serial} has a debug build of the app. Install a release one.`);
  }

  const unescape = (text) =>
    text
      .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
      .replace(/&quot;/g, '"')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&amp;/g, '&');

  /** Centres of the elements whose text or label passes the test. */
  const find = (matches) => {
    let xml;
    try {
      // A failed dump leaves the previous screen's file, with a success code.
      shell('rm', '-f', '/sdcard/ui.xml');
      shell('uiautomator', 'dump', '/sdcard/ui.xml');
      xml = shell('cat', '/sdcard/ui.xml');
    } catch {
      return [];
    }
    return [...xml.matchAll(/<node [^>]*>/g)].flatMap(([node]) => {
      const read = (name) => unescape(node.match(new RegExp(` ${name}="([^"]*)"`))?.[1] ?? '');
      const [left, top, right, bottom] = read('bounds').match(/\d+/g)?.map(Number) ?? [];
      const found = [read('text'), read('content-desc')].some((text) => text && matches(text));
      return found && right > left && bottom > top
        ? [{ x: Math.round((left + right) / 2), y: Math.round((top + bottom) / 2) }]
        : [];
    });
  };

  const waitFor = async (label, { seconds = 30, partial = false } = {}) => {
    const matches = (text) => (partial ? text.includes(label) : text === label);
    for (const end = Date.now() + seconds * 1000; Date.now() < end; await wait(500)) {
      const found = find(matches);
      if (found.length) {
        return found;
      }
    }
    throw new Error(`"${label}" did not appear on screen.`);
  };

  const tapAt = ({ x, y }) => shell('input', 'tap', String(x), String(y));
  const tap = async (label, options) => {
    const [first] = await waitFor(label, options);
    tapAt(first);
    await wait(1200);
  };
  const capture = (file) => writeFileSync(file, adb('exec-out', 'screencap', '-p'));
  const back = async () => {
    shell('input', 'keyevent', 'BACK');
    await wait(1200);
  };
  return { shell, find, waitFor, tap, tapAt, capture, back };
}

async function takeScreenshots(phone, language, text) {
  const folder = join(RAW, language);
  mkdirSync(folder, { recursive: true });
  const shoot = (screen) => {
    phone.capture(join(folder, `${screen}.png`));
    console.log(`  ${language} ${screen}`);
  };
  const { shell, find, waitFor, tap, tapAt, back } = phone;

  shell('pm', 'clear', APP);
  shell('cmd', 'locale', 'set-app-locales', APP, '--locales', LANGUAGES[language].locale);
  for (const permission of ['RECORD_AUDIO', 'POST_NOTIFICATIONS']) {
    shell('pm', 'grant', APP, `android.permission.${permission}`);
  }
  shell('am', 'start', '-n', `${APP}/.MainActivity`);
  await tap(text['welcome.skip']);

  await waitFor(text['board.title']);
  // For the stations below, which may be under the edge of the screen.
  await wait(8000);

  // Home can't be read once a radio animates it, so its buttons are located beforehand.
  const spots = {};
  for (const key of ['nav.home', 'nav.explore', 'nav.favorites', 'board.title', 'globe.title']) {
    // The lowest one: in Arabic, hearts have the same label as the favorites tab.
    spots[key] = (await waitFor(text[key])).sort((a, b) => b.y - a.y)[0];
  }
  const open = async (key, ms) => {
    tapAt(spots[key]);
    await wait(ms);
  };

  // Started from the tuner, whose card says when there is sound and leads to the player.
  await tap(text['tuner.title']);
  // The app's data was erased, so Premium is locked. The trial opens it all.
  await tap(text['premium.tryFree'].replace('{count}', '3'));
  await wait(3000);
  const { station } = LANGUAGES[language];
  for (let passed = 1; ; passed += 1) {
    await tap(text['tuner.next']);
    const found = find((name) => name.includes(station)).length > 0;
    if (found || passed <= FAVORITES) {
      await tap(text['globe.favorite']);
    }
    if (found) {
      break;
    }
    if (passed > MAX_STATIONS) {
      throw new Error(`"${station}" is not on the tuner. Choose another station for ${language}.`);
    }
  }
  await waitFor(text['player.pause'], { seconds: 60 });
  await wait(6000);
  shoot('tuner');
  await tap(text['globe.openPlayer'], { partial: true });
  await wait(9000);
  shoot('player');
  // The moving equalizer keeps the player from being read: its button is mirrored in Arabic.
  const windowButton = { x: 1054, y: 240 };
  const mirrored = LANGUAGES[language].dictionary === 'ar';
  tapAt(mirrored ? { ...windowButton, x: SCREEN_WIDTH - windowButton.x } : windowButton);
  await wait(7000);
  shoot('window');
  await back();
  await back();
  await back();

  await wait(2000);
  shoot('home');
  await open('nav.explore', 6000);
  shoot('explore');
  await open('nav.favorites', 3000);
  shoot('favorites');
  await open('nav.home', 1500);
  // Long enough to fill every line, then for the radio of the touched one to start.
  await open('board.title', 20_000);
  tapAt({ x: 500, y: 900 });
  await wait(10_000);
  shoot('board');
  await back();

  await open('globe.title', 0);
  await wait(3000);
  shell('input', 'swipe', '640', '1200', '660', '1210', '600');
  await wait(3000);
  await waitFor(text['player.pause'], { seconds: 60 });
  await wait(5000);
  shoot('globe');
  shell('am', 'force-stop', APP);
}

const fileUrl = (path) => pathToFileURL(resolve(path)).href;
const font = (family, folder, file, weight) =>
  `@font-face { font-family: ${family}; font-weight: ${weight};
    src: url("${fileUrl(`node_modules/@expo-google-fonts/${folder}/${file}.ttf`)}"); }`;

function page(language, screen) {
  const [kicker, title, line] = captions[language][screen];
  const rtl = LANGUAGES[language].dictionary === 'ar';
  return `<!doctype html><html lang="${language}" dir="${rtl ? 'rtl' : 'ltr'}"><meta charset="utf-8">
<style>
${font('Outfit', 'outfit/500Medium', 'Outfit_500Medium', 500)}
${font('Hanken', 'hanken-grotesk/700Bold', 'HankenGrotesk_700Bold', 700)}
* { margin: 0; box-sizing: border-box; }
body { width: ${WIDTH}px; height: ${HEIGHT}px; overflow: hidden; background:
  radial-gradient(ellipse 620px 480px at 50% 120px, #2c3319 30%, transparent 100%) #0e0e12;
  text-align: center; font-family: Outfit, "Geeza Pro", sans-serif; }
header { height: 400px; display: flex; flex-direction: column; align-items: center;
  justify-content: center; }
.kicker { display: flex; align-items: center; gap: 14px; color: #c6f340; font-size: 31px;
  font-weight: 500; text-transform: uppercase; letter-spacing: ${rtl ? 0 : 5}px; }
.bars { display: flex; align-items: flex-end; gap: 4px; height: 27px; }
.bars i { width: 9px; border-radius: 5px; background: #c6f340; }
h1 { margin: 10px 0 14px; white-space: pre-line; color: #e4e1e7; font: 700 88px/98px Hanken,
  "Geeza Pro", sans-serif; letter-spacing: ${rtl ? 0 : -1}px; }
p { color: #c4c9af; font-size: 33px; }
.phone { position: absolute; top: 400px; left: 200px; width: 1040px; height: 2116px;
  overflow: hidden; border: 8px solid #1f1f23; border-radius: 62px; background: #0e0e12;
  box-shadow: 0 0 70px rgba(0, 0, 0, 0.6); }
.phone img { position: absolute; left: 0; width: 100%; transform: translateY(-${STATUS_BAR * 100}%); }
</style>
<header><div class="kicker"><span class="bars"><i style="height:17px"></i><i style="height:27px"></i>
<i style="height:21px"></i></span>${kicker}</div><h1>${title}</h1><p>${line}</p></header>
<div class="phone"><img src="${fileUrl(join(RAW, language, `${screen}.png`))}"></div></html>`;
}

/** Headless Chrome sometimes hangs, so it gets a few tries, each with a new profile. */
function render(html, image, work) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      execFileSync(
        CHROME,
        [
          '--headless',
          '--disable-gpu',
          '--hide-scrollbars',
          '--no-first-run',
          '--allow-file-access-from-files',
          '--force-device-scale-factor=1',
          `--user-data-dir=${mkdtempSync(join(work, 'chrome-'))}`,
          `--window-size=${WIDTH},${HEIGHT}`,
          `--screenshot=${image}`,
          pathToFileURL(html).href,
        ],
        { stdio: 'ignore', timeout: 30_000, killSignal: 'SIGKILL' },
      );
      if (existsSync(image)) {
        return;
      }
    } catch (error) {
      if (attempt === CHROME_TRIES) {
        throw error;
      }
    }
    if (attempt === CHROME_TRIES) {
      throw new Error(`Chrome did not write ${image}.`);
    }
  }
}

function frame(language) {
  const output = resolve('fastlane/metadata/android', language, 'images/phoneScreenshots');
  const work = mkdtempSync(join(tmpdir(), 'store-screenshots-'));
  const images = join(work, 'images');
  mkdirSync(images);
  SCREENS.forEach((screen, index) => {
    const html = join(work, 'page.html');
    writeFileSync(html, page(language, screen));
    render(html, join(images, `${index + 1}_${screen}.png`), work);
  });
  // Only now, so that a failure leaves the previous images alone.
  rmSync(output, { recursive: true, force: true });
  cpSync(images, output, { recursive: true });
  rmSync(work, { recursive: true, force: true });
  console.log(`${language}: ${SCREENS.length} images in ${output}`);
}

const args = process.argv.slice(2);
const frameOnly = args.includes('--frame-only');
const named = args.filter((arg) => !arg.startsWith('--'));
const unknown = named.filter((language) => !LANGUAGES[language]);
if (unknown.length) {
  throw new Error(`Unknown language: ${unknown.join(', ')}. Use ${Object.keys(LANGUAGES)}.`);
}
const languages = named.length ? named : Object.keys(LANGUAGES);

if (!frameOnly) {
  const phone = createPhone(findEmulator());
  const dictionaries = await loadDictionaries();
  for (const language of languages) {
    await takeScreenshots(phone, language, dictionaries[LANGUAGES[language].dictionary]);
    frame(language);
  }
} else {
  languages.forEach(frame);
}
