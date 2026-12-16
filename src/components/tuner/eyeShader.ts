import { Skia } from '@shopify/react-native-skia';

/**
 * A "magic eye", the tube that old radios used to show reception: a lit ring with a shadow at the
 * bottom that closes as the station gets clearer.
 */
export const eyeShader = Skia.RuntimeEffect.Make(`
uniform float2 size;
uniform float shadow;   // half the shadow's angle, in radians
uniform float signal;   // 0-1
uniform float pulse;    // 0-1, loudness
uniform float noise;    // 0-1
uniform float time;

const float3 LIME = float3(0.776, 0.953, 0.251);
const float3 BACK = float3(0.055, 0.055, 0.071);
const float PI = 3.14159265;

float hash(float2 p) {
  p = fract(p * float2(0.1031, 0.1137));
  p += dot(p, p.yx + 33.33);
  return fract((p.x + p.y) * p.x);
}

half4 main(float2 xy) {
  float radius = 0.4 * min(size.x, size.y);
  float2 p = (xy - 0.5 * size) / radius;
  float r = length(p);
  float pixel = 1.5 / radius;

  // Light thrown on the panel around the tube.
  float spill = max(0.0, 1.0 - (r - 1.0) / 0.25);
  float3 color = BACK + LIME * spill * spill * (0.03 + 0.15 * signal * (0.5 + pulse));

  float bezel = smoothstep(1.06 + pixel, 1.06, r);
  float sheen = 0.5 - 0.5 * p.y / max(r, 0.001);
  color = mix(color, float3(0.10, 0.10, 0.12) + 0.16 * sheen * sheen, bezel);

  float glass = smoothstep(0.98 + pixel, 0.98, r);
  float3 tube = float3(0.02, 0.028, 0.016);

  // Angle from straight down, where the shadow sits.
  float angle = abs(atan(p.x, p.y));
  float flutter = noise * 0.07 * sin(time * 31.0 + r * 5.0) * sin(time * 13.0);
  float edge = angle - max(0.0, shadow + flutter);
  float soft = 0.02 + 0.03 * noise;
  float lit = smoothstep(-soft, soft, edge);
  float ring = smoothstep(0.34, 0.37, r) * smoothstep(0.93, 0.88, r);

  float falloff = 1.12 - 0.5 * r;
  float strands = 0.94 + 0.06 * sin(angle * 90.0);
  float grain = 1.0 - noise * 0.5 * hash(floor(xy * 0.6) + floor(time * 24.0) * 17.0);
  float power = (0.5 + 0.28 * signal + 0.34 * pulse * signal) * falloff * strands * grain;
  // The beam is brightest along the edges of the shadow.
  float rimLight = exp(-abs(edge) * 16.0) * 0.4;
  tube += LIME * ring * (lit * power + rimLight + 0.035);
  tube += float3(0.25) * ring * lit * power * power * 0.5;

  // Rings of light that follow the music.
  float wave = 0.5 + 0.5 * cos((r - 0.35) * 34.0 - time * 3.0);
  tube += LIME * ring * lit * wave * 0.1 * pulse * signal;

  float cap = smoothstep(0.35, 0.335, r);
  float capLight = 0.07 + 0.07 * max(0.0, -p.y / 0.35);
  tube = mix(tube, float3(capLight, capLight, capLight * 1.12), cap);

  // Reflection of a window on the glass.
  float2 q = p - float2(-0.36, -0.52);
  q = float2(q.x * 0.82 + q.y * 0.57, q.y * 0.82 - q.x * 0.57);
  tube += 0.1 * smoothstep(1.0, 0.2, length(q / float2(0.34, 0.14)));

  return half4(half3(mix(color, tube, glass)), 1.0);
}
`)!;
