const fs = require('fs');
const path = require('path');
const { AndroidConfig, withAndroidStyles, withDangerousMod } = require('expo/config-plugins');

/**
 * Google Play flags the calls React Native makes to colour the system bars, so an R8 rule in
 * app.json removes them. The theme has to set the same colours for Android 14 and older.
 */
const DARK_SCRIM = '#801B1B1B';
const LIGHT_SCRIM = '#E6FFFFFF';
const TRANSPARENT = '#00000000';

// Same values as React Native's WindowUtil.kt. "night" outranks the version, hence night-v29.
const NAVIGATION_BAR = {
  values: DARK_SCRIM,
  'values-v26': LIGHT_SCRIM,
  'values-night': DARK_SCRIM,
  'values-v29': TRANSPARENT,
  'values-night-v29': TRANSPARENT,
};

const NAVIGATION_BAR_ITEM = {
  _: '@color/system_navigation_bar',
  $: { name: 'android:navigationBarColor' },
};

// React Native's own theme for <Modal>, which has no navigation bar colour.
const MODAL_THEME = {
  $: { name: 'Theme.FullScreenDialog' },
  item: [
    { _: 'true', $: { name: 'android:windowNoTitle' } },
    { _: 'false', $: { name: 'android:windowIsFloating' } },
    { _: '@android:color/transparent', $: { name: 'android:windowBackground' } },
    { _: 'true', $: { name: 'android:windowDrawsSystemBarBackgrounds' } },
    { _: '@android:color/transparent', $: { name: 'android:statusBarColor' } },
    NAVIGATION_BAR_ITEM,
  ],
};

const withThemes = (config) =>
  withAndroidStyles(config, (styles) => {
    const { resources } = styles.modResults;
    const app = resources.style.find((style) => style.$.name === 'AppTheme');
    if (!app) {
      throw new Error('with-system-bar-theme: AppTheme not found in styles.xml');
    }
    app.item = app.item.filter((item) => item.$.name !== NAVIGATION_BAR_ITEM.$.name);
    app.item.push(NAVIGATION_BAR_ITEM);
    resources.style = resources.style.filter((style) => style.$.name !== MODAL_THEME.$.name);
    resources.style.push(MODAL_THEME);
    return styles;
  });

const withColors = (config) =>
  withDangerousMod(config, [
    'android',
    async (mod) => {
      const res = await AndroidConfig.Paths.getResourceFolderAsync(mod.modRequest.projectRoot);
      for (const [folder, color] of Object.entries(NAVIGATION_BAR)) {
        fs.mkdirSync(path.join(res, folder), { recursive: true });
        fs.writeFileSync(
          path.join(res, folder, 'system_bars.xml'),
          `<resources>\n  <color name="system_navigation_bar">${color}</color>\n</resources>\n`,
        );
      }
      return mod;
    },
  ]);

module.exports = (config) => withColors(withThemes(config));
