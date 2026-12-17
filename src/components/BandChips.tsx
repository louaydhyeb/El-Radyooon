import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useT } from '../i18n';
import { localCountry, type TunerBand } from '../services/tunerBands';
import { useSettingsStore } from '../store/settingsStore';
import { colors, fonts, radii } from '../theme/tokens';
import { countryName } from '../utils/globe';
import { countryFlag } from '../utils/station';
import { PressableScale } from './PressableScale';

type Props<Band extends TunerBand> = {
  bands: Band[];
  selected: Band;
  onSelect: (band: Band) => void;
};

/** A row of bands to choose from: favorites, the listener's country, the world, genres. */
export function BandChips<Band extends TunerBand>({ bands, selected, onSelect }: Props<Band>) {
  const t = useT();
  const locale = useSettingsStore((s) => s.locale);

  const nameOf = (band: TunerBand) => {
    switch (band) {
      case 'favorites':
        return t('nav.favorites');
      case 'local':
        return `${countryFlag(localCountry())} ${countryName(localCountry(), locale)}`;
      case 'world':
        return t('common.world');
      default:
        return t(`genre.${band}`);
    }
  };

  return (
    <View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.bands}
      >
        {bands.map((band) => {
          const active = band === selected;
          return (
            <PressableScale
              key={band}
              onPress={() => onSelect(band)}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              style={[styles.band, active && styles.bandActive]}
            >
              <Text style={[styles.bandText, active && styles.bandTextActive]}>{nameOf(band)}</Text>
            </PressableScale>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  bands: {
    gap: 8,
    paddingHorizontal: 20,
  },
  band: {
    height: 36,
    paddingHorizontal: 16,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceContainerLow,
    borderWidth: 1,
    borderColor: colors.cardBorder,
  },
  bandActive: {
    backgroundColor: colors.primaryFixed,
    borderColor: colors.primaryFixed,
  },
  bandText: {
    fontFamily: fonts.hanken.bold,
    fontSize: 14,
    color: colors.onSurfaceVariant,
  },
  bandTextActive: {
    color: colors.onPrimaryFixed,
  },
});
