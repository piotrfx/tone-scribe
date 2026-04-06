import { AudioEngine } from './audio-engine';
import { PitchDetector, NoteInfo } from './pitch-detector';
import { ChordDetector, ChordInfo } from './chord-detector';
import './style.css';

// ── Engine + detectors ──

const engine = new AudioEngine({ sampleRate: 44100, fftSize: 8192 });
const pitchDetector = new PitchDetector({ sampleRate: 44100 });
const chordDetector = new ChordDetector(44100, 8192);

// ── State ──

type Mode = 'note' | 'chord';
let currentMode: Mode = 'note';
let currentNote: NoteInfo | null = null;
let currentChord: ChordInfo | null = null;

const MAX_HISTORY = 24;
const chordHistory: { name: string; time: number }[] = [];

// ── DOM refs ──

const $ = (id: string) => document.getElementById(id)!;

// Mode tabs
const tabNote = $('tab-note');
const tabChord = $('tab-chord');
const viewNote = $('view-note');
const viewChord = $('view-chord');

// Note view
const noteNameEl = $('note-name');
const noteOctaveEl = $('note-octave');
const centsNeedleEl = $('cents-needle');
const freqValueEl = $('freq-value');
const centsValueEl = $('cents-value');

// Chord view
const chordNameEl = $('chord-name');
const chordTypeEl = $('chord-type');
const chordNotesEl = $('chord-notes');
const chordConfEl = $('chord-confidence');
const chordConfFill = $('chord-conf-fill');
const chromaBarEls = Array.from(document.querySelectorAll('.chroma-bar')) as HTMLElement[];
const historyEl = $('chord-history');

// Shared
const volumeFillEl = $('volume-fill');
const btnListenEl = $('btn-listen');
const errorEl = $('error-message');
const idleHintEl = $('idle-hint');

const IN_TUNE_THRESHOLD = 5;

// ── Mode switching ──

function setMode(mode: Mode) {
  currentMode = mode;

  tabNote.classList.toggle('active', mode === 'note');
  tabChord.classList.toggle('active', mode === 'chord');
  viewNote.classList.toggle('hidden', mode !== 'note');
  viewChord.classList.toggle('hidden', mode !== 'chord');
}

tabNote.addEventListener('click', () => setMode('note'));
tabChord.addEventListener('click', () => setMode('chord'));

// ── Frame handler ──

engine.onFrame = (frame) => {
  // Volume meter (always)
  const volPct = Math.min(100, frame.rms * 400);
  volumeFillEl.style.width = `${volPct}%`;

  // Run both detectors every frame
  currentNote = pitchDetector.detect(frame.timeDomain, frame.rms);
  currentChord = chordDetector.detect(frame.frequencyData, frame.rms);

  if (currentMode === 'note') {
    renderNote(currentNote);
  } else {
    renderChord(currentChord);
  }
};

// ── Note renderer ──

function renderNote(info: NoteInfo | null) {
  if (!info) {
    noteNameEl.classList.remove('active', 'in-tune');
    noteOctaveEl.classList.remove('visible');
    centsNeedleEl.classList.remove('visible', 'in-tune');
    freqValueEl.classList.remove('active');
    freqValueEl.textContent = '—';
    centsValueEl.textContent = '—';
    return;
  }

  const inTune = Math.abs(info.cents) <= IN_TUNE_THRESHOLD;

  noteNameEl.textContent = info.note;
  noteNameEl.classList.add('active');
  noteNameEl.classList.toggle('in-tune', inTune);

  noteOctaveEl.textContent = String(info.octave);
  noteOctaveEl.classList.add('visible');

  const pct = 50 + info.cents;
  centsNeedleEl.style.left = `${Math.max(0, Math.min(100, pct))}%`;
  centsNeedleEl.classList.add('visible');
  centsNeedleEl.classList.toggle('in-tune', inTune);

  freqValueEl.textContent = info.frequency.toFixed(1);
  freqValueEl.classList.add('active');

  const sign = info.cents > 0 ? '+' : '';
  centsValueEl.textContent = `${sign}${info.cents}`;
}

// ─��� Chord renderer ──

let lastRenderedChord = '';

function renderChord(info: ChordInfo | null) {
  if (!info) {
    chordNameEl.textContent = '—';
    chordNameEl.classList.remove('active');
    chordTypeEl.textContent = '';
    chordNotesEl.textContent = '';
    chordConfEl.textContent = '';
    chordConfFill.style.width = '0%';
    dimChromaBars();
    return;
  }

  // Chord name
  chordNameEl.textContent = info.root;
  chordNameEl.classList.add('active');
  chordTypeEl.textContent = info.typeSymbol;

  // Constituent notes
  chordNotesEl.textContent = info.notes.join(' · ');

  // Confidence
  const confPct = Math.round(info.confidence * 100);
  chordConfEl.textContent = `${confPct}%`;
  chordConfFill.style.width = `${confPct}%`;

  // Chroma visualization
  if (info.chroma) {
    for (let i = 0; i < 12 && i < chromaBarEls.length; i++) {
      const val = info.chroma[i];
      chromaBarEls[i].style.height = `${Math.round(val * 100)}%`;
      chromaBarEls[i].classList.toggle('lit', val > 0.3);
    }
  }

  // History
  if (info.name !== lastRenderedChord) {
    lastRenderedChord = info.name;
    chordHistory.push({ name: info.name, time: Date.now() });
    if (chordHistory.length > MAX_HISTORY) chordHistory.shift();
    renderHistory();
  }
}

function dimChromaBars() {
  for (const bar of chromaBarEls) {
    bar.style.height = '4%';
    bar.classList.remove('lit');
  }
}

function renderHistory() {
  historyEl.innerHTML = '';
  for (const entry of chordHistory) {
    const chip = document.createElement('span');
    chip.className = 'history-chip';
    chip.textContent = entry.name;
    historyEl.appendChild(chip);
  }
  // Auto-scroll to end
  historyEl.scrollLeft = historyEl.scrollWidth;
}

// ── Listen button ──

btnListenEl.addEventListener('click', async () => {
  if (engine.isRunning) {
    engine.stop();
    btnListenEl.textContent = 'Listen';
    btnListenEl.classList.remove('active');
    document.body.classList.remove('listening');
    idleHintEl.style.display = '';
    errorEl.classList.remove('visible');
    resetAll();
  } else {
    try {
      errorEl.classList.remove('visible');
      idleHintEl.style.display = 'none';
      await engine.start();
      btnListenEl.textContent = 'Stop';
      btnListenEl.classList.add('active');
      document.body.classList.add('listening');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Microphone access denied';
      errorEl.textContent = msg;
      errorEl.classList.add('visible');
    }
  }
});

function resetAll() {
  // Note view
  noteNameEl.textContent = '—';
  noteNameEl.classList.remove('active', 'in-tune');
  noteOctaveEl.textContent = '';
  noteOctaveEl.classList.remove('visible');
  centsNeedleEl.classList.remove('visible', 'in-tune');
  centsNeedleEl.style.left = '50%';
  freqValueEl.textContent = '—';
  freqValueEl.classList.remove('active');
  centsValueEl.textContent = '—';

  // Chord view
  chordNameEl.textContent = '—';
  chordNameEl.classList.remove('active');
  chordTypeEl.textContent = '';
  chordNotesEl.textContent = '';
  chordConfEl.textContent = '';
  chordConfFill.style.width = '0%';
  dimChromaBars();

  // Shared
  volumeFillEl.style.width = '0%';
  lastRenderedChord = '';
}
