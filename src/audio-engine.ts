/**
 * Shared audio pipeline. Owns the microphone, AudioContext, and AnalyserNode.
 * Feeds raw buffers to any registered consumers each frame.
 */

export interface AudioFrame {
  timeDomain: Float32Array<ArrayBuffer>;
  frequencyData: Float32Array<ArrayBuffer>;
  rms: number;
  sampleRate: number;
}

export type FrameCallback = (frame: AudioFrame) => void;

export interface AudioEngineOptions {
  sampleRate?: number;
  fftSize?: number;
}

export class AudioEngine {
  private audioContext: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private mediaStream: MediaStream | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private timeDomainBuf: Float32Array<ArrayBuffer>;
  private frequencyBuf: Float32Array<ArrayBuffer>;
  private running = false;
  private animationFrame = 0;
  private sampleRate: number;
  private fftSize: number;

  public onFrame: FrameCallback | null = null;

  constructor(opts: AudioEngineOptions = {}) {
    this.sampleRate = opts.sampleRate ?? 44100;
    this.fftSize = opts.fftSize ?? 8192;
    this.timeDomainBuf = new Float32Array(this.fftSize);
    this.frequencyBuf = new Float32Array(this.fftSize / 2);
  }

  async start(): Promise<void> {
    if (this.running) return;

    this.mediaStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    });

    this.audioContext = new AudioContext({ sampleRate: this.sampleRate });
    this.analyser = this.audioContext.createAnalyser();
    this.analyser.fftSize = this.fftSize;
    this.analyser.smoothingTimeConstant = 0.2;

    this.source = this.audioContext.createMediaStreamSource(this.mediaStream);
    this.source.connect(this.analyser);

    this.running = true;
    this.loop();
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.animationFrame);

    this.source?.disconnect();
    this.mediaStream?.getTracks().forEach(t => t.stop());
    this.audioContext?.close();

    this.audioContext = null;
    this.analyser = null;
    this.mediaStream = null;
    this.source = null;
  }

  get isRunning(): boolean {
    return this.running;
  }

  private loop = (): void => {
    if (!this.running || !this.analyser) return;

    this.analyser.getFloatTimeDomainData(this.timeDomainBuf);
    this.analyser.getFloatFrequencyData(this.frequencyBuf);

    let sum = 0;
    for (let i = 0; i < this.timeDomainBuf.length; i++) {
      sum += this.timeDomainBuf[i] * this.timeDomainBuf[i];
    }
    const rms = Math.sqrt(sum / this.timeDomainBuf.length);

    this.onFrame?.({
      timeDomain: this.timeDomainBuf,
      frequencyData: this.frequencyBuf,
      rms,
      sampleRate: this.sampleRate,
    });

    this.animationFrame = requestAnimationFrame(this.loop);
  };
}
