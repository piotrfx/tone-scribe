# Tone Scribe — Tech Research

## Pitch Detection Algorithms

### 1. FFT Peak Detection (simplest)
- How: Run FFT on audio buffer, find the bin with the highest magnitude
- Pros: Fast, built into Web Audio API (`AnalyserNode.getFloatFrequencyData()`)
- Cons: Frequency resolution limited by FFT size. At 44100Hz sample rate and FFT size 4096, each bin = ~10.8Hz. That's fine above C4 (262Hz) but too coarse for low notes. Also picks up harmonics easily (detects octave above the fundamental)
- Best for: Quick prototyping, Phase 0 proof of concept

### 2. Autocorrelation
- How: Correlate the signal with a delayed copy of itself, find the lag with highest correlation = period of the fundamental frequency
- Pros: Better at finding fundamental frequency (ignores harmonics), works well for voice and monophonic instruments
- Cons: More computation, needs careful windowing, struggles with very low or very high frequencies
- Best for: Single-note detection in Phase 0-1

### 3. YIN Algorithm
- How: Improved autocorrelation with cumulative mean normalized difference function — reduces octave errors
- Pros: Best accuracy for monophonic pitch detection, industry standard
- Cons: Monophonic only, more complex to implement
- Libraries: `pitchy` (JS), `aubio` (C/Python), `pyin` in librosa
- Best for: Production-quality single-note detection

### 4. CREPE (ML-based)
- How: Convolutional neural network trained on pitch detection
- Pros: State-of-the-art accuracy, handles noisy environments well
- Cons: Requires TensorFlow, heavier computation, may need WASM/WebGL for browser
- Libraries: `crepe` (Python), could run via ONNX.js in browser
- Best for: When autocorrelation/YIN isn't accurate enough

### 5. Basic Pitch (Spotify)
- How: Neural network for polyphonic pitch detection — detects multiple simultaneous notes
- Pros: Best open-source tool for full song transcription, outputs MIDI with note onsets/offsets/velocities
- Cons: Python only (no JS port), not real-time, needs server
- Library: `basic-pitch` (pip install basic-pitch)
- Best for: Phase 3 audio file analysis

## JavaScript Libraries

| Library | Purpose | Size | Notes |
|---|---|---|---|
| `pitchy` | Pitch detection (autocorrelation) | ~5KB | Lightweight, good accuracy, browser-native |
| `ml5.js` | ML pitch detection (CREPE wrapper) | ~500KB+ | Heavier but more accurate, TensorFlow.js based |
| `Meyda` | Audio feature extraction (chroma, MFCC, etc.) | ~30KB | Great for chord detection — extracts chroma features |
| `Tone.js` | Web Audio framework | ~150KB | Overkill for detection, but useful if we add synthesis later |
| `VexFlow` | Music notation rendering | ~200KB | Industry standard for browser sheet music |
| `abcjs` | ABC notation rendering | ~100KB | Simpler alternative to VexFlow |
| `Essentia.js` | Audio analysis (WASM port of C++ library) | ~2MB | Heavy but comprehensive — pitch, chords, tempo, key |

## Python Libraries (for server-side / Phase 3+)

| Library | Purpose | Notes |
|---|---|---|
| `basic-pitch` | Polyphonic note detection | Spotify, state-of-the-art, outputs MIDI |
| `librosa` | Audio analysis (chroma, onsets, tempo) | Standard Python audio library |
| `demucs` | Source separation (vocals/bass/drums/other) | Meta, best open-source separator |
| `music21` | Music theory + notation + MusicXML export | MIT, comprehensive music toolkit |
| `pretty_midi` | MIDI file read/write | Lightweight MIDI handling |
| `madmom` | Beat/tempo/onset detection | Focused on rhythm analysis |

## Frequency-to-Note Mapping

Standard tuning: A4 = 440Hz

```
Note number (MIDI): n
Frequency: f = 440 × 2^((n - 69) / 12)
Inverse: n = 69 + 12 × log2(f / 440)

Note name from MIDI number:
  names = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
  note = names[n % 12]
  octave = floor(n / 12) - 1

Cents deviation from nearest note:
  cents = 1200 × log2(f / f_nearest)
  where f_nearest = 440 × 2^((round(n) - 69) / 12)
```

## Chroma Feature Extraction

Chroma = 12-dimensional vector representing energy in each pitch class (C through B), regardless of octave.

```
Steps:
1. Compute FFT of audio frame
2. Map each FFT bin to its corresponding pitch class
3. Sum magnitudes per pitch class across all octaves
4. Normalize the 12-bin vector

Result: [C, C#, D, D#, E, F, F#, G, G#, A, A#, B] — values 0.0 to 1.0
```

## Chord Template Matching

Each chord type has a binary template (which pitch classes are present):

```
C major:  [1, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0]  (C, E, G)
C minor:  [1, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0]  (C, Eb, G)
C7:       [1, 0, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]  (C, E, G, Bb)
Cm7:      [1, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0]  (C, Eb, G, Bb)
Cmaj7:    [1, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 1]  (C, E, G, B)
Cdim:     [1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0]  (C, Eb, Gb)
Caug:     [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]  (C, E, G#)
Csus2:    [1, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0]  (C, D, G)
Csus4:    [1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0]  (C, F, G)

To match: rotate template for each root note, compute cosine similarity
with the observed chroma vector. Highest similarity = detected chord.
```

## Browser Constraints

- **Mic access:** requires HTTPS or localhost, user must grant permission
- **Audio processing:** runs on main thread unless using AudioWorklet (recommended for low latency)
- **FFT size tradeoff:** larger = better frequency resolution but more latency
  - 2048 bins at 44100Hz → ~46ms window, ~21.5Hz resolution
  - 4096 bins at 44100Hz → ~93ms window, ~10.8Hz resolution
  - 8192 bins at 44100Hz → ~186ms window, ~5.4Hz resolution
- **AudioWorklet:** runs in a separate thread, lower latency, but more complex setup
- **WASM:** can run C/C++ audio libraries (like Essentia) at near-native speed in browser
