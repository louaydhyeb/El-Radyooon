import { Canvas, Fill, Shader } from '@shopify/react-native-skia';
import { useEffect } from 'react';
import { useDerivedValue, useFrameCallback, useSharedValue } from 'react-native-reanimated';
import type { SharedValue } from 'react-native-reanimated';
import { eyeShader } from './eyeShader';

type Props = {
  width: number;
  height: number;
  /** 0–1, how clearly the station is received. */
  signal: SharedValue<number>;
  /** 0–1, how loud the static is. */
  noise: SharedValue<number>;
  /** 0–1, loudness of the radio. */
  pulse: SharedValue<number>;
  /** Something moves in the eye: the static, or the music. */
  alive: boolean;
};

const OPEN = 1.05;
const CLOSED = 0.015;
/** Keeps the numbers small enough for the shader's precision. */
const TIME_LOOP = 200 * Math.PI;

export function MagicEye({ width, height, signal, noise, pulse, alive }: Props) {
  const time = useSharedValue(0);
  const clock = useFrameCallback(({ timeSincePreviousFrame }) => {
    time.set((time.get() + (timeSincePreviousFrame ?? 0) / 1000) % TIME_LOOP);
  }, false);
  useEffect(() => {
    clock.setActive(alive);
  }, [alive, clock]);

  const uniforms = useDerivedValue(() => ({
    size: [width, height],
    shadow: OPEN + (CLOSED - OPEN) * signal.value,
    signal: signal.value,
    pulse: pulse.value,
    noise: noise.value,
    time: time.value,
  }));

  return (
    <Canvas style={{ width, height }} opaque>
      <Fill>
        <Shader source={eyeShader} uniforms={uniforms} />
      </Fill>
    </Canvas>
  );
}
