import { StyleSheet, Text, View } from 'react-native';
import { useT } from '../i18n';
import {
  TRIAL_DAYS,
  usePremiumStatus,
  useTrialDaysLeft,
  type PremiumFeature,
} from '../store/premiumStore';
import { colors, radii, typography } from '../theme/tokens';
import { Icon } from './Icon';

/** On the way in to a Premium screen: the trial on offer, the days left, or a lock. */
export function PremiumBadge({ feature }: { feature: PremiumFeature }) {
  const t = useT();
  const status = usePremiumStatus(feature);
  const days = useTrialDaysLeft();

  if (status === 'owned' || status === 'free') {
    return null;
  }
  if (status === 'ended') {
    return (
      <View accessible accessibilityLabel={t('premium.locked')}>
        <Icon name="lock" size={18} color={colors.onSurfaceVariant} />
      </View>
    );
  }
  return (
    <View style={styles.badge}>
      <Text style={styles.text} maxFontSizeMultiplier={1.3}>
        {status === 'offer'
          ? t('premium.badgeOffer', { count: TRIAL_DAYS })
          : t('premium.badgeLeft', { count: days })}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.pill,
    backgroundColor: colors.limeSoft,
  },
  text: {
    ...typography.labelSm,
    color: colors.primaryFixed,
  },
});
