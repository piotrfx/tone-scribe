/**
 * Chord detection via chroma feature extraction + template matching.
 *
 * 1. Map FFT bins to 12 pitch classes (C, C#, D, ... B)
 * 2. Sum energy per pitch class → chroma vector
 * 3. Compare chroma against chord templates (cosine similarity)
 * 4. Best match above threshold = detected chord
 */

const PITCH_CLASSES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;

// Chord templates: 1 = note present, 0 = not present
// Index 0 = C, 1 = C#, ..., 11 = B (relative to root at position 0)
const CHORD_TYPES: Record<string, { intervals: number[]; symbol: string }> = {
  major:  { intervals: [0, 4, 7],       symbol: '' },
  minor:  { intervals: [0, 3, 7],       symbol: 'm' },
  dom7:   { intervals: [0, 4, 7, 10],   symbol: '7' },
  maj7:   { intervals: [0, 4, 7, 11],   symbol: 'maj7' },
  min7:   { intervals: [0, 3, 7, 10],   symbol: 'm7' },
  dim:    { intervals: [0, 3, 6],       symbol: 'dim' },
  aug:    { intervals: [0, 4, 8],       symbol: 'aug' },
  sus2:   { intervals: [0, 2, 7],       symbol: 'sus2' },
  sus4:   { intervals: [0, 5, 7],       symbol: 'sus4' },
  power:  { intervals: [0, 7],          symbol: '5' },
};

export interface ChordInfo {
  name: string;          // e.g. "Am7"
  root: string;          // e.g. "A"
  type: string;          // e.g. "min7"
  typeSymbol: string;    // e.g. "m7"
  notes: string[];       // e.g. ["A", "C", "E", "G"]
  confidence: number;    // 0-1
  chroma: number[];      // raw 12-bin chroma vector (for visualization)
}

interface ChordTemplate {
  root: number;          // 0-11 pitch class index
  rootName: string;
  type: string;
  symbol: string;
  template: number[];    // 12-element binary template
  notes: string[];
}

export class ChordDetector {
  private templates: ChordTemplate[];
  private minFreqBin: number;
  private maxFreqBin: number;
  private sampleRate: number;
  private fftSize: number;
  private smoothedChroma: number[] = new Array(12).fill(0);
  private smoothingFactor = 0.3; // 0 = no smoothing, 1 = full smoothing

  // Chord stabilization
  private lastChord: string | null = null;
  private chordHoldCount = 0;
  private holdThreshold = 2;

  constructor(sampleRate = 44100, fftSize = 8192) {
    this.sampleRate = sampleRate;
    this.fftSize = fftSize;

    // Only analyze bins in the musical range (65Hz - 2000Hz)
    this.minFreqBin = Math.floor(65 * fftSize / sampleRate);
    this.maxFreqBin = Math.ceil(2000 * fftSize / sampleRate);

    this.templates = this.buildTemplates();
  }

  /** Stateless chord match from a pre-computed chroma vector. Used by file analyzer. */
  matchFromChroma(chroma: number[]): Omit<ChordInfo, 'chroma'> | null {
    const best = this.matchChord(chroma);
    return best && best.confidence >= 0.45 ? best : null;
  }

  detect(frequencyData: Float32Array<ArrayBuffer>, rms: number): ChordInfo | null {
    if (rms < 0.01) {
      this.lastChord = null;
      this.chordHoldCount = 0;
      return null;
    }

    const chroma = this.extractChroma(frequencyData);

    // Apply temporal smoothing
    for (let i = 0; i < 12; i++) {
      this.smoothedChroma[i] =
        this.smoothingFactor * this.smoothedChroma[i] +
        (1 - this.smoothingFactor) * chroma[i];
    }

    const best = this.matchChord(this.smoothedChroma);
    if (!best || best.confidence < 0.55) {
      this.lastChord = null;
      this.chordHoldCount = 0;
      return null;
    }

    // Stabilization: require N consecutive frames of the same chord
    if (best.name === this.lastChord) {
      this.chordHoldCount++;
    } else {
      this.lastChord = best.name;
      this.chordHoldCount = 1;
    }

    if (this.chordHoldCount < this.holdThreshold) return null;

    return { ...best, chroma: [...this.smoothedChroma] };
  }

  private extractChroma(frequencyData: Float32Array<ArrayBuffer>): number[] {
    const chroma = new Array(12).fill(0);
    const binHz = this.sampleRate / this.fftSize;

    for (let bin = this.minFreqBin; bin <= this.maxFreqBin && bin < frequencyData.length; bin++) {
      const freq = bin * binHz;
      if (freq < 30) continue;

      // Convert dB to linear magnitude (frequencyData is in dB)
      const dB = frequencyData[bin];
      const mag = Math.pow(10, dB / 20);

      // Map frequency to pitch class
      const midi = 69 + 12 * Math.log2(freq / 440);
      const pitchClass = ((Math.round(midi) % 12) + 12) % 12;

      chroma[pitchClass] += mag;
    }

    // Normalize
    const max = Math.max(...chroma);
    if (max > 0) {
      for (let i = 0; i < 12; i++) {
        chroma[i] /= max;
      }
    }

    return chroma;
  }

  private matchChord(chroma: number[]): (Omit<ChordInfo, 'chroma'>) | null {
    let bestScore = -1;
    let bestTemplate: ChordTemplate | null = null;

    for (const tmpl of this.templates) {
      const score = this.cosineSimilarity(chroma, tmpl.template);
      if (score > bestScore) {
        bestScore = score;
        bestTemplate = tmpl;
      }
    }

    if (!bestTemplate) return null;

    return {
      name: bestTemplate.rootName + bestTemplate.symbol,
      root: bestTemplate.rootName,
      type: bestTemplate.type,
      typeSymbol: bestTemplate.symbol,
      notes: bestTemplate.notes,
      confidence: bestScore,
    };
  }

  private cosineSimilarity(a: number[], b: number[]): number {
    let dot = 0;
    let magA = 0;
    let magB = 0;
    for (let i = 0; i < 12; i++) {
      dot += a[i] * b[i];
      magA += a[i] * a[i];
      magB += b[i] * b[i];
    }
    const denom = Math.sqrt(magA) * Math.sqrt(magB);
    return denom > 0 ? dot / denom : 0;
  }

  private buildTemplates(): ChordTemplate[] {
    const templates: ChordTemplate[] = [];

    for (const [type, def] of Object.entries(CHORD_TYPES)) {
      for (let root = 0; root < 12; root++) {
        const template = new Array(12).fill(0);
        const notes: string[] = [];

        for (const interval of def.intervals) {
          const idx = (root + interval) % 12;
          // Weight: root gets 1.2, others get 1.0
          template[idx] = interval === 0 ? 1.2 : 1.0;
          notes.push(PITCH_CLASSES[idx]);
        }

        // Normalize template
        const max = Math.max(...template);
        for (let i = 0; i < 12; i++) template[i] /= max;

        templates.push({
          root,
          rootName: PITCH_CLASSES[root],
          type,
          symbol: def.symbol,
          template,
          notes,
        });
      }
    }

    return templates;
  }
}
