# Tone Scribe

Browser-based audio-to-music transcription. Detects musical notes and chords from your microphone or audio files — no backend, no accounts, runs entirely in the browser.

## Features

### Live Tuner (`/`)
- Real-time **single note detection** from your microphone
- YIN-inspired autocorrelation pitch detection — accurate to ±5 cents
- Chromatic tuner with cents deviation gauge
- **Chord detection mode** — identifies chords from polyphonic audio (guitar strums, piano, etc.)
- Chroma visualizer showing energy per pitch class
- Detects 120 chord types (major, minor, 7th, maj7, m7, dim, aug, sus2, sus4, power × all 12 roots)

### Analyze (`/analyze.html`)
- Upload MP3, WAV, OGG, or FLAC files
- Full song chord extraction via FFT → chroma → template matching
- Waveform + chord timeline visualization with color-coded segments
- Audio playback synced to detected chords
- Click anywhere on the timeline to seek

### Songbook (`/songbook.html`)
- Same analysis engine, but with **human-readable output**
- Chord chart layout like a real songbook — timestamps, clean rows
- **Minimum duration filter** — removes micro-changes (adjustable 100ms–2000ms)
- **Power chord absorption** — `A5` before `Amaj7` merges into `Amaj7`
- **Simple / Full mode** — simplify `Cmaj7 → C`, `Cm7 → Cm`, etc.
- **Key detection** — Krumhansl-Schmuckler algorithm
- Adjustable chords-per-line (2–8)
- Playback with active chord highlighting and auto-scroll

## Quick Start

### Docker

```bash
docker compose up -d
```

Open http://localhost:3900

### Local Development

```bash
npm install
npm run dev
```

Opens on http://localhost:5173 with hot reload.

### Static Build

```bash
npm run build
```

Serve the `dist/` folder with any web server.

## How It Works

**Single note detection:**
```
Microphone → Web Audio API → AnalyserNode
  → YIN autocorrelation (4096 samples, 44.1kHz)
  → frequency → note name (A4 = 440Hz, equal temperament)
```

**Chord detection (live):**
```
Microphone → FFT → 12-bin chroma vector (C through B)
  → cosine similarity against 120 chord templates
  → temporal smoothing → detected chord
```

**File analysis:**
```
Audio file → decodeAudioData → mono mixdown
  → slide 8192-sample Hanning window every 100ms
  → custom Cooley-Tukey FFT → magnitude spectrum
  → chroma extraction → chord template matching
  → merge consecutive identical chords into segments
```

**Songbook post-processing:**
```
Raw segments → minimum duration filter → power chord absorption
  → chord simplification (optional) → re-merge adjacent
  → Krumhansl-Schmuckler key detection → chord chart layout
```

## Tech Stack

- **Vite** + **TypeScript** — zero frameworks, vanilla DOM
- **Web Audio API** — mic capture, FFT, audio decode
- **Custom FFT** — radix-2 Cooley-Tukey for offline file analysis
- **Docker** — multi-stage build (node → nginx:alpine)
- No backend, no dependencies beyond Vite + TypeScript

## Project Structure

```
tone-scribe/
  index.html              # Live tuner (note + chord modes)
  analyze.html            # File upload + timeline analysis
  songbook.html           # Humanized chord chart
  src/
    audio-engine.ts       # Shared mic/audio context management
    pitch-detector.ts     # YIN autocorrelation note detection
    chord-detector.ts     # Chroma extraction + template matching (live)
    file-analyzer.ts      # Offline file analysis pipeline
    fft.ts                # Radix-2 Cooley-Tukey FFT
    chord-humanizer.ts    # Post-processing: filtering, simplification, key detection
    main.ts               # Live tuner page logic
    analyze.ts            # Analyze page logic
    songbook.ts           # Songbook page logic
    style.css             # Live tuner styles
    analyze.css           # Analyze page styles
    songbook.css          # Songbook page styles
  docs/
    phases.md             # Development phases roadmap
    research.md           # Algorithm research and library comparison
    USER_MANUAL.md        # Usage guide
  Dockerfile
  docker-compose.yml
  nginx.conf
```

## Browser Support

Requires a browser with Web Audio API support:
- Chrome / Edge (recommended)
- Firefox
- Safari (limited — mic access may require HTTPS)

Microphone access requires HTTPS or `localhost`.

## Roadmap

See [docs/phases.md](docs/phases.md) for the full plan.

- [x] Phase 0 — Mic → note detection
- [x] Phase 1 — Tuner UI with cents gauge
- [x] Phase 2 — Real-time chord detection
- [x] Phase 3 — Audio file analysis + songbook
- [ ] Phase 4 — Sheet music output (VexFlow / MusicXML export)
- [ ] Phase 5 — Source separation (Demucs), tempo detection, MIDI export

## Feedback & Requests

Have a feature request, bug report, or suggestion? Reach out:

- **Website:** [inte.team](https://inte.team) — use the contact form
- **Email:** support@inte.team
- **GitHub:** Open an issue on this repo

## License

MIT
