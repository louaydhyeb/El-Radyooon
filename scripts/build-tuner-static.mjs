/**
 * Writes assets/tuner/static.wav, the hiss heard between stations on the tuner.
 * Usage: node scripts/build-tuner-static.mjs
 */
import { Buffer } from 'node:buffer';
import { mkdirSync, writeFileSync } from 'node:fs';

const RATE = 22_050;
const SECONDS = 6;
const OVERLAP_SECONDS = 0.5;
const PEAK = 0.8;
const CRACKLES_PER_SECOND = 9;

// Seeded, so running the script again gives the same file.
let seed = 20_240_607;
function random() {
  seed = (seed * 1_664_525 + 1_013_904_223) >>> 0;
  return seed / 4_294_967_296;
}

const length = RATE * SECONDS;
const overlap = RATE * OVERLAP_SECONDS;
const raw = new Float64Array(length + overlap);

let low = 0;
let rumble = 0;
let crackle = 0;
for (let i = 0; i < raw.length; i += 1) {
  const white = random() * 2 - 1;
  low += (white - low) * 0.55;
  rumble += (white - rumble) * 0.02;
  if (random() < CRACKLES_PER_SECOND / RATE) {
    crackle = 0.6 + random() * 0.9;
  }
  crackle *= 0.985;
  const time = i / RATE;
  const swell = 0.82 + 0.12 * Math.sin(time * 2.1) + 0.06 * Math.sin(time * 5.3);
  raw[i] = (low - rumble) * swell + crackle * white;
}

// The end is blended into the start, so the loop has no click.
const samples = raw.slice(0, length);
for (let i = 0; i < overlap; i += 1) {
  const mix = i / overlap;
  samples[i] = raw[i] * Math.sqrt(mix) + raw[length + i] * Math.sqrt(1 - mix);
}

const peak = samples.reduce((max, value) => Math.max(max, Math.abs(value)), 0);
const data = Buffer.alloc(length * 2);
samples.forEach((value, i) => data.writeInt16LE(Math.round((value / peak) * PEAK * 32_767), i * 2));

const header = Buffer.alloc(44);
header.write('RIFF', 0);
header.writeUInt32LE(36 + data.length, 4);
header.write('WAVEfmt ', 8);
header.writeUInt32LE(16, 16);
header.writeUInt16LE(1, 20);
header.writeUInt16LE(1, 22);
header.writeUInt32LE(RATE, 24);
header.writeUInt32LE(RATE * 2, 28);
header.writeUInt16LE(2, 32);
header.writeUInt16LE(16, 34);
header.write('data', 36);
header.writeUInt32LE(data.length, 40);

mkdirSync('assets/tuner', { recursive: true });
writeFileSync('assets/tuner/static.wav', Buffer.concat([header, data]));
