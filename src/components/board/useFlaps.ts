import {
  AlphaType,
  ClipOp,
  ColorType,
  Skia,
  useFont,
  type SkFont,
  type SkImage,
} from '@shopify/react-native-skia';
import { useEffect, useMemo, useRef } from 'react';
import { useDerivedValue, useFrameCallback, useSharedValue } from 'react-native-reanimated';
import { ALPHABET } from './alphabet';
import { GLYPHS, MAX_ROWS } from './flapShader';

/** Longer than the last flap takes to stop. */
const SETTLED_MS = 2200;
const FONT_SIZE = 60;
const BASELINE = 57;
const MARGIN = 3;

/** Both lines of a row, as places in the alphabet. */
export type FlapRow = { lines: [number[], number[]]; lit: boolean };

type Drawn = { image: SkImage | null; starts: number[]; lit: number[] };

function drawGlyphs(font: SkFont): SkImage | null {
  const { columns, rows, width, height } = GLYPHS;
  const surface = Skia.Surface.Make(columns * width, rows * height);
  if (!surface) {
    return null;
  }
  const canvas = surface.getCanvas();
  const paint = Skia.Paint();
  paint.setColor(Skia.Color('white'));
  paint.setAntiAlias(true);
  canvas.clear(Skia.Color('black'));
  [...ALPHABET].forEach((letter, index) => {
    const wide = font.getGlyphWidths(font.getGlyphIDs(letter))[0] ?? 0;
    // An M or a W is narrowed to fit its flap.
    const squeeze = Math.min(1, (width - 2 * MARGIN) / Math.max(1, wide));
    canvas.save();
    // A comma hangs low: it must not reach the letter drawn below.
    canvas.clipRect(
      Skia.XYWHRect((index % columns) * width, Math.floor(index / columns) * height, width, height),
      ClipOp.Intersect,
      true,
    );
    canvas.translate(
      (index % columns) * width + (width - wide * squeeze) / 2,
      Math.floor(index / columns) * height + BASELINE,
    );
    canvas.scale(squeeze, 1);
    canvas.drawText(letter, 0, 0, paint, font);
    canvas.restore();
  });
  surface.flush();
  return surface.makeImageSnapshot();
}

function drawFlaps(from: number[][], to: number[][], columns: number): SkImage | null {
  const pixels = new Uint8Array(columns * to.length * 4);
  to.forEach((line, row) =>
    line.forEach((letter, column) => {
      const at = (row * columns + column) * 4;
      pixels[at] = from[row]?.[column] ?? 0;
      pixels[at + 1] = letter;
      pixels[at + 3] = 255;
    }),
  );
  return Skia.Image.MakeImage(
    {
      width: columns,
      height: to.length,
      alphaType: AlphaType.Opaque,
      colorType: ColorType.RGBA_8888,
    },
    Skia.Data.fromBytes(pixels),
    columns * 4,
  );
}

/** What the shader needs: the letters, and how long ago each row changed. */
export function useFlaps(rows: FlapRow[], columns: number, onTurn: () => void) {
  const font = useFont(
    require('@expo-google-fonts/outfit/600SemiBold/Outfit_600SemiBold.ttf'),
    FONT_SIZE,
  );
  const glyphs = useMemo(() => (font ? drawGlyphs(font) : null), [font]);

  const clock = useSharedValue(0);
  const drawn = useSharedValue<Drawn>({ image: null, starts: [], lit: [] });
  const before = useRef<{ lines: number[][]; from: number[][]; starts: number[] }>({
    lines: [],
    from: [],
    starts: [],
  });
  const frames = useFrameCallback(({ timeSincePreviousFrame }) => {
    clock.set(clock.get() + (timeSincePreviousFrame ?? 0) / 1000);
  }, false);

  useEffect(() => {
    const last = before.current;
    const lines = rows.flatMap((row) => row.lines);
    const now = clock.get();
    let turning = false;
    const starts = rows.map((_, row) => {
      const changed = [row * 2, row * 2 + 1].some(
        (line) => lines[line].join() !== (last.lines[line]?.join() ?? ''),
      );
      turning ||= changed;
      return changed ? now : (last.starts[row] ?? now);
    });
    const from = lines.map((line, index) =>
      starts[Math.floor(index / 2)] === now
        ? (last.lines[index] ?? line.map(() => 0))
        : (last.from[index] ?? line),
    );
    before.current = { lines, from, starts };
    // The picture and its start times go together, or a row would flash its new letters first.
    drawn.set({
      image: drawFlaps(from, lines, columns),
      starts,
      lit: rows.map((row) => (row.lit ? 1 : 0)),
    });
    if (turning) {
      onTurn();
    }
    // Also when only the light changed: this run replaces a timer that may still be needed.
    frames.setActive(true);
    const rest = setTimeout(() => frames.setActive(false), SETTLED_MS);
    return () => clearTimeout(rest);
  }, [clock, columns, drawn, frames, onTurn, rows]);

  const image = useDerivedValue(() => drawn.value.image);
  const state = useDerivedValue(() => {
    const { starts, lit } = drawn.value;
    const ages: number[] = [];
    const lights: number[] = [];
    for (let row = 0; row < MAX_ROWS; row += 1) {
      ages.push(Math.min(60, clock.value - (starts[row] ?? 0)));
      lights.push(lit[row] ?? 0);
    }
    return {
      agesA: ages.slice(0, 4),
      agesB: ages.slice(4),
      litA: lights.slice(0, 4),
      litB: lights.slice(4),
    };
  });

  return { glyphs, image, state };
}
