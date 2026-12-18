import { Alert, Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon } from '../components/Icon';
import { LimeToggle } from '../components/LimeToggle';
import { PressableScale } from '../components/PressableScale';
import { useT } from '../i18n';
import type { AppLocale } from '../i18n/translations';
import { requestUpdate, restartToUpdate } from '../services/appUpdate';
import { nextEnabledAlarm, useAlarmStore } from '../store/alarmStore';
import { TRIAL_DAYS, usePremiumStatus, useTrialDaysLeft } from '../store/premiumStore';
import { useRecentsStore } from '../store/recentsStore';
import { useSongsStore } from '../store/songsStore';
import { useSettingsStore } from '../store/settingsStore';
import { useUpdateStore } from '../store/updateStore';
import type { RootStackParamList } from '../navigation/types';
import { colors, fonts, radii } from '../theme/tokens';
import { nextAlarmLabel } from '../utils/alarmLabel';

const LANGUAGES: { id: AppLocale; label: string }[] = [
  { id: 'fr', label: 'Français' },
  { id: 'en', label: 'English' },
  { id: 'ar', label: 'العربية' },
];

export function SettingsScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const insets = useSafeAreaInsets();
  const t = useT();
  const hideBroken = useSettingsStore((s) => s.hideBroken);
  const setHideBroken = useSettingsStore((s) => s.setHideBroken);
  const locale = useSettingsStore((s) => s.locale);
  const setLocale = useSettingsStore((s) => s.setLocale);
  const clearHistory = () => {
    useRecentsStore.getState().clearRecents();
    useSongsStore.getState().clearHistory();
  };
  const alarms = useAlarmStore((s) => s.alarms);
  const nextAlarm = nextEnabledAlarm(alarms);
  const updateStatus = useUpdateStore((s) => s.status);
  const premiumStatus = usePremiumStatus();
  const trialDays = useTrialDaysLeft();
  const updateProgress = useUpdateStore((s) => s.progress);

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <PressableScale onPress={() => navigation.goBack()} style={styles.back}>
          <Icon name="arrow-back" size={20} color={colors.onSurface} />
        </PressableScale>
        <Text style={styles.headerTitle}>{t('settings.title')}</Text>
        <View style={{ width: 36 }} />
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.kicker}>{t('settings.language')}</Text>
        <View style={styles.card}>
          <View style={styles.langRow}>
            {LANGUAGES.map((item) => {
              const active = item.id === locale;
              return (
                <PressableScale
                  key={item.id}
                  onPress={() => setLocale(item.id)}
                  style={[styles.langChip, active ? styles.langChipActive : styles.langChipIdle]}
                >
                  <Text
                    style={[styles.langText, active ? styles.langTextActive : styles.langTextIdle]}
                  >
                    {item.label}
                  </Text>
                </PressableScale>
              );
            })}
          </View>
          <Text style={styles.hint}>{t('settings.languageHint')}</Text>
        </View>

        <Text style={styles.kicker}>{t('alarm.title')}</Text>
        <PressableScale style={styles.row} onPress={() => navigation.navigate('Alarms')}>
          <View style={styles.rowText}>
            <Text style={styles.rowTitle}>{t('alarm.listTitle')}</Text>
            <Text style={styles.rowSub}>
              {nextAlarm ? nextAlarmLabel(nextAlarm, locale, t) : t('alarm.none')}
            </Text>
          </View>
          <Icon name="alarm" size={20} color={colors.primaryFixed} />
        </PressableScale>

        {premiumStatus !== 'free' ? (
          <>
            <Text style={styles.kicker}>{t('premium.title')}</Text>
            <PressableScale
              style={styles.row}
              accessibilityRole="button"
              onPress={() => navigation.navigate('Premium')}
            >
              <View style={styles.rowText}>
                <Text style={styles.rowTitle}>{t('premium.settingsTitle')}</Text>
                <Text style={styles.rowSub}>
                  {premiumStatus === 'owned'
                    ? t('premium.ownedTitle')
                    : premiumStatus === 'trial'
                      ? t('premium.daysLeft', { count: trialDays })
                      : premiumStatus === 'offer'
                        ? t('premium.badgeOffer', { count: TRIAL_DAYS })
                        : t('premium.endedTitle')}
                </Text>
              </View>
              <Icon
                name={premiumStatus === 'ended' ? 'lock' : 'lock-open'}
                size={20}
                color={colors.primaryFixed}
              />
            </PressableScale>
          </>
        ) : null}

        <Text style={styles.kicker}>{t('settings.playback')}</Text>
        <View style={styles.card}>
          <LimeToggle
            value={hideBroken}
            onValueChange={setHideBroken}
            label={t('settings.hideBroken')}
          />
          <Text style={styles.hint}>{t('settings.hideBrokenHint')}</Text>
        </View>

        <Text style={styles.kicker}>{t('settings.data')}</Text>
        <PressableScale
          style={styles.row}
          onPress={() =>
            Alert.alert(t('settings.clearHistoryAlertTitle'), t('settings.clearHistoryAlertBody'), [
              { text: t('settings.cancel'), style: 'cancel' },
              { text: t('settings.clear'), style: 'destructive', onPress: clearHistory },
            ])
          }
        >
          <View>
            <Text style={styles.rowTitle}>{t('settings.clearHistory')}</Text>
            <Text style={styles.rowSub}>{t('settings.clearHistorySub')}</Text>
          </View>
          <Icon name="delete-outline" size={20} color={colors.onSurfaceVariant} />
        </PressableScale>

        <Text style={styles.kicker}>{t('settings.about')}</Text>
        <View style={styles.card}>
          <Text style={styles.rowTitle}>{t('settings.version')}</Text>
          <Text style={styles.rowSub}>{t('settings.aboutBody')}</Text>
        </View>
        {updateStatus !== 'none' ? (
          <PressableScale
            style={styles.row}
            disabled={updateStatus === 'downloading'}
            accessibilityRole="button"
            onPress={() =>
              void (updateStatus === 'downloaded' ? restartToUpdate() : requestUpdate())
            }
          >
            <View style={styles.rowText}>
              <Text style={styles.rowTitle}>
                {updateStatus === 'available'
                  ? t('update.available')
                  : updateStatus === 'downloaded'
                    ? t('update.ready')
                    : updateProgress > 0
                      ? t('update.downloadingPercent', {
                          percent: Math.round(updateProgress * 100),
                        })
                      : t('update.downloading')}
              </Text>
              <Text style={styles.rowSub}>
                {t(updateStatus === 'downloaded' ? 'update.readyBody' : 'update.availableBody')}
              </Text>
            </View>
            <Icon name="system-update" size={20} color={colors.primaryFixed} />
          </PressableScale>
        ) : null}
        <PressableScale style={styles.row} onPress={() => navigation.navigate('Welcome')}>
          <View style={styles.rowText}>
            <Text style={styles.rowTitle}>{t('settings.tutorial')}</Text>
            <Text style={styles.rowSub}>{t('settings.tutorialSub')}</Text>
          </View>
          <Icon name="explore" size={20} color={colors.primaryFixed} />
        </PressableScale>
        <PressableScale
          style={styles.row}
          onPress={() => void Linking.openURL('https://api.radio-browser.info/')}
        >
          <View>
            <Text style={styles.rowTitle}>Radio Browser API</Text>
            <Text style={styles.rowSub}>api.radio-browser.info</Text>
          </View>
          <Icon name="open-in-new" size={18} color={colors.primaryFixed} />
        </PressableScale>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.surfaceContainerLowest,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 10,
  },
  back: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.surfaceContainerLow,
    borderWidth: 1,
    borderColor: colors.white05,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontFamily: fonts.outfit.bold,
    fontSize: 18,
    color: colors.onSurface,
    textAlign: 'left',
  },
  content: {
    padding: 20,
    gap: 12,
    paddingBottom: 48,
  },
  kicker: {
    fontFamily: fonts.hanken.bold,
    fontSize: 11,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    color: colors.primaryFixed,
    marginTop: 8,
    textAlign: 'left',
  },
  card: {
    backgroundColor: colors.surfaceContainerLow,
    borderRadius: radii.xl,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    gap: 8,
  },
  hint: {
    fontFamily: fonts.hanken.regular,
    fontSize: 12,
    color: colors.onSurfaceVariant,
    textAlign: 'left',
  },
  langRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  langChip: {
    minWidth: '30%',
    flexGrow: 1,
    height: 40,
    borderRadius: 99,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    paddingHorizontal: 8,
  },
  langChipActive: {
    backgroundColor: colors.primaryFixed,
    borderColor: colors.primaryFixed,
  },
  langChipIdle: {
    backgroundColor: colors.surfaceContainer,
    borderColor: colors.cardBorder,
  },
  langText: {
    fontFamily: fonts.hanken.bold,
    fontSize: 14,
  },
  langTextActive: {
    color: colors.onPrimaryFixed,
  },
  langTextIdle: {
    color: colors.onSurfaceVariant,
  },
  rowText: {
    flex: 1,
    minWidth: 0,
  },
  row: {
    backgroundColor: colors.surfaceContainerLow,
    borderRadius: radii.xl,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  rowTitle: {
    fontFamily: fonts.outfit.semibold,
    fontSize: 16,
    color: colors.onSurface,
    textAlign: 'left',
  },
  rowSub: {
    fontFamily: fonts.hanken.regular,
    fontSize: 13,
    color: colors.onSurfaceVariant,
    marginTop: 2,
    textAlign: 'left',
  },
});
