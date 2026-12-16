import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useT } from '../i18n';
import { restartToUpdate } from '../services/appUpdate';
import { useUpdateStore } from '../store/updateStore';
import { colors, fonts, radii, shadows } from '../theme/tokens';
import { Icon } from './Icon';
import { PressableScale } from './PressableScale';

const MINI_PLAYER_HEIGHT = 72;

type Props = {
  aboveMiniPlayer: boolean;
};

/** Shown once an update is downloaded. Restarting stops the radio, so it is left to the user. */
export function UpdateCard({ aboveMiniPlayer }: Props) {
  const t = useT();
  const insets = useSafeAreaInsets();
  const visible = useUpdateStore((s) => s.status === 'downloaded' && !s.postponed);
  const postpone = useUpdateStore((s) => s.postpone);

  if (!visible) {
    return null;
  }
  const bottom = 58 + Math.max(insets.bottom, 10) + (aboveMiniPlayer ? MINI_PLAYER_HEIGHT : 0);

  return (
    <View accessibilityLiveRegion="polite" style={[styles.card, { bottom }]}>
      <View style={styles.row}>
        <Icon name="system-update" size={24} color={colors.primaryFixed} />
        <View style={styles.text}>
          <Text style={styles.title}>{t('update.ready')}</Text>
          <Text style={styles.body}>{t('update.readyBody')}</Text>
        </View>
      </View>
      <View style={styles.actions}>
        <PressableScale onPress={postpone} accessibilityRole="button" style={styles.button}>
          <Text style={styles.later}>{t('update.later')}</Text>
        </PressableScale>
        <PressableScale
          onPress={() => void restartToUpdate()}
          accessibilityRole="button"
          style={[styles.button, styles.primary]}
        >
          <Text style={styles.restart}>{t('update.restart')}</Text>
        </PressableScale>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    position: 'absolute',
    left: 12,
    right: 12,
    zIndex: 41,
    gap: 12,
    padding: 16,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: colors.limeBorder,
    backgroundColor: colors.surfaceContainer,
    ...shadows.miniPlayer,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  text: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontFamily: fonts.outfit.bold,
    fontSize: 16,
    color: colors.onSurface,
    textAlign: 'left',
  },
  body: {
    fontFamily: fonts.hanken.regular,
    fontSize: 13,
    color: colors.onSurfaceVariant,
    marginTop: 2,
    textAlign: 'left',
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
    gap: 8,
  },
  button: {
    minHeight: 44,
    paddingHorizontal: 18,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primary: {
    backgroundColor: colors.primaryFixed,
  },
  later: {
    fontFamily: fonts.hanken.bold,
    fontSize: 14,
    color: colors.onSurfaceVariant,
  },
  restart: {
    fontFamily: fonts.hanken.bold,
    fontSize: 14,
    color: colors.onPrimaryFixed,
  },
});
