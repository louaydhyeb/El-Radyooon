type Color = [number, number, number];
/** The sun's height in degrees, then the sky from top to bottom, then the sun's light. */
type Moment = [height: number, top: Color, middle: Color, low: Color, sun: Color];

const MOMENTS: Moment[] = [
  [-18, [0.02, 0.024, 0.055], [0.034, 0.044, 0.09], [0.06, 0.074, 0.125], [0, 0, 0]],
  [-9, [0.034, 0.05, 0.13], [0.09, 0.105, 0.235], [0.27, 0.19, 0.29], [0.3, 0.12, 0.1]],
  [-3, [0.075, 0.115, 0.255], [0.28, 0.23, 0.37], [0.86, 0.43, 0.28], [0.75, 0.3, 0.12]],
  [2, [0.12, 0.2, 0.37], [0.43, 0.38, 0.45], [0.97, 0.62, 0.35], [1, 0.5, 0.2]],
  [10, [0.11, 0.26, 0.45], [0.27, 0.43, 0.56], [0.78, 0.7, 0.56], [0.9, 0.62, 0.32]],
  [35, [0.075, 0.25, 0.46], [0.17, 0.42, 0.61], [0.47, 0.66, 0.72], [0.7, 0.64, 0.46]],
];

function blend(a: Color, b: Color, at: number): Color {
  'worklet';
  return [a[0] + (b[0] - a[0]) * at, a[1] + (b[1] - a[1]) * at, a[2] + (b[2] - a[2]) * at];
}

/** The sky stays deep enough at noon for white text to be read over it. */
export function skyColors(sunHeight: number) {
  'worklet';
  const next = MOMENTS.findIndex(([height]) => height > sunHeight);
  const after = MOMENTS[next < 0 ? MOMENTS.length - 1 : next];
  const before = MOMENTS[next < 0 ? MOMENTS.length - 1 : Math.max(0, next - 1)];
  const span = after[0] - before[0];
  const at = span > 0 ? Math.max(0, Math.min(1, (sunHeight - before[0]) / span)) : 0;
  return {
    top: blend(before[1], after[1], at),
    middle: blend(before[2], after[2], at),
    low: blend(before[3], after[3], at),
    sunColor: blend(before[4], after[4], at),
  };
}
