/**
 * Pure pitch detection — takes a time-domain buffer, returns note info.
 * No audio management; that's handled by AudioEngine.
 *
 * Uses YIN-inspired autocorrelation (normalized square difference function)
 * for robust fundamental frequency detection.
 */

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;

export interface NoteInfo {
  note: string;
  octave: number;
  frequency: number;
  cents: number;
  midi: number;
  confidence: number;
}

export class PitchDetector {
  private sampleRate: number;
  private minFrequency: number;
  private maxFrequency: number;
  private correlationThreshold: number;
  private noiseGateThreshold: number;

  // Stabilization
  private lastNote: string | null = null;
  private holdCount = 0;
  private holdThreshold = 3;

  constructor(opts: {
    sampleRate?: number;
    minFrequency?: number;
    maxFrequency?: number;
    correlationThreshold?: number;
    noiseGateThreshold?: number;
  } = {}) {
    this.sampleRate = opts.sampleRate ?? 44100;
    this.minFrequency = opts.minFrequency ?? 60;
    this.maxFrequency = opts.maxFrequency ?? 1500;
    this.correlationThreshold = opts.correlationThreshold ?? 0.85;
    this.noiseGateThreshold = opts.noiseGateThreshold ?? 0.012;
  }

  detect(buffer: Float32Array<ArrayBuffer>, rms: number): NoteInfo | null {
    if (rms < this.noiseGateThreshold) {
      this.lastNote = null;
      this.holdCount = 0;
      return null;
    }

    const frequency = this.detectPitch(buffer);
    if (frequency <= 0) {
      this.lastNote = null;
      this.holdCount = 0;
      return null;
    }

    const info = this.frequencyToNote(frequency);
    const key = info.note + info.octave;

    if (key === this.lastNote) {
      this.holdCount++;
    } else {
      this.lastNote = key;
      this.holdCount = 1;
    }

    if (this.holdCount < this.holdThreshold) return null;

    return info;
  }

  private detectPitch(buffer: Float32Array<ArrayBuffer>): number {
    const halfLen = Math.floor(buffer.length / 2);
    const minPeriod = Math.floor(this.sampleRate / this.maxFrequency);
    const maxPeriod = Math.min(halfLen, Math.floor(this.sampleRate / this.minFrequency));

    // Step 1: Difference function
    const diff = new Float32Array(halfLen);
    for (let tau = 0; tau < halfLen; tau++) {
      let sum = 0;
      for (let i = 0; i < halfLen; i++) {
        const delta = buffer[i] - buffer[i + tau];
        sum += delta * delta;
      }
      diff[tau] = sum;
    }

    // Step 2: Cumulative mean normalized difference
    const cmndf = new Float32Array(halfLen);
    cmndf[0] = 1;
    let runningSum = 0;
    for (let tau = 1; tau < halfLen; tau++) {
      runningSum += diff[tau];
      cmndf[tau] = diff[tau] / (runningSum / tau);
    }

    // Step 3: Find first valley below threshold
    let bestTau = -1;
    const threshold = 1 - this.correlationThreshold;
    for (let tau = minPeriod; tau < maxPeriod; tau++) {
      if (cmndf[tau] < threshold) {
        while (tau + 1 < maxPeriod && cmndf[tau + 1] < cmndf[tau]) {
          tau++;
        }
        bestTau = tau;
        break;
      }
    }

    // Fallback: global minimum
    if (bestTau === -1) {
      let minVal = Infinity;
      for (let tau = minPeriod; tau < maxPeriod; tau++) {
        if (cmndf[tau] < minVal) {
          minVal = cmndf[tau];
          bestTau = tau;
        }
      }
      if (minVal > 0.3) return -1;
    }

    if (bestTau < minPeriod || bestTau >= maxPeriod) return -1;

    // Step 4: Parabolic interpolation
    if (bestTau > 0 && bestTau < halfLen - 1) {
      const s0 = cmndf[bestTau - 1];
      const s1 = cmndf[bestTau];
      const s2 = cmndf[bestTau + 1];
      const shift = (s0 - s2) / (2 * (s0 - 2 * s1 + s2));
      if (Math.abs(shift) < 1) {
        return this.sampleRate / (bestTau + shift);
      }
    }

    return this.sampleRate / bestTau;
  }

  private frequencyToNote(frequency: number): NoteInfo {
    const midiFloat = 69 + 12 * Math.log2(frequency / 440);
    const midi = Math.round(midiFloat);
    const cents = Math.round((midiFloat - midi) * 100);
    const noteIndex = ((midi % 12) + 12) % 12;
    const octave = Math.floor(midi / 12) - 1;
    const confidence = Math.max(0, 1 - Math.abs(cents) / 50);

    return {
      note: NOTE_NAMES[noteIndex],
      octave,
      frequency,
      cents,
      midi,
      confidence,
    };
  }
}
