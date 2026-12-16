import {
  Canvas,
  Fill,
  FilterMode,
  ImageShader,
  MipmapMode,
  Shader,
  useImage,
} from '@shopify/react-native-skia';
import { useDerivedValue, type SharedValue } from 'react-native-reanimated';
import { toVector } from '../../utils/globe';
import { GLOBE_MAP_SIZE, globeShader } from './globeShader';

export type GlobeView = {
  /** Point facing the viewer, in degrees. Longitude is unbounded so turns never jump. */
  lat: SharedValue<number>;
  lng: SharedValue<number>;
  zoom: SharedValue<number>;
};

type Props = {
  view: GlobeView;
  width: number;
  height: number;
  sun: { lat: number; lng: number };
  target: { lat: number; lng: number } | null;
  /** 0–1, how strongly the target place pulses. */
  pulse: SharedValue<number>;
};

const DOT_DEGREES = 0.62;

export function globeRadius(width: number, height: number, zoom: number): number {
  'worklet';
  return Math.min(width * 0.46, height * 0.4) * zoom;
}

export function GlobeCanvas({ view, width, height, sun, target, pulse }: Props) {
  const map = useImage(require('../../../assets/globe/globe.png'));
  const sunVector = toVector(sun.lat, sun.lng);
  const targetVector = toVector(target?.lat ?? 0, target?.lng ?? 0);
  const targetOn = target ? 1 : 0;
  const { lat, lng, zoom } = view;

  const uniforms = useDerivedValue(() => {
    const phi = (lat.value * Math.PI) / 180;
    const lambda = (lng.value * Math.PI) / 180;
    const sinPhi = Math.sin(phi);
    const cosPhi = Math.cos(phi);
    const sinLambda = Math.sin(lambda);
    const cosLambda = Math.cos(lambda);
    return {
      size: [width, height],
      radius: globeRadius(width, height, zoom.value),
      dotDegrees: DOT_DEGREES / Math.pow(zoom.value, 0.8),
      right: [-sinLambda, cosLambda, 0],
      up: [-sinPhi * cosLambda, -sinPhi * sinLambda, cosPhi],
      forward: [cosPhi * cosLambda, cosPhi * sinLambda, sinPhi],
      sun: sunVector,
      target: targetVector,
      targetOn,
      pulse: pulse.value,
    };
  });

  if (!map) {
    return null;
  }
  return (
    <Canvas style={{ width, height }} opaque>
      <Fill>
        <Shader source={globeShader} uniforms={uniforms}>
          <ImageShader
            image={map}
            tx="repeat"
            ty="clamp"
            fit="none"
            rect={{ x: 0, y: 0, ...GLOBE_MAP_SIZE }}
            sampling={{ filter: FilterMode.Linear, mipmap: MipmapMode.None }}
          />
        </Shader>
      </Fill>
    </Canvas>
  );
}
