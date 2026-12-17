import { Canvas, Fill, Shader } from '@shopify/react-native-skia';
import { useEffect, useRef } from 'react';
import {
  cancelAnimation,
  Easing,
  useDerivedValue,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import type { Sky } from '../../utils/sky';
import { skyColors } from './skyColors';
import type { CityLights } from './useCityLights';
import { HORIZON, windowShader } from './windowShader';

type Props = {
  width: number;
  height: number;
  sky: Sky;
  /** The same city is drawn for the same number, from 0 to 1. */
  city: number;
  lights: SharedValue<CityLights>;
  /** 0–1, how much the bottom is shaded for the buttons. */
  veil: SharedValue<number>;
};

/** The station, the song and the buttons, with some room above. */
const VEIL_HEIGHT = 235;
const TRAVEL_MS = 2200;
const SINK_MS = 700;
const GROW_MS = 1500;
/** The shader gets a whole number, so the buildings don't slide while it changes. */
const CITIES = 400;

const clamp = (value: number) => {
  'worklet';
  return Math.max(0, Math.min(1, value));
};

/** From the horizon to the top of the window, rising fast at first. */
const heightOnScreen = (degrees: number) => {
  'worklet';
  return HORIZON - (degrees < 0 ? degrees * 0.018 : (0.72 * degrees) / (degrees + 40));
};

const between = (from: Sky, to: Sky, at: number): Sky => {
  'worklet';
  const mix = (a: number, b: number) => a + (b - a) * at;
  return {
    sunHeight: mix(from.sunHeight, to.sunHeight),
    sunSide: mix(from.sunSide, to.sunSide),
    moonHeight: mix(from.moonHeight, to.moonHeight),
    moonSide: mix(from.moonSide, to.moonSide),
    moonAge: at < 0.5 ? from.moonAge : to.moonAge,
    hemisphere: mix(from.hemisphere, to.hemisphere),
  };
};

export function WindowCanvas({ width, height, sky, city, lights, veil }: Props) {
  const from = useSharedValue(sky);
  const to = useSharedValue(sky);
  const travel = useSharedValue(1);
  const shown = useSharedValue(Math.floor(city * CITIES));
  const rise = useSharedValue(0);
  const firstCity = useRef(true);

  useEffect(() => {
    from.set(between(from.get(), to.get(), travel.get()));
    to.set(sky);
    travel.set(0);
    travel.set(withTiming(1, { duration: TRAVEL_MS, easing: Easing.inOut(Easing.cubic) }));
  }, [from, sky, to, travel]);

  useEffect(() => {
    const next = Math.floor(city * CITIES);
    const grow = withTiming(1, { duration: GROW_MS, easing: Easing.out(Easing.cubic) });
    if (firstCity.current) {
      firstCity.current = false;
      rise.set(withDelay(250, grow));
      return;
    }
    // The old city sinks, and the new one takes its place once it is gone.
    rise.set(
      withSequence(
        withTiming(0, { duration: SINK_MS, easing: Easing.in(Easing.cubic) }, (finished) => {
          if (finished) {
            shown.set(next);
          }
        }),
        grow,
      ),
    );
    return () => {
      cancelAnimation(rise);
    };
  }, [city, rise, shown]);

  const uniforms = useDerivedValue(() => {
    const now = between(from.value, to.value, travel.value);
    const { time, energy, bars } = lights.value;
    const across = width / height;
    const night = clamp((-now.sunHeight - 1) / 9);
    const moonUp = clamp((now.moonHeight + 1) / 4);
    return {
      size: [width, height],
      ...skyColors(now.sunHeight),
      sun: [across * (0.5 + 0.36 * now.sunSide), heightOnScreen(now.sunHeight)],
      moon: [across * (0.5 + 0.36 * now.moonSide), heightOnScreen(now.moonHeight)],
      moonLight: moonUp * (0.28 + 0.72 * night),
      moonSun: [now.hemisphere * Math.sin(now.moonAge), 0, -Math.cos(now.moonAge)],
      stars: clamp((-now.sunHeight - 5) / 9),
      night,
      seed: shown.value,
      rise: rise.value,
      energy,
      bass: bars.slice(0, 4),
      mids: bars.slice(4, 8),
      highs: bars.slice(8, 12),
      veil: veil.value,
      veilTop: 1 - VEIL_HEIGHT / height,
      time,
    };
  });

  return (
    <Canvas style={{ width, height }} opaque>
      <Fill>
        <Shader source={windowShader} uniforms={uniforms} />
      </Fill>
    </Canvas>
  );
}
