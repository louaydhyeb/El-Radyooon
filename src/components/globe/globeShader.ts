import { Skia } from '@shopify/react-native-skia';

/** Size of assets/globe/land.png and dots.png. */
export const GLOBE_MAP_SIZE = { width: 2048, height: 1024 };

/**
 * Draws the whole globe in one pass; spinning only changes uniforms. Places and coasts come from
 * two maps that store directions and distances instead of colours, so both stay sharp at any zoom
 * and cost the same for one place or thousands.
 * Constants must match scripts/build-globe-data.mjs.
 */
export const globeShader = Skia.RuntimeEffect.Make(`
uniform shader land;
uniform shader dots;
uniform float2 size;
uniform float radius;
uniform float dotDegrees;
uniform float3 right;
uniform float3 up;
uniform float3 forward;
uniform float3 sun;
uniform float3 sunView;
uniform float3 halfway;
uniform float2 drift;
uniform float crowdGlow;
uniform float3 target;
uniform float targetOn;
uniform float pulse;
uniform float dawn;

const float DEGREES = 57.2957795;
const float TEXEL = 360.0 / 2048.0;
const float DOT_RANGE = 2.5;
const float COAST_RANGE = 1.5;
const float3 SPACE = float3(0.055, 0.055, 0.071);
const float3 LIME = float3(0.776, 0.953, 0.251);
const float3 ICE = float3(0.36, 0.78, 0.86);
const float3 EMBER = float3(1.0, 0.50, 0.17);

float decode(float channel) {
  return (channel * 255.0 - 128.0) / 127.0;
}

float3 sky(float2 q, float r) {
  // One star per cell at most. They drift with the globe, slower than its surface.
  float2 field = q * 9.0 + drift;
  float2 cell = floor(field);
  float3 seed = fract(sin(float3(dot(cell, float2(127.1, 311.7)), dot(cell, float2(269.5, 183.3)),
      dot(cell, float2(419.2, 371.9)))) * 43758.5453);
  float2 away = fract(field) - (0.15 + 0.7 * seed.xy);
  float star = step(0.72, seed.z) * smoothstep(0.055, 0.0, length(away)) * (seed.z - 0.35);
  return SPACE + star * smoothstep(1.0, 1.25, r);
}

half4 main(float2 position) {
  float2 q = (position - size * 0.5) / radius;
  q.y = -q.y;
  float r2 = dot(q, q);
  float r = sqrt(r2);
  float pixel = 0.6 / radius;

  // The air glows on the side the sun is on.
  float lit = smoothstep(-0.9, 0.9, dot(q / max(r, 0.001), sunView.xy) + 0.35 * sunView.z);
  float3 air = mix(LIME * 0.55, mix(LIME, ICE, 0.45), lit) * (0.35 + 0.65 * lit);

  float3 outside = SPACE;
  if (r > 1.0 - pixel) {
    float height = max(r - 1.0, 0.0);
    outside = sky(q, r) + air * (0.46 * exp(-height * 24.0) + 0.17 * exp(-height * 6.0));
    if (r > 1.0 + pixel) {
      return half4(half3(outside), 1.0);
    }
  }

  float z = sqrt(max(0.0, 1.0 - r2));
  float3 dir = q.x * right + q.y * up + z * forward;
  float lat = asin(clamp(dir.z, -1.0, 1.0)) * DEGREES;
  float lng = atan(dir.y, dir.x) * DEGREES;
  float cosLat = sqrt(max(0.0, 1.0 - dir.z * dir.z));
  float2 uv = float2(lng + 180.0, 90.0 - lat) / TEXEL;
  float4 ground = float4(land.eval(uv));
  // Degrees covered by one point on screen; grows towards the edge, where detail must fade.
  float grain = DEGREES / (radius * max(z, 0.12));

  float facing = dot(dir, sun);
  float day = smoothstep(-0.12, 0.2, facing);
  float dusk = max(0.0, 1.0 - abs(facing) * 5.0);

  float shore = decode(ground.r) * COAST_RANGE;
  float isLand = smoothstep(-0.5 * grain, 0.5 * grain, shore);
  float3 sea = mix(float3(0.030, 0.036, 0.055), float3(0.050, 0.098, 0.138), day);
  float shallow = 1.0 + max(shore, -COAST_RANGE) / COAST_RANGE;
  sea += ICE * 0.07 * shallow * shallow * shallow * (0.35 + day);
  float3 soil = mix(float3(0.070, 0.078, 0.092), float3(0.150, 0.196, 0.180), day);
  float3 color = mix(sea, soil, isLand);

  float coastline = 1.0 - smoothstep(0.35 * grain, 1.15 * grain, abs(shore));
  color += mix(ICE, LIME, 0.35) * coastline * (0.13 + 0.12 * day) * z;
  color += float3(0.055, 0.030, 0.012) * dusk * dusk;
  // While following the sun, its rising side glows.
  float rising = smoothstep(-0.05, 0.3, dir.x * sun.y - dir.y * sun.x);
  color += EMBER * dusk * dusk * rising * dawn * 0.3;

  // The sun's reflection on water.
  float shine = max(dot(dir, halfway), 0.0);
  shine *= shine; shine *= shine; shine *= shine; shine *= shine; shine *= shine;
  color += float3(0.75, 0.95, 1.0) * shine * 0.16 * (1.0 - isLand) * day;

  // City lights: a soft glow where stations are dense, then each place as a sharp dot.
  float crowd = ground.g;
  float night = 1.0 - 0.55 * day;
  color += LIME * crowd * crowd * crowdGlow * night;

  float4 near = float4(dots.eval(uv));
  if (near.b > 0.0) {
    float2 centre = (floor(uv) + 0.5) * TEXEL;
    float2 from = float2((lng + 180.0 - centre.x) * cosLat, centre.y - (90.0 - lat));
    float away = length(float2(decode(near.r), decode(near.g)) * DOT_RANGE - from);
    float dotSize = dotDegrees * (0.62 + 1.15 * near.b);
    float core = 1.0 - smoothstep(dotSize - 0.55 * grain, dotSize + 0.55 * grain, away);
    float halo = max(0.0, 1.0 - away / (dotSize * 3.4));
    color += LIME * halo * halo * 0.34 * night;
    color = mix(color, mix(LIME, float3(1.0), 0.55 * near.b * near.b), core * (0.72 + 0.28 * near.b));
  }

  if (targetOn > 0.0) {
    float offset = length(dir - target) * DEGREES;
    float ringSize = dotDegrees * (5.0 + 4.5 * pulse);
    float ring = 1.0 - smoothstep(0.5 * grain, 1.5 * grain, abs(offset - ringSize));
    float beam = max(0.0, 1.0 - offset / (dotDegrees * 16.0));
    beam *= beam * beam;
    color += LIME * beam * (0.22 + 0.5 * pulse);
    color += mix(LIME, float3(1.0), 0.3) * ring * (1.0 - 0.45 * pulse);
  }

  // Shade towards the edge, then the thin shell of air in front of it.
  color *= 0.42 + 0.58 * sqrt(z);
  float rim = 1.0 - z;
  color += air * (rim * rim * rim * 0.62 + rim * 0.05);
  return half4(half3(mix(color, outside, smoothstep(1.0 - pixel, 1.0 + pixel, r))), 1.0);
}
`)!;
