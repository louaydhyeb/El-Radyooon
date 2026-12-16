import { Skia } from '@shopify/react-native-skia';

/** Size of assets/globe/globe.png. */
export const GLOBE_MAP_SIZE = { width: 2048, height: 1024 };

/**
 * Draws the whole globe in one pass. Places are baked into the map texture as a distance field,
 * so dots stay crisp at any zoom and cost nothing per place: spinning only changes uniforms.
 * Constants must match scripts/build-globe-data.mjs.
 */
export const globeShader = Skia.RuntimeEffect.Make(`
uniform shader map;
uniform float2 size;
uniform float radius;
uniform float dotDegrees;
uniform float3 right;
uniform float3 up;
uniform float3 forward;
uniform float3 sun;
uniform float3 target;
uniform float targetOn;
uniform float pulse;

const float PI = 3.14159265;
const float DOT_RANGE = 2.55;
const float2 MAP = float2(2048.0, 1024.0);
const float3 LIME = float3(0.776, 0.953, 0.251);

half4 main(float2 position) {
  float2 q = (position - size * 0.5) / radius;
  q.y = -q.y;
  float r = length(q);
  float pixel = 1.0 / radius;

  float3 space = float3(0.055, 0.055, 0.071);
  float glow = exp(-max(r - 1.0, 0.0) * 11.0);
  float3 outside = space + LIME * glow * 0.20;
  if (r > 1.0 + pixel) {
    return half4(half3(outside), 1.0);
  }

  float z = sqrt(max(0.0, 1.0 - r * r));
  float3 dir = normalize(q.x * right + q.y * up + z * forward);
  float lat = asin(clamp(dir.z, -1.0, 1.0));
  float lng = atan(dir.y, dir.x);
  float4 data = float4(map.eval(float2((lng / (2.0 * PI) + 0.5) * MAP.x, (0.5 - lat / PI) * MAP.y)));

  float day = smoothstep(-0.16, 0.16, dot(dir, sun));
  float3 ocean = mix(float3(0.043, 0.047, 0.066), float3(0.075, 0.094, 0.125), day);
  float3 ground = mix(float3(0.092, 0.096, 0.112), float3(0.196, 0.220, 0.205), day);
  float3 color = mix(ocean, ground, data.r);

  float away = data.g * DOT_RANGE;
  float strength = data.b;
  float dotSize = dotDegrees * (0.65 + 0.75 * strength);
  float core = 1.0 - smoothstep(dotSize * 0.55, dotSize, away);
  float halo = exp(-away / (dotSize * 1.15)) * (1.0 - smoothstep(DOT_RANGE * 0.6, DOT_RANGE, away));
  float light = mix(1.0, 0.72, day);
  color += LIME * halo * (0.25 + 0.45 * strength) * light;
  color = mix(color, mix(LIME, float3(1.0), 0.25 * strength), core * (0.55 + 0.45 * strength));

  float offset = length(dir - target) * 180.0 / PI;
  float ringSize = dotDegrees * (2.6 + 2.4 * pulse);
  float ringWidth = dotDegrees * 0.42;
  float ring = 1.0 - smoothstep(ringWidth * 0.5, ringWidth, abs(offset - ringSize));
  color += LIME * (ring * 0.9 + exp(-offset / (dotDegrees * 2.5)) * (0.25 + 0.6 * pulse)) * targetOn;

  color *= 0.35 + 0.65 * pow(z, 0.45);
  color += LIME * pow(1.0 - z, 3.5) * 0.28;
  return half4(half3(mix(color, outside, smoothstep(1.0 - pixel, 1.0 + pixel, r))), 1.0);
}
`)!;
