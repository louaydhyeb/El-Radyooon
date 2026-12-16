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
  /** 0–1, how strongly the sunrise glows. */
  dawn?: SharedValue<number>;
};

const DOT_DEGREES = 0.3;
const STAR_DRIFT = 3;

const MAP_RECT = { x: 0, y: 0, ...GLOBE_MAP_SIZE };

export function globeRadius(width: number, height: number, zoom: number): number {
  'worklet';
  return Math.min(width * 0.46, height * 0.4) * zoom;
}

export function GlobeCanvas({ view, width, height, sun, target, pulse, dawn }: Props) {
  const land = useImage(require('../../../assets/globe/land.png'));
  const dots = useImage(require('../../../assets/globe/dots.png'));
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
    const right = [-sinLambda, cosLambda, 0];
    const up = [-sinPhi * cosLambda, -sinPhi * sinLambda, cosPhi];
    const forward = [cosPhi * cosLambda, cosPhi * sinLambda, sinPhi];
    const alongSun = (axis: number[]) =>
      axis[0] * sunVector[0] + axis[1] * sunVector[1] + axis[2] * sunVector[2];
    const facingSun = alongSun(forward);
    const halfwayLength = Math.sqrt(Math.max(1e-4, 2 + 2 * facingSun));
    return {
      size: [width, height],
      radius: globeRadius(width, height, zoom.value),
      dotDegrees: DOT_DEGREES / Math.pow(zoom.value, 0.7),
      right,
      up,
      forward,
      sun: sunVector,
      // The same for every pixel, so worked out once here rather than in the shader.
      sunView: [alongSun(right), alongSun(up), facingSun],
      halfway: forward.map((value, axis) => (value + sunVector[axis]) / halfwayLength),
      drift: [lambda * STAR_DRIFT, -phi * STAR_DRIFT],
      crowdGlow: 0.36 / zoom.value,
      target: targetVector,
      targetOn,
      pulse: pulse.value,
      dawn: dawn?.value ?? 0,
    };
  });

  if (!land || !dots) {
    return null;
  }
  return (
    <Canvas style={{ width, height }} opaque>
      <Fill>
        <Shader source={globeShader} uniforms={uniforms}>
          <ImageShader
            image={land}
            tx="repeat"
            ty="clamp"
            fit="none"
            rect={MAP_RECT}
            sampling={{ filter: FilterMode.Linear, mipmap: MipmapMode.None }}
          />
          {/* Holds directions, which must not be blended between pixels. */}
          <ImageShader
            image={dots}
            tx="repeat"
            ty="clamp"
            fit="none"
            rect={MAP_RECT}
            sampling={{ filter: FilterMode.Nearest, mipmap: MipmapMode.None }}
          />
        </Shader>
      </Fill>
    </Canvas>
  );
}
