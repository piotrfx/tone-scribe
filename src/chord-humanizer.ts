/**
 * Post-processing: takes raw chord segments and produces a clean,
 * human-readable chord progression.
 *
 * 1. Minimum duration filter (drop micro-changes)
 * 2. Power chord absorption (X5 → next full chord)
 * 3. Chord simplification (Cmaj7 → C, Cm7 → Cm)
 * 4. Re-merge adjacent identical chords
 * 5. Key detection (Krumhansl-Schmuckler)
 */

import { ChordSegment } from './file-analyzer';

export interface KeyInfo {
  name: string;         // e.g. "A"
  mode: 'major' | 'minor';
  label: string;        // e.g. "A Major"
  confidence: number;   // 0-1
}

export interface HumanizedSegment {
  chord: string;
  root: string;
  typeSymbol: string;
  notes: string[];
  startTime: number;
  endTime: number;
  duration: number;
  confidence: number;
}

export interface ChordLine {
  startTime: number;
  chords: HumanizedSegment[];
}

export interface HumanizedResult {
  key: KeyInfo;
  segments: HumanizedSegment[];
  lines: ChordLine[];
  uniqueChords: string[];
}

// Simplification map: typeSymbol → simplified typeSymbol
const SIMPLIFY_MAP: Record<string, string> = {
  '':     '',      // major stays major
  'm':    'm',     // minor stays minor
  '7':    '',      // dom7 → major
  'maj7': '',      // maj7 → major
  'm7':   'm',     // min7 → minor
  'dim':  'dim',   // keep
  'aug':  'aug',   // keep
  'sus2': '',      // sus → major
  'sus4': '',      // sus → major
  '5':    '',      // power → root
};

const PITCH_CLASSES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

// Krumhansl-Schmuckler key profiles
const MAJOR_PROFILE = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR_PROFILE = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

export function humanize(
  rawSegments: ChordSegment[],
  options: {
    minDurationMs: number;
    simplify: boolean;
    chordsPerLine: number;
  },
): HumanizedResult {
  let segments = rawSegments
    .filter(s => s.chord !== '?')
    .map(s => ({ ...s, duration: s.endTime - s.startTime }));

  // 1. Filter by minimum duration
  segments = filterByDuration(segments, options.minDurationMs / 1000);

  // 2. Absorb power chords into neighbors
  segments = absorbPowerChords(segments);

  // 3. Simplify if requested
  if (options.simplify) {
    segments = simplifyChords(segments);
  }

  // 4. Re-merge adjacent identical chords
  segments = mergeAdjacent(segments);

  // 5. Key detection
  const key = detectKey(segments);

  // 6. Group into lines
  const lines = groupIntoLines(segments, options.chordsPerLine);

  // 7. Unique chords used
  const seen = new Set<string>();
  for (const s of segments) seen.add(s.chord);
  const uniqueChords = [...seen];

  return {
    key,
    segments: segments as HumanizedSegment[],
    lines,
    uniqueChords,
  };
}

function filterByDuration(
  segments: (ChordSegment & { duration: number })[],
  minDuration: number,
): (ChordSegment & { duration: number })[] {
  if (segments.length === 0) return segments;

  const result: (ChordSegment & { duration: number })[] = [];

  for (const seg of segments) {
    if (seg.duration >= minDuration) {
      result.push({ ...seg });
    } else if (result.length > 0) {
      // Extend the previous segment to cover this one
      result[result.length - 1].endTime = seg.endTime;
      result[result.length - 1].duration =
        result[result.length - 1].endTime - result[result.length - 1].startTime;
    }
  }

  return result;
}

function absorbPowerChords(
  segments: (ChordSegment & { duration: number })[],
): (ChordSegment & { duration: number })[] {
  if (segments.length < 2) return segments;

  const result: (ChordSegment & { duration: number })[] = [];

  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    const next = segments[i + 1];

    // If this is a power chord and the next chord shares the same root, absorb
    if (seg.typeSymbol === '5' && next && next.root === seg.root && next.typeSymbol !== '5') {
      // Extend next to cover this one
      next.startTime = seg.startTime;
      next.duration = next.endTime - next.startTime;
      continue;
    }

    result.push({ ...seg });
  }

  return result;
}

function simplifyChords(
  segments: (ChordSegment & { duration: number })[],
): (ChordSegment & { duration: number })[] {
  return segments.map(seg => {
    const simpleType = SIMPLIFY_MAP[seg.typeSymbol] ?? seg.typeSymbol;
    const simpleChord = seg.root + simpleType;
    return {
      ...seg,
      chord: simpleChord,
      typeSymbol: simpleType,
    };
  });
}

function mergeAdjacent(
  segments: (ChordSegment & { duration: number })[],
): (ChordSegment & { duration: number })[] {
  if (segments.length === 0) return [];

  const result: (ChordSegment & { duration: number })[] = [{ ...segments[0] }];

  for (let i = 1; i < segments.length; i++) {
    const prev = result[result.length - 1];
    const curr = segments[i];

    if (curr.chord === prev.chord) {
      prev.endTime = curr.endTime;
      prev.duration = prev.endTime - prev.startTime;
      prev.confidence = (prev.confidence + curr.confidence) / 2;
    } else {
      result.push({ ...curr });
    }
  }

  return result;
}

function detectKey(segments: (ChordSegment & { duration: number })[]): KeyInfo {
  // Weight each pitch class by how long it appears as a chord root
  const distribution = new Array(12).fill(0);

  for (const seg of segments) {
    const idx = PITCH_CLASSES.indexOf(seg.root);
    if (idx >= 0) {
      distribution[idx] += seg.duration;
    }
  }

  // Normalize
  const total = distribution.reduce((a: number, b: number) => a + b, 0);
  if (total === 0) {
    return { name: '?', mode: 'major', label: 'Unknown', confidence: 0 };
  }
  for (let i = 0; i < 12; i++) distribution[i] /= total;

  // Correlate with all 24 key profiles (12 major + 12 minor)
  let bestKey = 0;
  let bestMode: 'major' | 'minor' = 'major';
  let bestCorr = -Infinity;

  for (let root = 0; root < 12; root++) {
    const corrMaj = pearsonCorrelation(rotateArray(distribution, root), MAJOR_PROFILE);
    const corrMin = pearsonCorrelation(rotateArray(distribution, root), MINOR_PROFILE);

    if (corrMaj > bestCorr) {
      bestCorr = corrMaj;
      bestKey = root;
      bestMode = 'major';
    }
    if (corrMin > bestCorr) {
      bestCorr = corrMin;
      bestKey = root;
      bestMode = 'minor';
    }
  }

  const name = PITCH_CLASSES[bestKey];
  const modeLabel = bestMode === 'major' ? 'Major' : 'Minor';

  return {
    name,
    mode: bestMode,
    label: `${name} ${modeLabel}`,
    confidence: Math.max(0, bestCorr),
  };
}

function pearsonCorrelation(a: number[], b: number[]): number {
  const n = a.length;
  let sumA = 0, sumB = 0, sumAB = 0, sumA2 = 0, sumB2 = 0;
  for (let i = 0; i < n; i++) {
    sumA += a[i];
    sumB += b[i];
    sumAB += a[i] * b[i];
    sumA2 += a[i] * a[i];
    sumB2 += b[i] * b[i];
  }
  const num = n * sumAB - sumA * sumB;
  const den = Math.sqrt((n * sumA2 - sumA * sumA) * (n * sumB2 - sumB * sumB));
  return den > 0 ? num / den : 0;
}

function rotateArray(arr: number[], shift: number): number[] {
  const n = arr.length;
  const result = new Array(n);
  for (let i = 0; i < n; i++) {
    result[i] = arr[(i + shift) % n];
  }
  return result;
}

function groupIntoLines(
  segments: (ChordSegment & { duration: number })[],
  chordsPerLine: number,
): ChordLine[] {
  const lines: ChordLine[] = [];

  for (let i = 0; i < segments.length; i += chordsPerLine) {
    const chords = segments.slice(i, i + chordsPerLine) as HumanizedSegment[];
    lines.push({
      startTime: chords[0].startTime,
      chords,
    });
  }

  return lines;
}
