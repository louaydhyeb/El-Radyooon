const SPECTRUM_BARS = 12;
const FFT_SIZE = 1024;
/** Highest frequency bin shown, about 11 kHz. Many radios carry nothing above. */
const TOP_BIN = 256;
/** Quieter than this is silence. Android's samples are 8-bit, so one step is already 0.008. */
const SILENCE_RMS = 0.004;
/** How far above or below its average, in dB, a level must go to fill or empty its bar. */
const BAR_RANGE_DB = 14;
const ENERGY_RANGE_DB = 12;
/** Share of each new sample in the running averages: about 3 s at Android's 10 samples a second. */
const AVERAGE_RATE = 0.035;

export type SpectrumFrame = {
  bars: number[];
  /** Loudness from 0 to 1, compared with the last few seconds. */
  energy: number;
};

function rms(frames: number[], start: number, end: number): number {
  const n = end - start;
  if (n <= 0) {
    return 0;
  }
  let sum = 0;
  for (let i = start; i < end; i++) {
    const sample = frames[i] ?? 0;
    sum += sample * sample;
  }
  return Math.sqrt(sum / n);
}

export function mixChannels(channels: { frames: number[] }[]): number[] {
  const primary = channels[0]?.frames;
  if (!primary?.length) {
    return [];
  }
  const secondary = channels[1]?.frames;
  if (!secondary?.length) {
    return primary;
  }
  const length = Math.min(primary.length, secondary.length);
  const mixed = new Array<number>(length);
  for (let i = 0; i < length; i++) {
    mixed[i] = ((primary[i] ?? 0) + (secondary[i] ?? 0)) * 0.5;
  }
  return mixed;
}

/** First frequency bin of each bar, then the end of the last one. Evenly spaced to the ear. */
const BAND_EDGES = (() => {
  const edges = [1];
  for (let i = 1; i <= SPECTRUM_BARS; i++) {
    const previous = edges[i - 1] ?? 1;
    edges.push(Math.max(previous + 1, Math.round(Math.pow(TOP_BIN, i / SPECTRUM_BARS))));
  }
  return edges;
})();

const HANN = Float32Array.from(
  { length: FFT_SIZE },
  (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (FFT_SIZE - 1)),
);

/** In-place radix-2 FFT. */
function fft(re: Float32Array, im: Float32Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) {
      j ^= bit;
    }
    j ^= bit;
    if (i < j) {
      const swap = re[i]!;
      re[i] = re[j]!;
      re[j] = swap;
    }
  }
  for (let size = 2; size <= n; size *= 2) {
    const half = size / 2;
    for (let k = 0; k < half; k++) {
      const angle = (-2 * Math.PI * k) / size;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      for (let a = k; a < n; a += size) {
        const b = a + half;
        const bre = re[b]! * cos - im[b]! * sin;
        const bim = re[b]! * sin + im[b]! * cos;
        re[b] = re[a]! - bre;
        im[b] = im[a]! - bim;
        re[a] = re[a]! + bre;
        im[a] = im[a]! + bim;
      }
    }
  }
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

/**
 * Turns sound samples into equalizer bars, from bass to treble. Each level is compared with its own
 * recent average, so loud stations don't fill every bar and quiet ones still move.
 */
export class SpectrumAnalyzer {
  private re = new Float32Array(FFT_SIZE);
  private im = new Float32Array(FFT_SIZE);
  private averages: number[] | null = null;
  private energyAverage = 0;
  private last: SpectrumFrame | null = null;

  /** The latest frame, if there has been sound since the last reset. */
  get current(): SpectrumFrame | null {
    return this.last;
  }

  reset() {
    this.averages = null;
    this.last = null;
  }

  /** Returns null when there is only silence. */
  analyze(frames: number[]): SpectrumFrame | null {
    const loudness = rms(frames, 0, frames.length);
    if (loudness < SILENCE_RMS) {
      return null;
    }
    const levels = this.bandLevels(frames);
    const loudnessDb = 20 * Math.log10(loudness);
    const averages = this.averages ?? levels.slice();
    if (!this.averages) {
      this.energyAverage = loudnessDb;
    }
    this.averages = averages.map((average, i) => average + (levels[i]! - average) * AVERAGE_RATE);
    this.energyAverage += (loudnessDb - this.energyAverage) * AVERAGE_RATE;

    const next = {
      bars: levels.map((level, i) => clamp01(0.5 + (level - averages[i]!) / BAR_RANGE_DB)),
      energy: clamp01(0.5 + (loudnessDb - this.energyAverage) / ENERGY_RANGE_DB),
    };
    this.last = smoothSpectrum(this.last, next);
    return this.last;
  }

  /** Level of each bar in dB. */
  private bandLevels(frames: number[]): number[] {
    const { re, im } = this;
    for (let i = 0; i < FFT_SIZE; i++) {
      re[i] = (frames[i] ?? 0) * HANN[i]!;
    }
    im.fill(0);
    fft(re, im);
    return Array.from({ length: SPECTRUM_BARS }, (_, band) => {
      const start = BAND_EDGES[band]!;
      const end = BAND_EDGES[band + 1]!;
      let power = 0;
      for (let bin = start; bin < end; bin++) {
        power += re[bin]! * re[bin]! + im[bin]! * im[bin]!;
      }
      // The floor is about the noise of 8-bit samples, so an empty band stays still.
      return 10 * Math.log10(power / (end - start) + 0.02);
    });
  }
}

function smoothSpectrum(previous: SpectrumFrame | null, next: SpectrumFrame): SpectrumFrame {
  if (!previous) {
    return next;
  }
  const follow = (from: number, to: number) => from + (to - from) * (to > from ? 0.75 : 0.45);
  return {
    bars: next.bars.map((level, index) => follow(previous.bars[index] ?? 0, level)),
    energy: follow(previous.energy, next.energy),
  };
}

export function takeBars(source: number[], count: number): number[] {
  if (count === source.length) {
    return source;
  }
  if (count <= 0) {
    return [];
  }
  const out = new Array<number>(count);
  const stride = source.length / count;
  for (let i = 0; i < count; i++) {
    const start = Math.floor(i * stride);
    const end = Math.max(start + 1, Math.floor((i + 1) * stride));
    let sum = 0;
    for (let j = start; j < end && j < source.length; j++) {
      sum += source[j] ?? 0;
    }
    out[i] = sum / Math.max(1, end - start);
  }
  return out;
}

export function centerDistance(index: number, count: number): number {
  if (count <= 1) {
    return 0;
  }
  const mid = (count - 1) / 2;
  return Math.abs(index - mid) / mid;
}

export function shapeEqualizerBars(levels: number[]): number[] {
  return levels.map((level, index) => {
    const dist = centerDistance(index, levels.length);
    const weight = 1 - dist * 0.52;
    return Math.min(1, 0.1 + level * (0.5 + weight * 0.5));
  });
}

export function idleEqualizerBars(count: number): number[] {
  return Array.from({ length: count }, (_, index) => {
    const dist = centerDistance(index, count);
    return 0.16 + (1 - dist) * 0.44;
  });
}

export function barOpacity(index: number, count: number): number {
  if (count <= 4) {
    return 0.72 + (1 - centerDistance(index, count)) * 0.28;
  }
  return 0.38 + (1 - centerDistance(index, count)) * 0.62;
}
