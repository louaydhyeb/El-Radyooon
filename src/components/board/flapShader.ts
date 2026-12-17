import { Skia } from '@shopify/react-native-skia';
import { PLAIN, STRIP } from './alphabet';

/** The drawn letters, in a grid. */
export const GLYPHS = { columns: 16, rows: 8, width: 48, height: 72 };
export const MAX_ROWS = 8;

/**
 * The whole split-flap board in one pass. `flaps` holds, per flap, the letter it leaves (red) and
 * the one it goes to (green), and must be sampled with Nearest. Nothing but `ages` changes while the
 * letters turn.
 */
export const flapShader = Skia.RuntimeEffect.Make(`
uniform shader flaps;
uniform shader glyphs;
uniform float2 cell;      // size of a flap with its gap
uniform float columns;
uniform float rows;
uniform float pitch;      // from one row to the next
uniform float offset;     // from the top of a row to its first line
uniform float lineGap;    // from one line of a row to the next
uniform float4 agesA;     // seconds since each row changed
uniform float4 agesB;
uniform float4 litA;      // 0-1, the row playing
uniform float4 litB;

const float STEP = 0.062;
const float3 LIME = float3(0.776, 0.953, 0.251);
const float3 PAPER = float3(0.90, 0.89, 0.86);
const float3 BACK = float3(0.055, 0.055, 0.071);

float hash(float2 p) {
  p = fract(p * float2(0.1031, 0.1137) + 0.17);
  p += dot(p, p.yx + 33.33);
  return fract((p.x + p.y) * p.x);
}

// Uniforms can't be indexed by a variable here.
float pick(float4 a, float4 b, float index) {
  float4 at = float4(0.0, 1.0, 2.0, 3.0);
  return dot(a, step(abs(at - index), float4(0.5))) + dot(b, step(abs(at + 4.0 - index), float4(0.5)));
}

float ink(float letter, float2 uv) {
  if (letter < 0.5 || letter > ${STRIP - 1}.5) {
    return 0.0;
  }
  float2 slot = float2(mod(letter, ${GLYPHS.columns}.0), floor(letter / ${GLYPHS.columns}.0));
  return float(glyphs.eval((slot + clamp(uv, 0.02, 0.98)) * float2(${GLYPHS.width}.0, ${GLYPHS.height}.0)).r);
}

half4 main(float2 xy) {
  float row = floor(xy.y / pitch);
  float below = xy.y - row * pitch - offset;
  float line = floor(below / lineGap);
  float2 at = float2(xy.x, below - line * lineGap);
  float column = floor(at.x / cell.x);
  if (row >= rows || below < 0.0 || line > 1.0 || at.y > cell.y || column < 0.0 || column >= columns) {
    return half4(half3(BACK), 1.0);
  }
  float4 pair = float4(flaps.eval(float2(column + 0.5, row * 2.0 + line + 0.5)));
  float from = floor(pair.r * 255.0 + 0.5);
  float to = floor(pair.g * 255.0 + 0.5);
  float2 uv = float2(at.x / cell.x - column, at.y / cell.y);

  // Each flap starts a little after the one before, and turns a few times before its letter.
  float2 key = float2(column, row * 2.0 + line);
  // A line to be written as a whole turns at once, before its text arrives.
  float whole = step(${STRIP - 1}.5, to);
  float age = pick(agesA, agesB, row) - line * 0.14 - (1.0 - whole) * (column * 0.028 + 0.05 * hash(key));
  float turns = from == to ? 0.0 : mix(4.0 + floor(5.0 * hash(key + 7.7)), 1.0, whole);
  float turned = clamp(age / STEP, 0.0, turns);
  float passed = floor(turned);
  float part = turned - passed;
  float now = passed < 0.5 ? from : 1.0 + floor(${PLAIN}.0 * hash(key + passed * 3.1));
  float next = 1.0 + floor(${PLAIN}.0 * hash(key + (passed + 1.0) * 3.1));
  now = passed >= turns ? to : now;
  next = passed + 1.0 >= turns ? to : next;

  // The upper half falls over the lower one, carrying the next letter on its back.
  float letter = uv.y < 0.5 ? next : now;
  float2 seen = uv;
  float shade = 1.0;
  float fall = cos(3.14159 * part);
  float away = abs(uv.y - 0.5) * 2.0;
  if (part <= 0.0) {
    letter = now;
  } else if (fall > 0.0 && uv.y < 0.5 && away < fall) {
    letter = now;
    seen.y = 0.5 - 0.5 * away / fall;
    shade = 0.55 + 0.45 * fall;
  } else if (fall < 0.0 && uv.y >= 0.5 && away < -fall) {
    letter = next;
    seen.y = 0.5 - 0.5 * away / fall;
    shade = 0.75 - 0.25 * fall;
  } else if (uv.y >= 0.5) {
    shade = 1.0 - 0.35 * max(fall, 0.0) * step(0.001, part);
  }

  bool strip = now > ${STRIP - 1}.5;
  float3 card = mix(float3(0.125, 0.125, 0.145), float3(0.092, 0.092, 0.108), step(0.5, seen.y));
  card += 0.02 * (0.5 - abs(seen.y - 0.5));
  float lit = pick(litA, litB, row);
  card = mix(card, card + LIME * 0.045, lit);
  float3 color = mix(card, mix(PAPER, LIME, lit), ink(letter, seen)) * shade;

  // Rounded corners, the gap between flaps, and the hinge across the middle.
  float2 half_ = 0.5 * cell;
  float2 middle = float2(strip ? half_.x : at.x - column * cell.x, at.y) - half_;
  float2 corner = abs(middle) - (half_ - float2(0.75, 0.0)) + 2.0;
  float edge = length(max(corner, 0.0)) + min(max(corner.x, corner.y), 0.0) - 2.0;
  color *= 1.0 - 0.55 * smoothstep(0.7, 0.2, abs(at.y - half_.y)) * (strip ? 0.0 : 1.0);
  return half4(half3(mix(color, BACK, smoothstep(-0.35, 0.35, edge))), 1.0);
}`)!;
