import { useEffect } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, type IconName } from '../components/Icon';
import { PressableScale } from '../components/PressableScale';
import { useT } from '../i18n';
import type { TranslationKey } from '../i18n/translations';
import type { RootStackParamList } from '../navigation/types';
import { buyPremium, restorePremium } from '../services/premium';
import { isUnlocked, usePremiumStore, type PremiumFeature } from '../store/premiumStore';
import { colors, fonts, radii } from '../theme/tokens';

const FEATURES: { id: PremiumFeature; icon: IconName; label: TranslationKey }[] = [
  { id: 'Globe', icon: 'public', label: 'premium.globe' },
  { id: 'Board', icon: 'queue-music', label: 'premium.board' },
  { id: 'Tuner', icon: 'radio', label: 'premium.tuner' },
  { id: 'Window', icon: 'nights-stay', label: 'premium.window' },
];

export function PremiumScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const feature = useRoute<RouteProp<RootStackParamList, 'Premium'>>().params?.feature;
  const insets = useSafeAreaInsets();
  const t = useT();
  const owned = usePremiumStore((s) => s.owned);
  const grandfathered = usePremiumStore((s) => s.grandfathered);
  const pending = usePremiumStore((s) => s.pending);
  const price = usePremiumStore((s) => s.price);
  const busy = usePremiumStore((s) => s.busy);
  const unlocked = isUnlocked({ owned, grandfathered });

  // Bought from a locked screen: go on to it.
  useEffect(() => {
    if (unlocked && feature) {
      navigation.replace(feature);
    }
  }, [unlocked, feature, navigation]);

  const status = owned
    ? t('premium.owned')
    : unlocked
      ? t('premium.grandfathered')
      : pending
        ? t('premium.pending')
        : feature
          ? t('premium.triesUsed')
          : null;

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <PressableScale
          onPress={() => navigation.goBack()}
          style={styles.back}
          accessibilityRole="button"
        >
          <Icon name="close" size={20} color={colors.onSurface} />
        </PressableScale>
      </View>
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 32 }]}>
        <View style={styles.badge}>
          <Icon name="travel-explore" size={34} color={colors.onPrimaryFixed} />
        </View>
        <Text style={styles.title}>{t('premium.name')}</Text>
        <Text style={styles.tagline}>{t('premium.tagline')}</Text>

        <View style={styles.card}>
          {FEATURES.map((item) => (
            <View key={item.id} style={styles.feature}>
              <Icon
                name={item.icon}
                size={22}
                color={item.id === feature ? colors.primaryFixed : colors.onSurfaceVariant}
              />
              <Text style={[styles.featureText, item.id === feature && styles.featureActive]}>
                {t(item.label)}
              </Text>
              {unlocked ? <Icon name="check" size={18} color={colors.primaryFixed} /> : null}
            </View>
          ))}
        </View>

        {status ? <Text style={styles.status}>{status}</Text> : null}

        {unlocked ? null : (
          <>
            <PressableScale
              onPress={() => void buyPremium()}
              disabled={busy || pending}
              accessibilityRole="button"
              scale={0.98}
              style={[styles.buy, (busy || pending) && styles.disabled]}
            >
              {busy ? (
                <ActivityIndicator color={colors.onPrimaryFixed} />
              ) : (
                <Text style={styles.buyText}>
                  {price ? t('premium.buy', { price }) : t('premium.buyNoPrice')}
                </Text>
              )}
            </PressableScale>
            <Text style={styles.body}>{t('premium.body')}</Text>
          </>
        )}

        {owned ? null : (
          <PressableScale
            onPress={() => void restorePremium()}
            disabled={busy}
            accessibilityRole="button"
            style={styles.restore}
          >
            <Text style={styles.restoreText}>{t('premium.restore')}</Text>
          </PressableScale>
        )}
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
  content: {
    paddingHorizontal: 24,
    alignItems: 'center',
    gap: 16,
  },
  badge: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: colors.primaryFixed,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
  title: {
    fontFamily: fonts.outfit.extrabold,
    fontSize: 30,
    color: colors.onSurface,
  },
  tagline: {
    fontFamily: fonts.hanken.medium,
    fontSize: 16,
    color: colors.onSurfaceVariant,
    marginTop: -8,
  },
  card: {
    alignSelf: 'stretch',
    backgroundColor: colors.surfaceContainerLow,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    paddingVertical: 8,
    paddingHorizontal: 16,
    marginTop: 8,
  },
  feature: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 12,
  },
  featureText: {
    flex: 1,
    fontFamily: fonts.hanken.semibold,
    fontSize: 15,
    color: colors.onSurface,
    textAlign: 'left',
  },
  featureActive: {
    color: colors.primaryFixed,
  },
  status: {
    fontFamily: fonts.hanken.medium,
    fontSize: 14,
    color: colors.primaryFixed,
    textAlign: 'center',
  },
  buy: {
    alignSelf: 'stretch',
    height: 56,
    borderRadius: radii.pill,
    backgroundColor: colors.primaryFixed,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabled: {
    opacity: 0.5,
  },
  buyText: {
    fontFamily: fonts.outfit.bold,
    fontSize: 17,
    color: colors.onPrimaryFixed,
  },
  body: {
    fontFamily: fonts.hanken.regular,
    fontSize: 13,
    color: colors.onSurfaceVariant,
    textAlign: 'center',
  },
  restore: {
    paddingVertical: 10,
    paddingHorizontal: 16,
  },
  restoreText: {
    fontFamily: fonts.hanken.bold,
    fontSize: 14,
    color: colors.onSurfaceVariant,
    textDecorationLine: 'underline',
  },
});
