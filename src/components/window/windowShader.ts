import { Skia } from '@shopify/react-native-skia';

/** Height of the horizon, as a share of the window from its top. */
export const HORIZON = 0.74;

/**
 * A city under the sky. Everything that is the same over the whole picture (the sky's colours, where
 * the sun and the moon are) comes in as uniforms. Lengths are shares of the window's height.
 */
export const windowShader = Skia.RuntimeEffect.Make(`
uniform float2 size;
uniform float3 top;
uniform float3 middle;
uniform float3 low;
uniform float2 sun;
uniform float3 sunColor;
uniform float2 moon;
uniform float moonLight;  // 0-1, how much the sky lets it show
uniform float3 moonSun;   // where the sun is, seen from the moon
uniform float stars;      // 0-1
uniform float night;      // 0-1
uniform float seed;
uniform float rise;       // 0-1, the city growing
uniform float energy;     // 0-1, loudness
uniform float4 bass;      // 12 levels, 0-1, from low to high sounds
uniform float4 mids;
uniform float4 highs;
uniform float veil;       // 0-1, shade behind the buttons
uniform float veilTop;    // where it starts
uniform float time;

const float HORIZON = ${HORIZON.toFixed(2)};
const float SKYLINE = 0.42;   // nothing is built above this
const float MOON = 0.034;
const float3 LIME = float3(0.776, 0.953, 0.251);
const float3 LAMP = float3(1.0, 0.76, 0.45);

float hash(float2 p) {
  p = fract(p * float2(0.1031, 0.1137) + 0.17);
  p += dot(p, p.yx + 33.33);
  return fract((p.x + p.y) * p.x);
}

// Uniforms can't be indexed by a variable here.
float levelOf(float band) {
  float4 at = float4(0.0, 1.0, 2.0, 3.0);
  return dot(bass, step(abs(at - band), float4(0.5)))
    + dot(mids, step(abs(at + 4.0 - band), float4(0.5)))
    + dot(highs, step(abs(at + 8.0 - band), float4(0.5)));
}

// A row of buildings: its colour, and whether one stands here.
float4 row(float2 p, float index, float scale, float lowest, float tallest, float3 wall, float lights) {
  float along = p.x * scale + seed * (3.7 + index) + index * 17.3;
  float id = floor(along);
  float across = fract(along) - 0.5;
  float2 key = float2(id, seed + index * 7.0);
  float a = hash(key);
  float b = hash(key + 41.7);
  float c = hash(key + 83.1);

  float grown = smoothstep(0.0, 1.0, clamp(rise * 1.7 - 0.7 * b, 0.0, 1.0));
  float height = (lowest + (tallest - lowest) * a * a) * grown;
  float halfWidth = 0.36 + 0.11 * b;
  float crown = step(0.45, c) * step(abs(across), halfWidth * 0.62) * 0.016 * grown;
  float mast = step(0.8, c) * step(abs(across), 0.0011 * scale) * 0.045 * grown;
  if (abs(across) > halfWidth || p.y > height + max(crown, mast)) {
    return float4(0.0);
  }
  if (lights <= 0.0 || p.y > height - 0.004) {
    return float4(wall, 1.0);
  }

  // Windows, some lit for the evening, others by the music.
  float columns = floor(4.0 + 3.0 * b);
  float2 grid = float2((across / halfWidth * 0.5 + 0.5) * columns, p.y * 620.0 / scale);
  float2 cell = floor(grid);
  float2 pane = abs(fract(grid) - 0.5);
  float glass = step(pane.x, 0.27) * step(pane.y, 0.3);
  float lot = hash(cell + key * 5.3);
  float home = step(lot, 0.06 + 0.26 * night) * (0.25 + 0.75 * night);
  float level = levelOf(mod(id * 5.0 + index * 3.0, 12.0));
  float reach = smoothstep(level + 0.04, level - 0.04, p.y / max(height, 0.01));
  float beat = step(0.38, lot) * reach * smoothstep(0.02, 0.15, level);
  float3 color = wall + LAMP * glass * home * 0.55 * lights;
  color = mix(color, LIME * (0.55 + 0.45 * lot), glass * beat * lights);
  return float4(color, 1.0);
}

half4 main(float2 xy) {
  float2 p = xy / size.y;
  float width = size.x / size.y;
  float up = HORIZON - p.y;

  float3 color = mix(low, middle, smoothstep(0.0, 0.3, up));
  color = mix(color, top, smoothstep(0.2, 0.74, up));

  // The sun's light, spread along the horizon when it is low.
  float2 toSun = p - sun;
  float far = length(toSun * float2(0.75, 1.0 + 0.9 * max(0.0, 1.0 - (HORIZON - sun.y) * 4.0)));
  color += sunColor * (0.5 * exp(-far * 7.0) + 0.45 * exp(-far * 26.0));
  float disc = smoothstep(0.0295, 0.0275, length(toSun)) * step(p.y, HORIZON + 0.05);
  color = mix(color, min(sunColor * 1.15 + 0.22, float3(1.0)), disc * (1.0 - night));

  if (stars > 0.0 && up > 0.0) {
    float2 field = p * 34.0;
    float2 cell = floor(field);
    float big = hash(cell + 3.1);
    float2 away = fract(field) - (0.2 + 0.6 * float2(hash(cell + 11.3), hash(cell + 27.9)));
    float twinkle = 0.75 + 0.25 * sin(time * (1.0 + floor(3.0 * big)) + big * 80.0);
    float star = step(0.6, big) * smoothstep(0.05 + 0.05 * big * big, 0.0, length(away));
    color += star * twinkle * stars * (0.25 + 0.75 * big * big) * smoothstep(0.0, 0.25, up);
  }

  if (moonLight > 0.0) {
    float2 m = (p - moon) / MOON;
    float r2 = dot(m, m);
    float3 silver = float3(0.93, 0.94, 0.88);
    color += silver * 0.16 * moonLight * exp(-sqrt(r2) * 0.55) * (0.5 + 0.5 * moonSun.z);
    if (r2 < 1.0) {
      float3 normal = float3(m.x, -m.y, sqrt(1.0 - r2));
      float lit = smoothstep(-0.05, 0.22, dot(normal, moonSun));
      float seas = 0.84 + 0.16 * sin(m.x * 5.0 + 1.3) * sin(m.y * 4.0 + m.x * 2.0);
      float edge = smoothstep(1.0, 0.9, r2);
      color = mix(color, silver * seas, (0.05 * night + 0.95 * lit) * edge * moonLight);
    }
  }

  // The city's own light in the air above it.
  float above = max(up, 0.0);
  color += mix(LAMP, LIME, 0.75) * exp(-above * 9.0) * rise * (0.05 * night + 0.22 * energy * (0.35 + 0.65 * night));

  if (p.y > SKYLINE) {
    float2 ground = float2(p.x - 0.5 * width, 1.0 - p.y);
    float3 shade = mix(float3(0.10, 0.13, 0.18), float3(0.022, 0.024, 0.036), night);
    float3 haze = mix(shade, low, 0.5 - 0.22 * night);
    float4 back = row(ground, 0.0, 19.0, 0.28, 0.46, haze, 0.0);
    color = mix(color, back.rgb, back.a);
    float4 centre = row(ground, 1.0, 12.0, 0.20, 0.42, mix(shade, low, 0.16), 0.8);
    color = mix(color, centre.rgb, centre.a);
    float4 front = row(ground, 2.0, 7.5, 0.12, 0.27, shade * 0.75, 1.0);
    color = mix(color, front.rgb, front.a);
    // Darker towards the bottom, where the buttons are.
    color *= 1.0 - 0.6 * smoothstep(0.82, 1.0, p.y);
    color *= 1.0 - 0.82 * veil * smoothstep(veilTop, mix(veilTop, 1.0, 0.22), p.y);
  }

  // Too little noise to see, enough to hide the bands in dark skies.
  color += (hash(xy) - 0.5) / 160.0;
  return half4(half3(clamp(color, 0.0, 1.0)), 1.0);
}`)!;
