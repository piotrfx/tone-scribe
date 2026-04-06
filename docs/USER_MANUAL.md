# Tone Scribe — User Manual

## What Is This?

A browser-based pitch detector. It listens through your microphone and shows you the musical note you're playing or singing — in real time. Works like a chromatic tuner but runs entirely in the browser.

---

## Quick Start

### Option A: Docker (recommended for deployment)

```bash
cd tone-scribe
docker compose up -d
```

Open **http://localhost:3900** in your browser. Done.

To stop:

```bash
docker compose down
```

To rebuild after code changes:

```bash
docker compose up -d --build
```

### Option B: Local development

Requires **Node.js 20+**.

```bash
cd tone-scribe
npm install
npm run dev
```

Opens on **http://localhost:5173** (or next available port). Hot-reloads on file changes.

### Option C: Static build

```bash
npm run build
```

The `dist/` folder contains the full app — serve it with any web server (nginx, Caddy, Apache, or even `npx serve dist`).

---

## How to Use

1. Open the app in **Chrome** or **Firefox** (Safari has limited Web Audio support)
2. Click the **Listen** button in the center
3. Your browser will ask for microphone permission — **Allow** it
4. Play a note, sing, or whistle
5. The display shows:
   - **Note name** — large in the center (C, D, E, F, G, A, B with sharps)
   - **Octave number** — superscript next to the note (e.g. C4 = middle C)
   - **Cents gauge** — needle shows how sharp or flat you are from perfect pitch
   - **Frequency** — exact Hz value
   - **Cents** — numeric deviation (0 = perfect, negative = flat, positive = sharp)
   - **Volume bar** — shows input level at the bottom
6. Click **Stop** to release the microphone

### Tips for Best Results

- **One note at a time** — this is a monophonic detector (single notes). Chords will confuse it. Chord detection comes in Phase 2.
- **Clean signal** — works best in a quiet room. Background noise reduces accuracy.
- **Close to the mic** — the louder and clearer the signal, the better the detection.
- **Sustained notes** — hold a note for at least half a second. Very short staccato notes may not register.
- **Voice works great** — humming or singing "ahhh" on a steady pitch gives the cleanest detection.
- **Guitar/piano** — single notes work well. Let the note ring.

### What the Colors Mean

| Color | Meaning |
|---|---|
| **Amber/gold** | Note detected, but not perfectly in tune |
| **Green** | In tune — within ±5 cents of perfect pitch |
| **Grey** | No note detected (silence or below noise gate) |

### What Are Cents?

Cents measure how far off you are from the exact pitch of a note. There are 100 cents between each semitone (e.g. between C and C#). The gauge shows ±50 cents:

- **0 cents** = perfectly in tune
- **-25 cents** = noticeably flat
- **+25 cents** = noticeably sharp
- **±5 cents** = close enough (shown in green)

---

## HTTPS Requirement

Microphone access requires a **secure context**:

- `localhost` — works without HTTPS (for development)
- Any other domain — needs HTTPS

If deploying behind a reverse proxy (Nginx Proxy Manager, Caddy), make sure HTTPS is enabled.

---

## Troubleshooting

| Problem | Fix |
|---|---|
| No sound detected | Check browser mic permissions. Click the lock icon in the URL bar. |
| Wrong notes | Reduce background noise. Move closer to the mic. Try a cleaner sound source. |
| No button response | Make sure JavaScript is enabled. Try Chrome if using another browser. |
| "Microphone access denied" | You dismissed the permission prompt. Reload the page and click Allow. |
| High latency | Close other audio-heavy tabs. The detector uses ~5% CPU. |

---

## Port Reference

| Setup | URL |
|---|---|
| Docker | http://localhost:3900 |
| Dev server | http://localhost:5173 (or next available) |
| Static build | wherever you serve `dist/` |
