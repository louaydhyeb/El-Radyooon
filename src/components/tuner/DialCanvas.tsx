import {
  Canvas,
  createPicture,
  PaintStyle,
  Picture,
  Skia,
  StrokeCap,
  useFont,
} from '@shopify/react-native-skia';
import { useMemo } from 'react';
import { useDerivedValue, type SharedValue } from 'react-native-reanimated';
import { colors } from '../../theme/tokens';
import { MAX_FREQUENCY, MIN_FREQUENCY } from '../../utils/dial';

export const DIAL_HEIGHT = 116;
/** How far a finger moves the scale by 1 MHz. */
export const POINTS_PER_MHZ = 56;

type Props = {
  width: number;
  frequency: SharedValue<number>;
  /** Frequencies that have a station. */
  stops: number[];
};

const TICK_TOP = 46;
const STATION_Y = 98;

function paint(color: string, strokeWidth?: number) {
  const result = Skia.Paint();
  result.setAntiAlias(true);
  result.setColor(Skia.Color(color));
  if (strokeWidth) {
    result.setStyle(PaintStyle.Stroke);
    result.setStrokeWidth(strokeWidth);
    result.setStrokeCap(StrokeCap.Round);
  }
  return result;
}

/** The scale, drawn on a drum that turns behind a fixed needle. */
export function DialCanvas({ width, frequency, stops }: Props) {
  const font = useFont(require('@expo-google-fonts/outfit/600SemiBold/Outfit_600SemiBold.ttf'), 17);
  const tools = useMemo(
    () => ({
      tick: paint(colors.onSurfaceVariant, 1.5),
      text: paint(colors.onSurface),
      station: paint(colors.primaryFixed),
      glow: paint(colors.limeGlow),
      needle: paint(colors.primaryFixed, 2.5),
      needleGlow: paint(colors.limeBorder, 9),
    }),
    [],
  );

  const picture = useDerivedValue(() => {
    const now = frequency.value;
    const centre = width / 2;
    const radius = width * 0.6;
    const reach = (radius * Math.asin(centre / radius)) / POINTS_PER_MHZ;
    const angleOf = (value: number) => ((value - now) * POINTS_PER_MHZ) / radius;
    // Fades towards the sides, where the drum turns away.
    const shade = (angle: number) => Math.max(0, (Math.cos(angle) - 0.5) * 2);

    return createPicture((canvas) => {
      // In fifths of a MHz, as whole numbers so that no rounding creeps in.
      const from = Math.ceil(Math.max(MIN_FREQUENCY, now - reach) * 5);
      const to = Math.floor(Math.min(MAX_FREQUENCY, now + reach) * 5);
      for (let step = from; step <= to; step += 1) {
        const angle = angleOf(step / 5);
        const x = centre + radius * Math.sin(angle);
        const major = step % 5 === 0;
        tools.tick.setAlphaf(shade(angle) * (major ? 0.95 : 0.4));
        canvas.drawLine(x, TICK_TOP, x, TICK_TOP + (major ? 30 : 16), tools.tick);
        if (major && font && (step / 5) % 2 === 0) {
          const label = String(step / 5);
          tools.text.setAlphaf(shade(angle));
          canvas.drawText(label, x - font.measureText(label).width / 2, 32, tools.text, font);
        }
      }
      for (const stop of stops) {
        if (Math.abs(stop - now) > reach) {
          continue;
        }
        const angle = angleOf(stop);
        const x = centre + radius * Math.sin(angle);
        const near = Math.max(0, 1 - Math.abs(stop - now) / 0.3);
        tools.glow.setAlphaf(0.45 * near);
        canvas.drawCircle(x, STATION_Y, 5 + 6 * near, tools.glow);
        tools.station.setAlphaf(shade(angle) * (0.55 + 0.45 * near));
        canvas.drawCircle(x, STATION_Y, 3 + 2 * near, tools.station);
      }
      canvas.drawLine(centre, 42, centre, 84, tools.needleGlow);
      canvas.drawLine(centre, 42, centre, 84, tools.needle);
    });
  });

  return (
    <Canvas style={{ width, height: DIAL_HEIGHT }}>
      <Picture picture={picture} />
    </Canvas>
  );
}
