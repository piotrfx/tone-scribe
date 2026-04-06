/**
 * Offline audio file analysis.
 * Decodes MP3/WAV, chunks audio, runs FFT + chroma extraction + chord matching.
 * Returns a timeline of chord segments.
 */

import { fft, magnitudeSpectrum, hanningWindow } from './fft';
import { ChordDetector } from './chord-detector';

export interface ChordSegment {
  chord: string;       // e.g. "Am7"
  root: string;
  typeSymbol: string;
  notes: string[];
  confidence: number;
  startTime: number;   // seconds
  endTime: number;     // seconds
}

export interface AnalysisResult {
  segments: ChordSegment[];
  duration: number;
  sampleRate: number;
  waveformPeaks: Float32Array<ArrayBuffer>; // downsampled for rendering
}

const WINDOW_SIZE = 8192;
const HOP_MS = 100; // analyze every 100ms
const CHUNKS_PER_YIELD = 40; // process N chunks then yield to UI

export class FileAnalyzer {
  private chordDetector: ChordDetector;
  private window: Float32Array<ArrayBuffer>;

  constructor() {
    this.chordDetector = new ChordDetector(44100, WINDOW_SIZE);
    this.window = hanningWindow(WINDOW_SIZE);
  }

  async analyze(
    file: File,
    onProgress: (pct: number) => void,
  ): Promise<AnalysisResult> {
    onProgress(0);

    // 1. Decode audio file
    const arrayBuffer = await file.arrayBuffer();
    const audioCtx = new AudioContext();
    const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer);
    await audioCtx.close();

    const sampleRate = audioBuffer.sampleRate;
    const duration = audioBuffer.duration;

    // 2. Mix down to mono
    const mono = this.getMono(audioBuffer);

    // 3. Generate waveform peaks for rendering
    const waveformPeaks = this.extractWaveformPeaks(mono, 800);

    // 4. Process chunks
    const hopSamples = Math.round(sampleRate * (HOP_MS / 1000));
    const totalChunks = Math.floor((mono.length - WINDOW_SIZE) / hopSamples);
    const rawResults: { time: number; chord: string; root: string; typeSymbol: string; notes: string[]; confidence: number }[] = [];

    // Recreate chord detector with correct sample rate
    this.chordDetector = new ChordDetector(sampleRate, WINDOW_SIZE);

    let processed = 0;

    for (let offset = 0; offset + WINDOW_SIZE <= mono.length; offset += hopSamples) {
      // Extract and window the chunk
      const chunk = new Float32Array(WINDOW_SIZE);
      for (let i = 0; i < WINDOW_SIZE; i++) {
        chunk[i] = mono[offset + i] * this.window[i];
      }

      // FFT → magnitude spectrum
      const spectrum = fft(chunk);
      const magnitudes = magnitudeSpectrum(spectrum);

      // Chroma extraction from linear magnitudes
      const chroma = this.extractChroma(magnitudes, sampleRate, WINDOW_SIZE);

      // Chord matching
      const match = this.chordDetector.matchFromChroma(chroma);
      const time = offset / sampleRate;

      if (match) {
        rawResults.push({
          time,
          chord: match.name,
          root: match.root,
          typeSymbol: match.typeSymbol,
          notes: match.notes,
          confidence: match.confidence,
        });
      } else {
        rawResults.push({
          time,
          chord: '?',
          root: '',
          typeSymbol: '',
          notes: [],
          confidence: 0,
        });
      }

      processed++;
      if (processed % CHUNKS_PER_YIELD === 0) {
        onProgress(Math.min(0.95, processed / totalChunks));
        await this.yieldToUI();
      }
    }

    onProgress(0.98);

    // 5. Merge consecutive identical chords into segments
    const segments = this.mergeSegments(rawResults, duration);

    onProgress(1);

    return { segments, duration, sampleRate, waveformPeaks };
  }

  private getMono(buffer: AudioBuffer): Float32Array<ArrayBuffer> {
    if (buffer.numberOfChannels === 1) {
      return buffer.getChannelData(0);
    }
    const left = buffer.getChannelData(0);
    const right = buffer.getChannelData(1);
    const mono = new Float32Array(left.length);
    for (let i = 0; i < left.length; i++) {
      mono[i] = (left[i] + right[i]) / 2;
    }
    return mono;
  }

  private extractChroma(
    magnitudes: Float32Array<ArrayBuffer>,
    sampleRate: number,
    fftSize: number,
  ): number[] {
    const chroma = new Array(12).fill(0);
    const binHz = sampleRate / fftSize;

    // Only consider musical range: 65Hz (C2) to 2000Hz
    const minBin = Math.floor(65 / binHz);
    const maxBin = Math.min(magnitudes.length - 1, Math.ceil(2000 / binHz));

    for (let bin = minBin; bin <= maxBin; bin++) {
      const freq = bin * binHz;
      if (freq < 30) continue;

      const midi = 69 + 12 * Math.log2(freq / 440);
      const pitchClass = ((Math.round(midi) % 12) + 12) % 12;

      chroma[pitchClass] += magnitudes[bin];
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

  private mergeSegments(
    raw: { time: number; chord: string; root: string; typeSymbol: string; notes: string[]; confidence: number }[],
    duration: number,
  ): ChordSegment[] {
    if (raw.length === 0) return [];

    const segments: ChordSegment[] = [];
    let current = raw[0];
    let startTime = current.time;
    let confSum = current.confidence;
    let confCount = 1;

    for (let i = 1; i < raw.length; i++) {
      const r = raw[i];
      if (r.chord === current.chord) {
        confSum += r.confidence;
        confCount++;
      } else {
        segments.push({
          chord: current.chord,
          root: current.root,
          typeSymbol: current.typeSymbol,
          notes: current.notes,
          confidence: confSum / confCount,
          startTime,
          endTime: r.time,
        });
        current = r;
        startTime = r.time;
        confSum = r.confidence;
        confCount = 1;
      }
    }

    // Final segment
    segments.push({
      chord: current.chord,
      root: current.root,
      typeSymbol: current.typeSymbol,
      notes: current.notes,
      confidence: confSum / confCount,
      startTime,
      endTime: duration,
    });

    // Filter out very short unknown segments (< 300ms)
    return segments.filter(s => s.chord !== '?' || (s.endTime - s.startTime) > 0.3);
  }

  private extractWaveformPeaks(
    samples: Float32Array<ArrayBuffer>,
    targetBins: number,
  ): Float32Array<ArrayBuffer> {
    const peaks = new Float32Array(targetBins);
    const samplesPerBin = Math.floor(samples.length / targetBins);

    for (let i = 0; i < targetBins; i++) {
      let max = 0;
      const start = i * samplesPerBin;
      const end = Math.min(start + samplesPerBin, samples.length);
      for (let j = start; j < end; j++) {
        const abs = Math.abs(samples[j]);
        if (abs > max) max = abs;
      }
      peaks[i] = max;
    }

    return peaks;
  }

  private yieldToUI(): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, 0));
  }
}
