/**
 * Writes assets/board/flaps.wav, the clatter of the board's letters turning.
 * Usage: node scripts/build-flap-sound.mjs
 */
import { Buffer } from 'node:buffer';
import { mkdirSync, writeFileSync } from 'node:fs';

const RATE = 22_050;
const SECONDS = 1.5;
const PEAK = 0.6;
const FLAPS = 150;

// Seeded, so running the script again gives the same file.
let seed = 19_560_412;
function random() {
  seed = (seed * 1_664_525 + 1_013_904_223) >>> 0;
  return seed / 4_294_967_296;
}

const samples = new Float64Array(RATE * SECONDS);
for (let flap = 0; flap < FLAPS; flap += 1) {
  // Many at first, then the last ones alone.
  const start = Math.floor((random() ** 1.6 * (SECONDS - 0.12) + 0.01) * RATE);
  const loud = 0.35 + 0.65 * random();
  const tone = 1100 + 1500 * random();
  let smooth = 0;
  for (let i = 0; i < RATE * 0.03 && start + i < samples.length; i += 1) {
    const time = i / RATE;
    smooth += (random() * 2 - 1 - smooth) * 0.6;
    samples[start + i] +=
      loud *
      (smooth * Math.exp(-time * 420) +
        0.35 * Math.sin(2 * Math.PI * tone * time) * Math.exp(-time * 260));
  }
}

const peak = samples.reduce((max, value) => Math.max(max, Math.abs(value)), 0);
const data = Buffer.alloc(samples.length * 2);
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

mkdirSync('assets/board', { recursive: true });
writeFileSync('assets/board/flaps.wav', Buffer.concat([header, data]));
