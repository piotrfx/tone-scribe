import { FileAnalyzer, AnalysisResult } from './file-analyzer';
import './analyze.css';

const analyzer = new FileAnalyzer();

// ── State ──

let result: AnalysisResult | null = null;
let audioElement: HTMLAudioElement | null = null;
let audioUrl: string | null = null;
let isPlaying = false;
let animFrame = 0;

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
const btnPlay = $('btn-play');
const timeCurrent = $('time-current');
const timeTotal = $('time-total');
const seekTrack = $('seek-track');
const seekFill = $('seek-fill');
const canvas = $('timeline-canvas') as HTMLCanvasElement;
const currentChordName = $('current-chord-name');
const currentChordNotes = $('current-chord-notes');
const currentChordConf = $('current-chord-conf');
const chordListEl = $('chord-list');
const btnNew = $('btn-new');

// ── Chord color mapping ──

const ROOT_COLORS: Record<string, string> = {
  'C':  '#f5a623',
  'C#': '#e8892a',
  'D':  '#e06c3a',
  'D#': '#d9554a',
  'E':  '#d44a7a',
  'F':  '#9b59b6',
  'F#': '#7c5bbf',
  'G':  '#3b82f6',
  'G#': '#2d9bca',
  'A':  '#22c55e',
  'A#': '#45b87a',
  'B':  '#06b6d4',
};

function chordColor(root: string, alpha = 1): string {
  const hex = ROOT_COLORS[root] || '#5e5a66';
  if (alpha === 1) return hex;
  // Convert hex to rgba
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}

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
  // Show processing
  uploadArea.classList.add('hidden');
  resultsEl.classList.add('hidden');
  processingEl.classList.remove('hidden');

  const sizeMB = (file.size / (1024 * 1024)).toFixed(1);
  fileInfoEl.textContent = `${file.name} (${sizeMB} MB)`;
  progressFill.style.width = '0%';
  statusEl.textContent = 'Decoding audio...';

  try {
    result = await analyzer.analyze(file, (pct) => {
      progressFill.style.width = `${Math.round(pct * 100)}%`;
      if (pct > 0.01 && pct < 0.95) {
        statusEl.textContent = `Analyzing... ${Math.round(pct * 100)}%`;
      } else if (pct >= 0.95) {
        statusEl.textContent = 'Merging segments...';
      }
    });

    // Create audio element for playback
    if (audioUrl) URL.revokeObjectURL(audioUrl);
    audioUrl = URL.createObjectURL(file);
    audioElement = new Audio(audioUrl);
    audioElement.addEventListener('ended', () => {
      isPlaying = false;
      btnPlay.innerHTML = '&#9654;';
      btnPlay.classList.remove('playing');
      cancelAnimationFrame(animFrame);
    });

    showResults();
  } catch (err) {
    statusEl.textContent = `Error: ${err instanceof Error ? err.message : 'Failed to analyze file'}`;
    progressFill.style.width = '0%';
  }
}

// ── Results Display ──

function showResults() {
  if (!result || !audioElement) return;

  processingEl.classList.add('hidden');
  resultsEl.classList.remove('hidden');

  // Time display
  timeTotal.textContent = formatTime(result.duration);
  timeCurrent.textContent = '0:00';

  // Draw timeline
  drawTimeline();

  // Build chord list
  buildChordList();

  // Reset playback state
  isPlaying = false;
  btnPlay.innerHTML = '&#9654;';
  btnPlay.classList.remove('playing');
}

function drawTimeline() {
  if (!result) return;

  const dpr = window.devicePixelRatio || 1;
  const displayWidth = canvas.parentElement!.clientWidth;
  const displayHeight = 180;

  canvas.width = displayWidth * dpr;
  canvas.height = displayHeight * dpr;
  canvas.style.height = `${displayHeight}px`;

  const ctx = canvas.getContext('2d')!;
  ctx.scale(dpr, dpr);

  const w = displayWidth;
  const waveH = 80;
  const chordH = 60;
  const gapY = 8;
  const chordY = waveH + gapY;

  // Background
  ctx.fillStyle = '#1a1a22';
  ctx.fillRect(0, 0, w, displayHeight);

  // ── Waveform ──
  const peaks = result.waveformPeaks;
  const barWidth = w / peaks.length;

  ctx.fillStyle = 'rgba(144, 140, 150, 0.4)';
  for (let i = 0; i < peaks.length; i++) {
    const h = peaks[i] * waveH * 0.9;
    const x = i * barWidth;
    const y = waveH / 2 - h / 2;
    ctx.fillRect(x, y, Math.max(1, barWidth - 0.5), h || 1);
  }

  // ── Chord segments ──
  for (const seg of result.segments) {
    const x1 = (seg.startTime / result.duration) * w;
    const x2 = (seg.endTime / result.duration) * w;
    const segW = x2 - x1;

    if (seg.chord === '?') {
      ctx.fillStyle = 'rgba(50, 48, 58, 0.5)';
    } else {
      ctx.fillStyle = chordColor(seg.root, 0.35);
    }

    // Rounded rect
    const r = 3;
    ctx.beginPath();
    ctx.moveTo(x1 + r, chordY);
    ctx.lineTo(x1 + segW - r, chordY);
    ctx.quadraticCurveTo(x1 + segW, chordY, x1 + segW, chordY + r);
    ctx.lineTo(x1 + segW, chordY + chordH - r);
    ctx.quadraticCurveTo(x1 + segW, chordY + chordH, x1 + segW - r, chordY + chordH);
    ctx.lineTo(x1 + r, chordY + chordH);
    ctx.quadraticCurveTo(x1, chordY + chordH, x1, chordY + chordH - r);
    ctx.lineTo(x1, chordY + r);
    ctx.quadraticCurveTo(x1, chordY, x1 + r, chordY);
    ctx.fill();

    // Chord label (only if segment is wide enough)
    if (segW > 30 && seg.chord !== '?') {
      ctx.fillStyle = '#edeae6';
      ctx.font = `600 ${segW > 60 ? 13 : 10}px "IBM Plex Mono", monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(seg.chord, x1 + segW / 2, chordY + chordH / 2);
    }
  }
}

function buildChordList() {
  if (!result) return;
  chordListEl.innerHTML = '';

  for (const seg of result.segments) {
    const chip = document.createElement('button');
    chip.className = `chord-chip${seg.chord === '?' ? ' unknown' : ''}`;

    const nameSpan = document.createElement('span');
    nameSpan.textContent = seg.chord === '?' ? '...' : seg.chord;

    const timeSpan = document.createElement('span');
    timeSpan.className = 'chip-time';
    timeSpan.textContent = formatTime(seg.startTime);

    chip.appendChild(nameSpan);
    chip.appendChild(timeSpan);

    chip.addEventListener('click', () => {
      if (audioElement) {
        audioElement.currentTime = seg.startTime;
        updateCurrentChord(seg.startTime);
        updateSeek();
      }
    });

    chordListEl.appendChild(chip);
  }
}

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
    tickPlayback();
  }
});

function tickPlayback() {
  if (!isPlaying || !audioElement || !result) return;

  const t = audioElement.currentTime;
  updateSeek();
  updateCurrentChord(t);
  drawPlayhead(t);

  animFrame = requestAnimationFrame(tickPlayback);
}

function updateSeek() {
  if (!audioElement || !result) return;
  const pct = (audioElement.currentTime / result.duration) * 100;
  seekFill.style.width = `${pct}%`;
  timeCurrent.textContent = formatTime(audioElement.currentTime);
}

// Seek on click
seekTrack.addEventListener('click', (e) => {
  if (!audioElement || !result) return;
  const rect = seekTrack.getBoundingClientRect();
  const pct = (e.clientX - rect.left) / rect.width;
  audioElement.currentTime = pct * result.duration;
  updateSeek();
  updateCurrentChord(audioElement.currentTime);
});

// Seek on canvas click
canvas.addEventListener('click', (e) => {
  if (!audioElement || !result) return;
  const rect = canvas.getBoundingClientRect();
  const pct = (e.clientX - rect.left) / rect.width;
  audioElement.currentTime = pct * result.duration;
  updateSeek();
  updateCurrentChord(audioElement.currentTime);
  drawPlayhead(audioElement.currentTime);
});

function updateCurrentChord(time: number) {
  if (!result) return;

  const seg = result.segments.find(s => time >= s.startTime && time < s.endTime);

  // Update chord bar
  if (seg && seg.chord !== '?') {
    currentChordName.textContent = seg.chord;
    currentChordName.classList.add('active');
    currentChordNotes.textContent = seg.notes.join(' · ');
    currentChordConf.textContent = `${Math.round(seg.confidence * 100)}%`;
  } else {
    currentChordName.textContent = '—';
    currentChordName.classList.remove('active');
    currentChordNotes.textContent = '';
    currentChordConf.textContent = '';
  }

  // Highlight active chip
  const chips = chordListEl.querySelectorAll('.chord-chip');
  chips.forEach((chip, i) => {
    chip.classList.toggle('active', result!.segments[i] === seg);
  });
}

let lastPlayheadDraw = 0;

function drawPlayhead(time: number) {
  if (!result) return;

  // Throttle redraws to ~30fps
  const now = performance.now();
  if (now - lastPlayheadDraw < 33) return;
  lastPlayheadDraw = now;

  // Redraw full timeline then overlay playhead
  drawTimeline();

  const dpr = window.devicePixelRatio || 1;
  const ctx = canvas.getContext('2d')!;
  const w = canvas.width / dpr;
  const h = canvas.height / dpr;

  const x = (time / result.duration) * w;

  ctx.save();
  ctx.strokeStyle = 'rgba(237, 234, 230, 0.8)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(x, 0);
  ctx.lineTo(x, h);
  ctx.stroke();

  // Playhead dot
  ctx.fillStyle = '#edeae6';
  ctx.beginPath();
  ctx.arc(x, 4, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// ── Analyze Another ──

btnNew.addEventListener('click', () => {
  // Stop playback
  if (audioElement) {
    audioElement.pause();
    audioElement = null;
  }
  if (audioUrl) {
    URL.revokeObjectURL(audioUrl);
    audioUrl = null;
  }
  isPlaying = false;
  cancelAnimationFrame(animFrame);
  result = null;

  // Reset UI
  resultsEl.classList.add('hidden');
  processingEl.classList.add('hidden');
  uploadArea.classList.remove('hidden');
  fileInput.value = '';

  btnPlay.innerHTML = '&#9654;';
  btnPlay.classList.remove('playing');
});

// ── Resize handling ──

window.addEventListener('resize', () => {
  if (result) drawTimeline();
});

// ── Helpers ──

function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}
