/**
 * Post-processing: takes raw chord segments and produces a clean,
 * human-readable chord progression.
 *
 * Pipeline:
 * 1. Power chord absorption (bidirectional — X5 merges into adjacent full chord)
 * 2. Same-root absorption (short D5/Dmaj7/D → merges into longest neighbor with same root)
 * 3. Minimum duration filter (remaining short chords extend the previous one)
 * 4. Chord simplification (Cmaj7 → C, Cm7 → Cm)
 * 5. Re-merge adjacent identical chords
 * 6. Key detection (Krumhansl-Schmuckler)
 * 7. Key-aware suggestions (flag out-of-key chords)
 */

import { ChordSegment } from './file-analyzer';

export interface KeyInfo {
  name: string;
  mode: 'major' | 'minor';
  label: string;
  confidence: number;
  diatonicChords: string[];   // chords that belong in this key
}

export interface ChordSuggestion {
  chord: string;
  suggestion: string;
  reason: string;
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
  outOfKey: boolean;
  suggestion?: string;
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
  suggestions: ChordSuggestion[];
}

type Seg = ChordSegment & { duration: number };

// Simplification map: typeSymbol → simplified typeSymbol
const SIMPLIFY_MAP: Record<string, string> = {
  '':     '',
  'm':    'm',
  '7':    '',
  'maj7': '',
  'm7':   'm',
  'dim':  'dim',
  'aug':  'aug',
  'sus2': '',
  'sus4': '',
  '5':    '',
};

const PITCH_CLASSES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

// Krumhansl-Schmuckler key profiles
const MAJOR_PROFILE = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR_PROFILE = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

// Scale intervals (semitones from root) and expected chord quality
// Major: I ii iii IV V vi vii°
const MAJOR_SCALE: { interval: number; quality: string }[] = [
  { interval: 0, quality: '' },      // I   major
  { interval: 2, quality: 'm' },     // ii  minor
  { interval: 4, quality: 'm' },     // iii minor
  { interval: 5, quality: '' },      // IV  major
  { interval: 7, quality: '' },      // V   major
  { interval: 9, quality: 'm' },     // vi  minor
  { interval: 11, quality: 'dim' },  // vii° dim
];

// Natural minor: i ii° III iv v VI VII
const MINOR_SCALE: { interval: number; quality: string }[] = [
  { interval: 0, quality: 'm' },     // i   minor
  { interval: 2, quality: 'dim' },   // ii° dim
  { interval: 3, quality: '' },      // III major
  { interval: 5, quality: 'm' },     // iv  minor
  { interval: 7, quality: 'm' },     // v   minor
  { interval: 8, quality: '' },      // VI  major
  { interval: 10, quality: '' },     // VII major
];

export function humanize(
  rawSegments: ChordSegment[],
  options: {
    minDurationMs: number;
    simplify: boolean;
    chordsPerLine: number;
  },
): HumanizedResult {
  let segments: Seg[] = rawSegments
    .filter(s => s.chord !== '?')
    .map(s => ({ ...s, duration: s.endTime - s.startTime }));

  const minDur = options.minDurationMs / 1000;

  // 1. Bidirectional power chord absorption
  segments = absorbPowerChords(segments);

  // 2. Same-root absorption (short chord + same root as neighbor → absorb)
  segments = absorbSameRoot(segments, minDur);

  // 3. Remaining short chords → extend previous
  segments = filterByDuration(segments, minDur);

  // 4. Simplify if requested
  if (options.simplify) {
    segments = simplifyChords(segments);
  }

  // 5. Re-merge adjacent identical chords
  segments = mergeAdjacent(segments);

  // 6. Key detection
  const key = detectKey(segments);

  // 7. Key-aware analysis
  const { flaggedSegments, suggestions } = analyzeAgainstKey(segments, key);

  // 8. Group into lines
  const lines = groupIntoLines(flaggedSegments, options.chordsPerLine);

  // 9. Unique chords used
  const seen = new Set<string>();
  for (const s of flaggedSegments) seen.add(s.chord);
  const uniqueChords = [...seen];

  return {
    key,
    segments: flaggedSegments,
    lines,
    uniqueChords,
    suggestions,
  };
}

// ── Step 1: Power chord absorption (bidirectional) ──

function absorbPowerChords(segments: Seg[]): Seg[] {
  if (segments.length < 2) return segments;

  const absorbed = new Set<number>();

  // Forward pass: X5 before a named chord with same root
  for (let i = 0; i < segments.length - 1; i++) {
    if (absorbed.has(i)) continue;
    const seg = segments[i];
    const next = segments[i + 1];
    if (seg.typeSymbol === '5' && next.root === seg.root && next.typeSymbol !== '5') {
      next.startTime = seg.startTime;
      next.duration = next.endTime - next.startTime;
      absorbed.add(i);
    }
  }

  // Backward pass: X5 after a named chord with same root
  for (let i = segments.length - 1; i >= 1; i--) {
    if (absorbed.has(i)) continue;
    const seg = segments[i];
    const prev = segments[i - 1];
    if (seg.typeSymbol === '5' && !absorbed.has(i - 1) && prev.root === seg.root && prev.typeSymbol !== '5') {
      prev.endTime = seg.endTime;
      prev.duration = prev.endTime - prev.startTime;
      absorbed.add(i);
    }
  }

  return segments.filter((_, i) => !absorbed.has(i));
}

// ── Step 2: Same-root absorption ──
// If a chord is shorter than threshold and shares root with a neighbor,
// absorb it into the longer neighbor.

function absorbSameRoot(segments: Seg[], minDuration: number): Seg[] {
  if (segments.length < 2) return segments;

  const absorbed = new Set<number>();

  for (let i = 0; i < segments.length; i++) {
    if (absorbed.has(i)) continue;
    const seg = segments[i];
    if (seg.duration >= minDuration) continue; // long enough, keep it

    const prev = i > 0 && !absorbed.has(i - 1) ? segments[i - 1] : null;
    const next = i < segments.length - 1 ? segments[i + 1] : null;

    // Prefer merging into the neighbor with the same root
    if (next && next.root === seg.root && !absorbed.has(i + 1)) {
      next.startTime = seg.startTime;
      next.duration = next.endTime - next.startTime;
      absorbed.add(i);
    } else if (prev && prev.root === seg.root) {
      prev.endTime = seg.endTime;
      prev.duration = prev.endTime - prev.startTime;
      absorbed.add(i);
    }
  }

  return segments.filter((_, i) => !absorbed.has(i));
}

// ── Step 3: Duration filter (catch-all for remaining short chords) ──

function filterByDuration(segments: Seg[], minDuration: number): Seg[] {
  if (segments.length === 0) return segments;

  const result: Seg[] = [];

  for (const seg of segments) {
    if (seg.duration >= minDuration) {
      result.push({ ...seg });
    } else if (result.length > 0) {
      // Extend the previous segment
      result[result.length - 1].endTime = seg.endTime;
      result[result.length - 1].duration =
        result[result.length - 1].endTime - result[result.length - 1].startTime;
    }
  }

  return result;
}

// ── Step 4: Simplification ──

function simplifyChords(segments: Seg[]): Seg[] {
  return segments.map(seg => {
    const simpleType = SIMPLIFY_MAP[seg.typeSymbol] ?? seg.typeSymbol;
    return { ...seg, chord: seg.root + simpleType, typeSymbol: simpleType };
  });
}

// ── Step 5: Merge adjacent identical ──

function mergeAdjacent(segments: Seg[]): Seg[] {
  if (segments.length === 0) return [];

  const result: Seg[] = [{ ...segments[0] }];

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

// ── Step 6: Key detection ──

function detectKey(segments: Seg[]): KeyInfo {
  const distribution = new Array(12).fill(0);

  for (const seg of segments) {
    const idx = PITCH_CLASSES.indexOf(seg.root);
    if (idx >= 0) distribution[idx] += seg.duration;
  }

  const total = distribution.reduce((a: number, b: number) => a + b, 0);
  if (total === 0) {
    return { name: '?', mode: 'major', label: 'Unknown', confidence: 0, diatonicChords: [] };
  }
  for (let i = 0; i < 12; i++) distribution[i] /= total;

  let bestKey = 0;
  let bestMode: 'major' | 'minor' = 'major';
  let bestCorr = -Infinity;

  for (let root = 0; root < 12; root++) {
    const corrMaj = pearsonCorrelation(rotateArray(distribution, root), MAJOR_PROFILE);
    const corrMin = pearsonCorrelation(rotateArray(distribution, root), MINOR_PROFILE);

    if (corrMaj > bestCorr) { bestCorr = corrMaj; bestKey = root; bestMode = 'major'; }
    if (corrMin > bestCorr) { bestCorr = corrMin; bestKey = root; bestMode = 'minor'; }
  }

  const name = PITCH_CLASSES[bestKey];
  const modeLabel = bestMode === 'major' ? 'Major' : 'Minor';
  const diatonicChords = buildDiatonicChords(bestKey, bestMode);

  return {
    name,
    mode: bestMode,
    label: `${name} ${modeLabel}`,
    confidence: Math.max(0, bestCorr),
    diatonicChords,
  };
}

function buildDiatonicChords(rootIdx: number, mode: 'major' | 'minor'): string[] {
  const scale = mode === 'major' ? MAJOR_SCALE : MINOR_SCALE;
  return scale.map(({ interval, quality }) => {
    const noteIdx = (rootIdx + interval) % 12;
    return PITCH_CLASSES[noteIdx] + quality;
  });
}

// ── Step 7: Key-aware suggestions ──

function analyzeAgainstKey(
  segments: Seg[],
  key: KeyInfo,
): { flaggedSegments: HumanizedSegment[]; suggestions: ChordSuggestion[] } {
  const scale = key.mode === 'major' ? MAJOR_SCALE : MINOR_SCALE;
  const rootIdx = PITCH_CLASSES.indexOf(key.name);
  const suggestions: ChordSuggestion[] = [];
  const seenSuggestions = new Set<string>();

  // Build a map: pitch class index → expected quality in this key
  const expectedQuality = new Map<number, string>();
  for (const { interval, quality } of scale) {
    expectedQuality.set((rootIdx + interval) % 12, quality);
  }

  const flaggedSegments: HumanizedSegment[] = segments.map(seg => {
    const chordRootIdx = PITCH_CLASSES.indexOf(seg.root);
    const expected = expectedQuality.get(chordRootIdx);

    let outOfKey = false;
    let suggestion: string | undefined;

    // Get the "base quality" of this chord for comparison
    // maj7/7/sus2/sus4/5 → treat as major for key analysis
    // m7 → treat as minor
    const baseQuality = getBaseQuality(seg.typeSymbol);

    if (expected === undefined) {
      // Root note not in the key at all
      outOfKey = true;

      // Find the nearest diatonic root
      const nearest = findNearestDiatonic(chordRootIdx, rootIdx, scale);
      if (nearest) {
        suggestion = nearest;
        if (!seenSuggestions.has(seg.chord)) {
          seenSuggestions.add(seg.chord);
          suggestions.push({
            chord: seg.chord,
            suggestion: nearest,
            reason: `${seg.root} is not in the key of ${key.label}`,
          });
        }
      }
    } else if (baseQuality !== expected) {
      // Root is in key but quality doesn't match
      // e.g., F#maj7 in D Major should be F#m
      const correctChord = seg.root + expected;
      outOfKey = true;
      suggestion = correctChord;

      if (!seenSuggestions.has(seg.chord)) {
        seenSuggestions.add(seg.chord);
        suggestions.push({
          chord: seg.chord,
          suggestion: correctChord,
          reason: `In ${key.label}, ${seg.root} is typically ${correctChord}`,
        });
      }
    }

    return {
      chord: seg.chord,
      root: seg.root,
      typeSymbol: seg.typeSymbol,
      notes: seg.notes,
      startTime: seg.startTime,
      endTime: seg.endTime,
      duration: seg.duration,
      confidence: seg.confidence,
      outOfKey,
      suggestion,
    };
  });

  return { flaggedSegments, suggestions };
}

function getBaseQuality(typeSymbol: string): string {
  switch (typeSymbol) {
    case 'm': case 'm7': return 'm';
    case 'dim': return 'dim';
    case 'aug': return 'aug';
    default: return ''; // major, maj7, 7, sus2, sus4, 5 → treat as major
  }
}

function findNearestDiatonic(
  chordRoot: number,
  keyRoot: number,
  scale: { interval: number; quality: string }[],
): string | null {
  // Check 1 semitone up and down for a diatonic match
  for (const offset of [1, -1]) {
    const candidate = (chordRoot + offset + 12) % 12;
    for (const { interval, quality } of scale) {
      if ((keyRoot + interval) % 12 === candidate) {
        return PITCH_CLASSES[candidate] + quality;
      }
    }
  }
  return null;
}

// ── Utilities ──

function pearsonCorrelation(a: number[], b: number[]): number {
  const n = a.length;
  let sumA = 0, sumB = 0, sumAB = 0, sumA2 = 0, sumB2 = 0;
  for (let i = 0; i < n; i++) {
    sumA += a[i]; sumB += b[i]; sumAB += a[i] * b[i];
    sumA2 += a[i] * a[i]; sumB2 += b[i] * b[i];
  }
  const num = n * sumAB - sumA * sumB;
  const den = Math.sqrt((n * sumA2 - sumA * sumA) * (n * sumB2 - sumB * sumB));
  return den > 0 ? num / den : 0;
}

function rotateArray(arr: number[], shift: number): number[] {
  const n = arr.length;
  const result = new Array(n);
  for (let i = 0; i < n; i++) result[i] = arr[(i + shift) % n];
  return result;
}

function groupIntoLines(
  segments: HumanizedSegment[],
  chordsPerLine: number,
): ChordLine[] {
  const lines: ChordLine[] = [];
  for (let i = 0; i < segments.length; i += chordsPerLine) {
    const chords = segments.slice(i, i + chordsPerLine);
    lines.push({ startTime: chords[0].startTime, chords });
  }
  return lines;
}
