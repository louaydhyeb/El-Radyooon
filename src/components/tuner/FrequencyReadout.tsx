import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { useAnimatedReaction, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { colors, fonts } from '../../theme/tokens';

type Props = { frequency: SharedValue<number> };

/** On its own, so that turning the dial only re-renders this text. */
export function FrequencyReadout({ frequency }: Props) {
  const [tenths, setTenths] = useState(() => Math.round(frequency.get() * 10));
  useAnimatedReaction(
    () => Math.round(frequency.value * 10),
    (value, previous) => {
      if (value !== previous) {
        scheduleOnRN(setTenths, value);
      }
    },
  );
  return (
    <Text style={styles.text} accessible={false}>
      {(tenths / 10).toFixed(1)}
      <Text style={styles.unit}> FM</Text>
    </Text>
  );
}

const styles = StyleSheet.create({
  text: {
    minWidth: 170,
    fontFamily: fonts.outfit.bold,
    fontSize: 44,
    letterSpacing: -1,
    fontVariant: ['tabular-nums'],
    color: colors.onSurface,
    textAlign: 'center',
  },
  unit: {
    fontFamily: fonts.outfit.medium,
    fontSize: 16,
    letterSpacing: 0,
    color: colors.primaryFixed,
  },
});
