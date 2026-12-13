# Tone Scribe: "Learn a Song" (concept v0.1)

Status: **concept, discussion only. No code yet.**
Started 2026-12-11. This doc is meant to settle over several sessions, so open questions stay open and are not forced.

## 1. The idea in one line

Get a song's melody into Tone Scribe, from a score or by humming, and show it as **note letters under each lyric syllable**. You learn the right hand one note at a time, then add a left hand or bass line, and move to the five-line staff once you're ready.

## 2. Who it is for and why

- Piotr plays keyboard and guitar by ear and can't yet read the staff fluently. He wants to learn songs he already knows, note by note.
- The goal is personal learning and fun, a break project. It is not a product.

## 3. Decisions so far

| # | Item | Label |
|---|------|-------|
| D1 | Notes with lyrics: every sung syllable shows its note | Decided (Piotr, 2026-12-11) |
| D2 | Learning order: melody first (letters), then the staff, then left hand / bass | Decided (Piotr, 2026-12-11) |
| D3 | English note names (C D E F G A **B**). No Polish H setting needed | Decided (Piotr, 2026-12-11) |
| D4 | Two ways in: **import a score** (MusicXML) and **hum or play the melody** into the mic. Humming covers songs with no score | Decided (Piotr, 2026-12-11) |
| D5 | Test song: "Wlazl kotek" (Polish nursery song, 2 lines, 18 notes, C to G). Goal song: "Nothing's Gonna Change My Love for You" (Dana Winner's cover is his ear reference; the score he has is UG's Official tab of the George Benson original) | Decided (Piotr, 2026-12-11) |
| P1 | Rhythm is **ignored** in the letters view v1. The lyrics carry the rhythm, since he knows the song | Proposed, pending confirmation |
| P2 | Learn in **C first** (transpose), then move to the recording's key to play along | Proposed, pending confirmation |
| P3 | Content imported from Ultimate Guitar (or any paid source) **stays on his machine**. It is never committed, because this repo is public | Proposed, pending confirmation |

## 4. Natural flow (the real lifecycle, stage by stage)

| Stage | Need | Covered by |
|-------|------|------------|
| 1. Pick a song | A source for the notes | Score import (A) or hum (B), see section 5 |
| 2. Get notes in | Music recognition and humming both make mistakes | **Simple note editor**: click a note, change it, delete it or insert one. Must-have, not optional |
| 3. Check by ear | Hear what the app thinks the melody is | **Play back** the melody (simple Web Audio tone), phrase by phrase, with a slow mode |
| 4. Learn the melody | Read and practise line by line | Letters under syllables, one lyric line per row, loop one phrase |
| 5. Check yourself | Did I play the right next note? | **Follow mode**: the mic listens (existing pitch detector) and the next note lights up when you hit it. Later phase |
| 6. Read the staff | Move from letters to notes | Toggle: letters only / letters on the staff / staff only. Same data, different view |
| 7. Left hand / bass | A second line to learn | From the score's lower staff (piano) or from chord roots (Tone Scribe already detects chords from audio) |
| 8. Play along with the recording | Score key may not match the recording (cover version) | Transpose by semitones, see the recording's key from the existing analyze page. **Open question Q4** |
| 9. Keep the song | Come back tomorrow | Song library saved in the browser (local only). **Open question Q5** |

## 5. Ways in

**A. Score import (MusicXML).** MusicXML is the standard exchange format, and it stores the lyric syllable on each note. That is exactly the D1 shape.
- From the UG Official tab: Transpose, then Print to PDF, then **Audiveris** (free music recognition tool, runs on the PC, outputs MusicXML), then fix the mistakes in the editor.
- From any MusicXML file someone already has (MuseScore and others export it).
- Melody = the **highest note** of each chord on the upper staff, from the bar where lyrics start. Left hand = the lower staff.

**B. Hum or play (melody mode).** Reuses the existing YIN pitch detector. Each stable note becomes the next note in the song. Then the user types the lyrics and they are split into syllables, one per note.

**C. Later, maybe.** Paste chords-over-lyrics text (gives the left hand only), paste guitar tab text (fret numbers convert to exact notes), or pull the melody from a recording through Stem Studio's vocal stem.

## 6. Technical choices (through the three lenses)

| Choice | Proposed | Ruled out, and why | Label |
|--------|----------|--------------------|-------|
| Where it lives | New page `learn.html`, next to `analyze.html` and `songbook.html` (Vite multi-page input) | Changing the songbook page: it is about chord charts from audio, a different job (team complexity budget) | Proposed |
| MusicXML parsing | Browser `DOMParser` + a small own parser (pitch, alter, octave, chord flag, staff, lyric) | A big parsing library: the app has zero runtime dependencies today, and we need a small subset (team complexity budget) | Proposed |
| Internal song format | One plain JSON shape (notes with syllable, staff, optional duration) that every way in (A, B, C) writes | Keeping MusicXML as the working format: humming does not produce it, and editing XML is fragile (future-proof, poka-yoke) | Proposed |
| Sharps vs flats | Spell by key (Db major shows Db, not C#) | Always sharps: wrong letters for flat keys, which confuses reading later (poka-yoke) | Proposed |
| Staff rendering | Decide later: VexFlow (already named in phases.md Phase 4), abcjs (lyrics built in, simpler) or OpenSheetMusicDisplay (renders MusicXML directly) | Not decided, see Q6 | Open |
| Storage | Browser storage only (IndexedDB or localStorage) | Any server or repo storage: content may be paid/licensed (P3) | Proposed |

## 7. Suggested order (small steps)

1. Internal song format + a letters-and-lyrics view, filled by hand from "Wlazl kotek". This proves the view.
2. MusicXML import (melody from the upper staff, lyrics per note).
3. Note editor + playback.
4. Transpose.
5. Melody mode (hum or play into notes).
6. Staff view toggle.
7. Left-hand line.
8. Follow mode (mic checks the next note).

## 8. Open questions

| # | Question | Who |
|---|----------|-----|
| Q1 | On screen, Transpose -1 works (see Facts). Still to check: does **Print** keep the transposed key, and does it give a clean PDF? | Piotr to check on UG |
| Q2 | Does the UG Official tab offer any export (Guitar Pro, MusicXML, MIDI)? That would skip Audiveris | Piotr to check on UG |
| Q3 | How well does Audiveris read this busy score (stacked notes, ties, "let ring")? Test one page | Test on the Predator |
| Q4 | Which key is Dana Winner's version in? Run it through the analyze page, or check by ear | Later |
| Q5 | Song library: just a list of songs, or also practice progress (phrases learned)? | Piotr |
| Q6 | Staff renderer: VexFlow, abcjs or OpenSheetMusicDisplay. Check size, licence and lyric support first | Technical, decide when step 6 comes |
| Q7 | Does this replace Phase 4 in `phases.md` (sheet music output from detected audio), or sit next to it? | Piotr |

## 9. Facts

**Checked (2026-12-11):**
- Pages today: `index.html` (tuner), `analyze.html`, `songbook.html`, as Vite inputs in `vite.config.ts`.
- `package.json` has no runtime dependencies (dev only: TypeScript, Vite).
- The pitch detector (`src/pitch-detector.ts`) and chord detector (`src/chord-detector.ts`) exist.
- `docs/phases.md` Phase 4 plans notation with VexFlow plus MusicXML, MIDI and ABC export.
- The repo is public (MIT).
- From Piotr's screenshot of the UG Official tab: piano score (treble + bass staff), lyrics under the notes from Verse 1, key Db, tempo 68, buttons for Tempo, Transpose, Backing track and Print. Bars 1 to 5 are an intro with no lyrics.
- Second screenshot, with Transpose -1 ("Tr. -1"): the score redraws in **C major** (no key signature). Verse 1 is almost all white keys; a few sharps (F#, C#, G#) appear in the intro only. The page header still says "Key: Db", so that label does not follow the transpose.

**Not checked:**
- Audiveris and MuseScore are not installed on this machine (no binary found). Not checked on the Predator.
- UG print/export behaviour (Q1, Q2).
- Dana Winner's key (Q4).
- Size and licence of the staff renderers (Q6).
