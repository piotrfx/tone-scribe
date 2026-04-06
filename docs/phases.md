# Tone Scribe — Phased Delivery Plan

Each phase is self-contained and delivers a working, testable increment.

---

## Phase 0: Proof of Concept — Mic to Note Name

**Goal:** Capture microphone audio in the browser and display the detected musical note in real time.

**Scope:**
- Browser requests mic access via `getUserMedia()`
- Audio routed through Web Audio API `AnalyserNode` (FFT)
- Detect dominant frequency from FFT data
- Map frequency → note name (C4, D#5, etc.) using equal temperament formula
- Display: current note name, frequency in Hz, octave number
- Minimal UI — just a centered display, no styling concerns yet

**Key decisions to make:**
- Vanilla JS vs lightweight framework (Vite + vanilla is likely enough)
- FFT size (2048 or 4096 — tradeoff between frequency resolution and latency)
- Pitch detection algorithm: simple FFT peak vs autocorrelation vs YIN
- Test with voice, guitar, piano, whistle — document what works and what doesn't

**Deliverable:** A single HTML page that listens to the mic and shows the note you're playing/singing.

**Success criteria:**
- Correctly identifies single notes within ±1 semitone
- Latency under 100ms (feels real-time)
- Works in Chrome and Firefox

---

## Phase 1: Visual Feedback + Note History

**Goal:** Make the detection useful — show accuracy, history, and confidence.

**Scope:**
- Cents deviation indicator (how sharp/flat from the exact note, ±50 cents)
- Tuner-style gauge or needle visualization
- Note history strip — scrolling timeline of recently detected notes
- Volume/amplitude indicator (ignore silence, show when signal is too quiet)
- Confidence threshold — only display a note when detection confidence is above a threshold
- Responsive layout — works on desktop and mobile browsers

**Deliverable:** A functional chromatic tuner + note logger in the browser.

**Success criteria:**
- Cents accuracy within ±5 cents for clean signals
- Note history captures a playable sequence
- Silent/noisy input doesn't produce false notes

---

## Phase 2: Chord Detection

**Goal:** Detect chords from polyphonic audio (multiple simultaneous notes).

**Scope:**
- Extract chroma features from audio — 12-bin energy vector (one per pitch class: C, C#, D, ... B)
- Build chord template library:
  - Major, minor (all 12 roots)
  - Dominant 7th, major 7th, minor 7th
  - Diminished, augmented
  - Suspended (sus2, sus4)
  - Power chords (5th)
- Template matching — correlate chroma vector against each template, pick highest match
- Display: chord name (e.g., "Am7"), constituent notes, confidence score
- Chord history timeline — sequence of detected chords

**Key challenges:**
- Polyphonic detection is noisier than single-note — need good windowing and smoothing
- Inversions (C/E vs C) are hard to distinguish without bass note isolation
- Transition detection — when does one chord end and the next begin?

**Research needed:**
- Evaluate Chroma.js or librosa-style chroma extraction in JS
- Consider Web Audio API `AnalyserNode` with custom FFT post-processing
- Look at Tonnetz or other music-theory-based matching approaches

**Deliverable:** Real-time chord display from mic input.

**Success criteria:**
- Correctly identifies major and minor chords from clean guitar/piano input
- At least 70% accuracy on common chord progressions (I-V-vi-IV, etc.)
- Chord changes detected within 200ms

---

## Phase 3: Audio File Analysis

**Goal:** Upload an audio file (MP3, WAV) and extract notes + chords from the full track.

**Scope:**
- File upload UI — drag-and-drop or file picker
- Decode audio file using Web Audio API `decodeAudioData()` or `AudioContext`
- Run pitch detection across the full file (not real-time — batch processing)
- Two processing modes:
  1. **Browser-only (JS):** chroma + template matching for chords, FFT peak detection for melody
  2. **Server-assisted (Python):** Basic Pitch (Spotify) for polyphonic note detection — much more accurate
- Output: timeline of detected notes with timestamps, chord progression chart
- Playback with synchronized highlight — play the audio while showing which notes/chords are active

**Architecture decision:**
- Browser-only keeps it simple, zero backend, but lower accuracy on complex audio
- Python backend (FastAPI or Flask) enables Basic Pitch, Demucs, librosa — significantly better results
- Hybrid: browser for real-time mic, Python API for file analysis
- **Recommendation: start browser-only, add Python backend when accuracy demands it**

**Deliverable:** Upload a song, see a timeline of notes and chords.

**Success criteria:**
- Processes a 3-minute MP3 in under 30 seconds
- Chord detection accuracy ≥ 60% on pop/rock songs with clear harmonic content
- Note timeline aligns with audible events (within ±100ms)

---

## Phase 4: Sheet Music Output

**Goal:** Render detected notes as readable music notation and allow export.

**Scope:**
- Quantize detected notes to musical grid (snap to nearest beat/subdivision)
- Determine time signature and tempo (from onset detection or user input)
- Render notation using VexFlow (JavaScript music notation library)
  - Treble clef (melody)
  - Chord symbols above staff
  - Bar lines, time signature, key signature
- Export formats:
  - MIDI file — compatible with any DAW or notation software
  - MusicXML — compatible with MuseScore, Finale, Sibelius
  - ABC notation — simple text format, widely supported
  - PDF (via print/save)

**Key challenges:**
- Rhythm quantization — raw onset times don't align to a grid, need intelligent snapping
- Key signature detection — analyze note distribution to guess most likely key
- Enharmonic spelling — is it C# or Db? Depends on key context
- Multi-voice notation (melody + chords) — layout is non-trivial

**Deliverable:** Sheet music display of transcribed audio with export options.

**Success criteria:**
- Notation is musically readable (correct note heads, stems, beams, bar lines)
- Export produces valid MIDI and MusicXML files that open in MuseScore
- Simple melodies (single voice, clear rhythm) render correctly

---

## Phase 5: Advanced Features

**Goal:** Production polish, source separation, and advanced analysis.

**Scope:**
- **Source separation** — use Demucs (Meta) to split a song into stems (vocals, bass, drums, other), then transcribe each stem independently. Requires Python backend.
- **Tempo detection** — auto-detect BPM from onset patterns
- **Key detection** — analyze pitch class distribution to determine musical key
- **Rhythm analysis** — detect time signature, syncopation, swing
- **Instrument identification** — classify which instrument is playing (optional, ML-based)
- **UI polish** — dark/light themes, keyboard shortcuts, drag-to-select regions, zoom on timeline
- **Comparison mode** — play along with the transcription, see your accuracy vs the original
- **Save/load projects** — persist analysis results locally (IndexedDB) or to files

**Deliverable:** A polished, full-featured audio transcription web app.

---

## Phase Summary

```
Phase 0  [Foundation]     Mic → note name                    ~1-2 days
Phase 1  [Usability]      Visual feedback + tuner             ~2-3 days
Phase 2  [Core feature]   Chord detection                    ~3-5 days
Phase 3  [Big leap]       Audio file → notes + chords        ~5-7 days
Phase 4  [Output]         Sheet music render + export        ~5-7 days
Phase 5  [Polish]         Separation, rhythm, production UI  ~7-14 days
```

Each phase builds on the previous one. Phase 0 is the minimum viable test — if pitch detection in the browser isn't accurate enough, we'll know immediately and can adjust the approach (e.g., switch to WASM-based detection or server-side processing).
