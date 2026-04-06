import { FileAnalyzer, AnalysisResult } from './file-analyzer';
import { humanize, HumanizedResult } from './chord-humanizer';
import './songbook.css';

const analyzer = new FileAnalyzer();

// ── State ──

let rawResult: AnalysisResult | null = null;
let humanized: HumanizedResult | null = null;
let audioElement: HTMLAudioElement | null = null;
let audioUrl: string | null = null;
let isPlaying = false;
let animFrame = 0;
let fileName = '';

// Settings
let minDurationMs = 400;
let simplify = false;
let chordsPerLine = 4;

// ── DOM refs ──

const $ = (id: string) => document.getElementById(id)!;

const uploadArea = $('upload-area');
const dropZone = $('drop-zone');
const fileInput = $('file-input') as HTMLInputElement;

const processingEl = $('processing');
const fileInfoEl = $('file-info');
const progressFill = $('progress-fill');
const statusEl = $('processing-status');

const resultsEl = $('results');
const songTitle = $('song-title');
const keyBadge = $('key-badge');
const durationBadge = $('duration-badge');
const chordsCountBadge = $('chords-count-badge');

const durationSlider = $('duration-slider') as HTMLInputElement;
const durationValue = $('duration-value');
const perlineSlider = $('perline-slider') as HTMLInputElement;
const perlineValue = $('perline-value');
const btnFull = $('btn-full');
const btnSimple = $('btn-simple');

const btnPlay = $('btn-play');
const timeCurrent = $('time-current');
const timeTotal = $('time-total');
const seekTrack = $('seek-track');
const seekFill = $('seek-fill');

const chordChart = $('chord-chart');
const suggestionsPanel = $('suggestions-panel');
const suggestionsList = $('suggestions-list');
const diatonicList = $('diatonic-list');
const chordsUsedList = $('chords-used-list');
const btnNew = $('btn-new');

// ── File Upload ──

dropZone.addEventListener('click', () => fileInput.click());

dropZone.addEventListener('dragover', (e) => {
  e.preventDefault();
  dropZone.classList.add('dragover');
});

dropZone.addEventListener('dragleave', () => {
  dropZone.classList.remove('dragover');
});

dropZone.addEventListener('drop', (e) => {
  e.preventDefault();
  dropZone.classList.remove('dragover');
  const file = (e as DragEvent).dataTransfer?.files[0];
  if (file) handleFile(file);
});

fileInput.addEventListener('change', () => {
  const file = fileInput.files?.[0];
  if (file) handleFile(file);
});

// ── Analysis ──

async function handleFile(file: File) {
  uploadArea.classList.add('hidden');
  resultsEl.classList.add('hidden');
  processingEl.classList.remove('hidden');

  fileName = file.name.replace(/\.[^.]+$/, '');
  const sizeMB = (file.size / (1024 * 1024)).toFixed(1);
  fileInfoEl.textContent = `${file.name} (${sizeMB} MB)`;
  progressFill.style.width = '0%';
  statusEl.textContent = 'Decoding audio...';

  try {
    rawResult = await analyzer.analyze(file, (pct) => {
      progressFill.style.width = `${Math.round(pct * 100)}%`;
      if (pct > 0.01 && pct < 0.95) {
        statusEl.textContent = `Analyzing... ${Math.round(pct * 100)}%`;
      } else if (pct >= 0.95) {
        statusEl.textContent = 'Building chord chart...';
      }
    });

    if (audioUrl) URL.revokeObjectURL(audioUrl);
    audioUrl = URL.createObjectURL(file);
    audioElement = new Audio(audioUrl);
    audioElement.addEventListener('ended', () => {
      isPlaying = false;
      btnPlay.innerHTML = '&#9654;';
      btnPlay.classList.remove('playing');
      cancelAnimationFrame(animFrame);
    });

    reprocess();
    showResults();
  } catch (err) {
    statusEl.textContent = `Error: ${err instanceof Error ? err.message : 'Failed to analyze'}`;
    progressFill.style.width = '0%';
  }
}

function reprocess() {
  if (!rawResult) return;

  humanized = humanize(rawResult.segments, {
    minDurationMs,
    simplify,
    chordsPerLine,
  });
}

// ── Display ──

function showResults() {
  processingEl.classList.add('hidden');
  resultsEl.classList.remove('hidden');

  renderHeader();
  renderChart();
  renderSuggestions();
  renderDiatonic();
  renderChordsUsed();

  timeTotal.textContent = formatTime(rawResult!.duration);
  timeCurrent.textContent = '0:00';
  isPlaying = false;
  btnPlay.innerHTML = '&#9654;';
  btnPlay.classList.remove('playing');
}

function renderHeader() {
  if (!humanized || !rawResult) return;

  songTitle.textContent = fileName;
  keyBadge.textContent = `Key: ${humanized.key.label}`;
  durationBadge.textContent = formatTime(rawResult.duration);
  chordsCountBadge.textContent = `${humanized.uniqueChords.length} unique chords`;
}

function renderChart() {
  if (!humanized) return;

  chordChart.innerHTML = '';

  for (let li = 0; li < humanized.lines.length; li++) {
    const line = humanized.lines[li];

    const lineEl = document.createElement('div');
    lineEl.className = 'chart-line';
    lineEl.dataset.lineIdx = String(li);

    // Time column
    const timeEl = document.createElement('div');
    timeEl.className = 'chart-time';
    timeEl.textContent = formatTime(line.startTime);
    lineEl.appendChild(timeEl);

    // Chords
    const chordsRow = document.createElement('div');
    chordsRow.className = 'chart-chords';

    for (const seg of line.chords) {
      const chordEl = document.createElement('div');
      chordEl.className = 'chart-chord';
      if (seg.outOfKey) chordEl.classList.add('out-of-key');
      chordEl.dataset.start = String(seg.startTime);
      chordEl.dataset.end = String(seg.endTime);

      const nameSpan = document.createElement('span');
      nameSpan.textContent = seg.chord;
      chordEl.appendChild(nameSpan);

      // Show suggestion as a small hint below the chord
      if (seg.suggestion) {
        const sugSpan = document.createElement('span');
        sugSpan.className = 'chord-suggestion';
        sugSpan.textContent = `\u2192 ${seg.suggestion}?`;
        chordEl.appendChild(sugSpan);
      }

      const durSpan = document.createElement('span');
      durSpan.className = 'chord-dur';
      durSpan.textContent = `${seg.duration.toFixed(1)}s`;
      chordEl.appendChild(durSpan);

      chordEl.addEventListener('click', () => {
        if (audioElement) {
          audioElement.currentTime = seg.startTime;
          updatePlaybackUI();
        }
      });

      chordsRow.appendChild(chordEl);
    }

    // Pad empty slots if line has fewer than chordsPerLine
    const remaining = chordsPerLine - line.chords.length;
    for (let p = 0; p < remaining; p++) {
      const empty = document.createElement('div');
      empty.className = 'chart-chord';
      empty.style.visibility = 'hidden';
      chordsRow.appendChild(empty);
    }

    lineEl.appendChild(chordsRow);
    chordChart.appendChild(lineEl);
  }
}

function renderSuggestions() {
  if (!humanized) return;

  if (humanized.suggestions.length === 0) {
    suggestionsPanel.classList.add('hidden');
    return;
  }

  suggestionsPanel.classList.remove('hidden');
  suggestionsList.innerHTML = '';

  for (const sug of humanized.suggestions) {
    const row = document.createElement('div');
    row.className = 'suggestion-row';

    const from = document.createElement('span');
    from.className = 'sug-from';
    from.textContent = sug.chord;

    const arrow = document.createElement('span');
    arrow.className = 'sug-arrow';
    arrow.textContent = '\u2192';

    const to = document.createElement('span');
    to.className = 'sug-to';
    to.textContent = sug.suggestion;

    const reason = document.createElement('span');
    reason.className = 'sug-reason';
    reason.textContent = sug.reason;

    row.appendChild(from);
    row.appendChild(arrow);
    row.appendChild(to);
    row.appendChild(reason);
    suggestionsList.appendChild(row);
  }
}

function renderDiatonic() {
  if (!humanized) return;
  diatonicList.innerHTML = '';

  for (const chord of humanized.key.diatonicChords) {
    const chip = document.createElement('span');
    chip.className = 'diatonic-chip';
    // Highlight if this chord is actually used in the song
    if (humanized.uniqueChords.includes(chord)) {
      chip.classList.add('used');
    }
    chip.textContent = chord;
    diatonicList.appendChild(chip);
  }
}

function renderChordsUsed() {
  if (!humanized) return;
  chordsUsedList.innerHTML = '';

  for (const chord of humanized.uniqueChords) {
    const chip = document.createElement('span');
    chip.className = 'used-chip';
    // Flag out-of-key chords
    if (!humanized.key.diatonicChords.includes(chord)) {
      chip.classList.add('out-of-key');
    }
    chip.textContent = chord;
    chordsUsedList.appendChild(chip);
  }
}

function renderAll() {
  renderHeader();
  renderChart();
  renderSuggestions();
  renderDiatonic();
  renderChordsUsed();
}

// ── Controls ──

durationSlider.addEventListener('input', () => {
  minDurationMs = parseInt(durationSlider.value);
  durationValue.textContent = `${minDurationMs}ms`;
  reprocess();
  renderAll();
});

perlineSlider.addEventListener('input', () => {
  chordsPerLine = parseInt(perlineSlider.value);
  perlineValue.textContent = String(chordsPerLine);
  reprocess();
  renderAll();
});

btnFull.addEventListener('click', () => {
  simplify = false;
  btnFull.classList.add('active');
  btnSimple.classList.remove('active');
  reprocess();
  renderAll();
});

btnSimple.addEventListener('click', () => {
  simplify = true;
  btnSimple.classList.add('active');
  btnFull.classList.remove('active');
  reprocess();
  renderAll();
});

// ── Playback ──

btnPlay.addEventListener('click', () => {
  if (!audioElement) return;

  if (isPlaying) {
    audioElement.pause();
    isPlaying = false;
    btnPlay.innerHTML = '&#9654;';
    btnPlay.classList.remove('playing');
    cancelAnimationFrame(animFrame);
  } else {
    audioElement.play();
    isPlaying = true;
    btnPlay.innerHTML = '&#9646;&#9646;';
    btnPlay.classList.add('playing');
    tick();
  }
});

seekTrack.addEventListener('click', (e) => {
  if (!audioElement || !rawResult) return;
  const rect = seekTrack.getBoundingClientRect();
  const pct = (e.clientX - rect.left) / rect.width;
  audioElement.currentTime = pct * rawResult.duration;
  updatePlaybackUI();
});

function tick() {
  if (!isPlaying || !audioElement) return;
  updatePlaybackUI();
  animFrame = requestAnimationFrame(tick);
}

function updatePlaybackUI() {
  if (!audioElement || !rawResult || !humanized) return;

  const t = audioElement.currentTime;
  const pct = (t / rawResult.duration) * 100;
  seekFill.style.width = `${pct}%`;
  timeCurrent.textContent = formatTime(t);

  highlightActiveChord(t);
}

function highlightActiveChord(time: number) {
  // Clear previous highlights
  const allChords = chordChart.querySelectorAll('.chart-chord');
  const allLines = chordChart.querySelectorAll('.chart-line');

  allChords.forEach(el => el.classList.remove('playing'));
  allLines.forEach(el => el.classList.remove('active'));

  // Find and highlight current chord
  for (const el of allChords) {
    const htmlEl = el as HTMLElement;
    const start = parseFloat(htmlEl.dataset.start ?? '-1');
    const end = parseFloat(htmlEl.dataset.end ?? '-1');

    if (time >= start && time < end) {
      htmlEl.classList.add('playing');
      htmlEl.closest('.chart-line')?.classList.add('active');

      // Scroll into view if needed
      htmlEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      break;
    }
  }
}

// ── New Analysis ──

btnNew.addEventListener('click', () => {
  if (audioElement) audioElement.pause();
  if (audioUrl) URL.revokeObjectURL(audioUrl);
  audioElement = null;
  audioUrl = null;
  rawResult = null;
  humanized = null;
  isPlaying = false;
  cancelAnimationFrame(animFrame);

  resultsEl.classList.add('hidden');
  processingEl.classList.add('hidden');
  uploadArea.classList.remove('hidden');
  fileInput.value = '';
  btnPlay.innerHTML = '&#9654;';
  btnPlay.classList.remove('playing');
});

// ── Helpers ──

function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}
