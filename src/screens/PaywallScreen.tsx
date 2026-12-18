import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  type ImageSourcePropType,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, type IconName } from '../components/Icon';
import { PressableScale } from '../components/PressableScale';
import { useT, type TranslationKey } from '../i18n';
import { buyPremium, preparePaywall, restorePremium } from '../services/premium';
import {
  TRIAL_DAYS,
  usePremiumStatus,
  usePremiumStore,
  useTrialDaysLeft,
  type PremiumFeature,
} from '../store/premiumStore';
import { colors, fonts, radii, typography } from '../theme/tokens';

const MAX_FONT_SCALE = 1.4;

const FEATURES: { id: PremiumFeature; icon: IconName; image: ImageSourcePropType }[] = [
  { id: 'globe', icon: 'public', image: require('../../assets/premium/globe.jpg') },
  { id: 'tuner', icon: 'radio', image: require('../../assets/premium/tuner.jpg') },
  { id: 'board', icon: 'queue-music', image: require('../../assets/premium/board.jpg') },
  { id: 'window', icon: 'nights-stay', image: require('../../assets/premium/window.jpg') },
];

type Props = {
  /** The screen the user wanted. Left out when opened from Settings. */
  feature?: PremiumFeature;
};

/** Offers the trial, then the purchase. `PremiumGate` replaces it as soon as either is done. */
export function PaywallScreen({ feature }: Props) {
  const t = useT();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const status = usePremiumStatus();
  const daysLeft = useTrialDaysLeft();
  const price = usePremiumStore((s) => s.price);
  const pending = usePremiumStore((s) => s.pending);
  const [busy, setBusy] = useState<'buy' | 'restore' | null>(null);
  const [message, setMessage] = useState<TranslationKey | null>(null);

  useEffect(preparePaywall, []);

  const buy = async () => {
    setBusy('buy');
    setMessage(null);
    const result = await buyPremium();
    setBusy(null);
    setMessage(result === 'failed' ? 'premium.failed' : null);
  };
  const restore = async () => {
    setBusy('restore');
    setMessage(null);
    const result = await restorePremium();
    setBusy(null);
    setMessage(
      result === 'failed' ? 'premium.failed' : result === 'none' ? 'premium.restoreNone' : null,
    );
  };

  const shown = FEATURES.find((item) => item.id === feature) ?? FEATURES[0];
  const owned = status === 'owned';
  const offer = status === 'offer';
  const note = pending && !owned ? 'premium.pending' : message;

  return (
    <View style={[styles.screen, { paddingBottom: Math.max(insets.bottom, 12) + 8 }]}>
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <PressableScale
          onPress={() => navigation.goBack()}
          accessibilityRole="button"
          accessibilityLabel={t('premium.close')}
          style={styles.close}
        >
          <Icon name="close" size={22} color={colors.onSurface} />
        </PressableScale>
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        <Image
          source={shown.image}
          style={styles.image}
          accessibilityElementsHidden
          importantForAccessibility="no"
        />
        <View style={styles.text}>
          <Text style={styles.kicker} maxFontSizeMultiplier={MAX_FONT_SCALE}>
            {t('premium.title')}
          </Text>
          <Text
            accessibilityRole="header"
            style={styles.title}
            maxFontSizeMultiplier={MAX_FONT_SCALE}
          >
            {owned
              ? t('premium.ownedTitle')
              : status === 'ended'
                ? t('premium.endedTitle')
                : t('premium.heading')}
          </Text>
          {status === 'trial' ? (
            <Text style={styles.days}>{t('premium.daysLeft', { count: daysLeft })}</Text>
          ) : null}
        </View>
        <View style={styles.features}>
          {FEATURES.map((item) => (
            <View key={item.id} style={styles.feature}>
              <View style={styles.featureIcon}>
                <Icon name={item.icon} size={20} color={colors.primaryFixed} />
              </View>
              <View style={styles.featureText}>
                <Text style={styles.featureTitle}>{t(`${item.id}.title`)}</Text>
                <Text style={styles.featureHint}>{t(`${item.id}.hint`)}</Text>
              </View>
            </View>
          ))}
        </View>
      </ScrollView>

      {owned ? null : (
        <View style={styles.actions}>
          {note ? (
            <Text accessibilityLiveRegion="polite" style={styles.message}>
              {t(note)}
            </Text>
          ) : null}
          {offer ? (
            <PressableScale
              scale={0.98}
              disabled={busy != null}
              onPress={() => usePremiumStore.getState().startTrial()}
              accessibilityRole="button"
              style={[styles.button, styles.primary]}
            >
              <Text style={styles.primaryText} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                {t('premium.tryFree', { count: TRIAL_DAYS })}
              </Text>
            </PressableScale>
          ) : null}
          <PressableScale
            scale={0.98}
            disabled={busy != null || pending}
            onPress={() => void buy()}
            accessibilityRole="button"
            accessibilityState={{ busy: busy === 'buy', disabled: busy != null || pending }}
            style={[
              styles.button,
              offer ? styles.secondary : styles.primary,
              pending && styles.disabled,
            ]}
          >
            {busy === 'buy' ? (
              <ActivityIndicator color={offer ? colors.onSurface : colors.onPrimaryFixed} />
            ) : (
              <Text
                style={offer ? styles.secondaryText : styles.primaryText}
                maxFontSizeMultiplier={MAX_FONT_SCALE}
              >
                {price ? t('premium.unlockPrice', { price }) : t('premium.unlock')}
              </Text>
            )}
          </PressableScale>
          <Text style={styles.note}>
            {offer ? `${t('premium.trialNote', { count: TRIAL_DAYS })} ` : ''}
            {t('premium.onceNote')}
          </Text>
          <PressableScale
            disabled={busy != null}
            onPress={() => void restore()}
            accessibilityRole="button"
            accessibilityState={{ busy: busy === 'restore', disabled: busy != null }}
            style={styles.restore}
          >
            {busy === 'restore' ? (
              <ActivityIndicator color={colors.onSurfaceVariant} />
            ) : (
              <Text style={styles.restoreText}>{t('premium.restore')}</Text>
            )}
          </PressableScale>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.surfaceContainerLowest,
  },
  content: {
    paddingBottom: 16,
  },
  image: {
    width: undefined,
    height: undefined,
    aspectRatio: 1.8,
    marginHorizontal: 20,
    borderRadius: radii.xl,
  },
  header: {
    flexDirection: 'row',
    paddingHorizontal: 20,
    paddingBottom: 12,
  },
  close: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceContainerLow,
    borderWidth: 1,
    borderColor: colors.cardBorder,
  },
  text: {
    paddingHorizontal: 24,
    paddingTop: 20,
    gap: 4,
  },
  kicker: {
    ...typography.labelSm,
    textTransform: 'uppercase',
    color: colors.primaryFixed,
  },
  title: {
    fontFamily: fonts.outfit.bold,
    fontSize: 28,
    lineHeight: 36,
    color: colors.onSurface,
    textAlign: 'left',
  },
  days: {
    ...typography.bodyMd,
    color: colors.primaryFixed,
  },
  features: {
    paddingHorizontal: 24,
    paddingTop: 16,
    gap: 14,
  },
  feature: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  featureIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.limeSoft,
  },
  featureText: {
    flex: 1,
    minWidth: 0,
  },
  featureTitle: {
    fontFamily: fonts.outfit.semibold,
    fontSize: 16,
    color: colors.onSurface,
    textAlign: 'left',
  },
  featureHint: {
    fontFamily: fonts.hanken.regular,
    fontSize: 13,
    color: colors.onSurfaceVariant,
    textAlign: 'left',
  },
  actions: {
    paddingHorizontal: 24,
    paddingTop: 12,
    gap: 10,
  },
  message: {
    ...typography.bodyMd,
    color: colors.dawn,
    textAlign: 'center',
  },
  button: {
    minHeight: 54,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primary: {
    backgroundColor: colors.primaryFixed,
  },
  secondary: {
    borderWidth: 1,
    borderColor: colors.limeBorderStrong,
  },
  disabled: {
    opacity: 0.5,
  },
  primaryText: {
    fontFamily: fonts.hanken.bold,
    fontSize: 16,
    color: colors.onPrimaryFixed,
    textAlign: 'center',
  },
  secondaryText: {
    fontFamily: fonts.hanken.bold,
    fontSize: 16,
    color: colors.onSurface,
    textAlign: 'center',
  },
  note: {
    fontFamily: fonts.hanken.regular,
    fontSize: 12,
    lineHeight: 17,
    color: colors.onSurfaceVariant,
    textAlign: 'center',
  },
  restore: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  restoreText: {
    ...typography.labelLg,
    color: colors.onSurfaceVariant,
  },
});
