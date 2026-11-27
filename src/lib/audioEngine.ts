import { NOISE_GATE_THRESHOLDS_DB, type NoiseGateLevel } from '../types.ts';

let sharedToneCtx: AudioContext | null = null;

function getToneContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedToneCtx || sharedToneCtx.state === 'closed') {
    sharedToneCtx = new AudioCtx();
  }
  if (sharedToneCtx.state === 'suspended') {
    void sharedToneCtx.resume();
  }
  return sharedToneCtx;
}

export function playEarcon(kind: 'start' | 'delivered' | 'cancel' | 'error'): void {
  const ctx = getToneContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.connect(gain);
  gain.connect(ctx.destination);

  if (kind === 'start') {
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(740, now + 0.065);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.055, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
    osc.start(now);
    osc.stop(now + 0.095);
  } else if (kind === 'delivered') {
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, now);
    osc.frequency.setValueAtTime(880, now + 0.055);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.05, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
    osc.start(now);
    osc.stop(now + 0.145);
  } else if (kind === 'cancel') {
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(360, now);
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.08);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.04, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
    osc.start(now);
    osc.stop(now + 0.095);
  } else {
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(210, now);
    osc.frequency.setValueAtTime(170, now + 0.07);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.04, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.15);
    osc.start(now);
    osc.stop(now + 0.16);
  }
}

export interface AudioFrameMetrics {
  db: number;
  normalizedLevel: number;
  gateOpen: boolean;
  bars: number[];
}

export interface CaptureOptions {
  deviceId: string;
  highPassEnabled: boolean;
  noiseGateLevel: NoiseGateLevel;
  silenceTrimEnabled: boolean;
  onMetrics?: (metrics: AudioFrameMetrics) => void;
}

export interface CaptureResult {
  audioBlob: Blob;
  mimeType: string;
  durationMs: number;
  hadVoiceActivity: boolean;
}

const BAR_COUNT = 11;

function selectCompressedMimeType(): string | null {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return null;
  }
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/ogg;codecs=opus',
    'audio/mp4',
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return null;
}

function encodeWavBlob(samples: Float32Array, sampleRate: number): Blob {
  const numSamples = samples.length;
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(36, 'data');
  view.setUint32(40, numSamples * 2, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    offset += 2;
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

export class AudioCaptureController {
  private stream: MediaStream | null = null;
  private audioCtx: AudioContext | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private highPassNode: BiquadFilterNode | null = null;
  private analyserNode: AnalyserNode | null = null;
  private destNode: MediaStreamAudioDestinationNode | null = null;
  private fallbackProcessor: ScriptProcessorNode | null = null;
  private silentGainNode: GainNode | null = null;

  private mediaRecorder: MediaRecorder | null = null;
  private recordedBlobs: Blob[] = [];
  private fallbackChunks: Float32Array[] = [];
  private activeMimeType = 'audio/webm';

  private isRecording = false;
  private isMonitoring = false;
  private hadVoiceFrames = 0;
  private activeDeviceId = '';
  private rafId: number | null = null;
  private recordStartedAt = 0;
  private currentOptions: CaptureOptions | null = null;

  public async warmUp(deviceId: string, highPassEnabled: boolean): Promise<void> {
    if (
      this.stream &&
      this.activeDeviceId === deviceId &&
      this.audioCtx &&
      this.audioCtx.state !== 'closed'
    ) {
      if (this.highPassNode) {
        this.highPassNode.frequency.value = highPassEnabled ? 85 : 10;
      }
      if (this.audioCtx.state === 'suspended') {
        await this.audioCtx.resume();
      }
      return;
    }

    this.dispose();

    const constraints: MediaStreamConstraints = {
      audio: {
        deviceId: deviceId && deviceId !== 'default' ? { ideal: deviceId } : undefined,
        noiseSuppression: true,
        echoCancellation: true,
        autoGainControl: true,
        channelCount: 1,
      },
    };

    const stream = await navigator.mediaDevices.getUserMedia(constraints);
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) {
      stream.getTracks().forEach((t) => t.stop());
      throw new Error('Web Audio API is unavailable in this browser.');
    }

    const audioCtx = new AudioCtx();
    if (audioCtx.state === 'suspended') {
      await audioCtx.resume();
    }

    const source = audioCtx.createMediaStreamSource(stream);
    const highPass = audioCtx.createBiquadFilter();
    highPass.type = 'highpass';
    highPass.frequency.value = highPassEnabled ? 85 : 10;
    highPass.Q.value = 0.707;

    const analyser = audioCtx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.68;

    const dest = audioCtx.createMediaStreamDestination();

    source.connect(highPass);
    highPass.connect(analyser);
    analyser.connect(dest);

    const compressedMime = selectCompressedMimeType();
    if (!compressedMime) {
      const processor = audioCtx.createScriptProcessor(2048, 1, 1);
      const silentGain = audioCtx.createGain();
      silentGain.gain.value = 0;
      processor.onaudioprocess = (event) => {
        if (!this.isRecording) return;
        this.fallbackChunks.push(new Float32Array(event.inputBuffer.getChannelData(0)));
      };
      analyser.connect(processor);
      processor.connect(silentGain);
      silentGain.connect(audioCtx.destination);
      this.fallbackProcessor = processor;
      this.silentGainNode = silentGain;
    }

    this.stream = stream;
    this.audioCtx = audioCtx;
    this.sourceNode = source;
    this.highPassNode = highPass;
    this.analyserNode = analyser;
    this.destNode = dest;
    this.activeDeviceId = deviceId;
  }

  public async startRecording(options: CaptureOptions): Promise<void> {
    this.currentOptions = options;
    await this.warmUp(options.deviceId, options.highPassEnabled);

    this.recordedBlobs = [];
    this.fallbackChunks = [];
    this.hadVoiceFrames = 0;
    this.isRecording = true;
    this.recordStartedAt = performance.now();

    const compressedMime = selectCompressedMimeType();
    if (compressedMime && this.destNode) {
      this.activeMimeType = compressedMime.split(';')[0] || 'audio/webm';
      const recorder = new MediaRecorder(this.destNode.stream, {
        mimeType: compressedMime,
        audioBitsPerSecond: 24000,
      });
      recorder.ondataavailable = (evt) => {
        if (evt.data && evt.data.size > 0) {
          this.recordedBlobs.push(evt.data);
        }
      };
      // Collect small timeslices so final stop flushes instantaneously
      recorder.start(120);
      this.mediaRecorder = recorder;
    } else {
      this.activeMimeType = 'audio/wav';
      this.mediaRecorder = null;
    }

    this.startMeterLoop();
  }

  public async startMonitoring(options: CaptureOptions): Promise<void> {
    this.currentOptions = options;
    await this.warmUp(options.deviceId, options.highPassEnabled);
    this.isMonitoring = true;
    this.startMeterLoop();
  }

  public stopMonitoring(): void {
    this.isMonitoring = false;
    if (!this.isRecording) {
      this.stopMeterLoop();
    }
  }

  public updateOptions(options: Partial<CaptureOptions>): void {
    if (!this.currentOptions) return;
    this.currentOptions = { ...this.currentOptions, ...options };
    if (typeof options.highPassEnabled === 'boolean' && this.highPassNode) {
      this.highPassNode.frequency.value = options.highPassEnabled ? 85 : 10;
    }
  }

  public cancelRecording(): void {
    this.isRecording = false;
    if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
      try {
        this.mediaRecorder.ondataavailable = null;
        this.mediaRecorder.stop();
      } catch {
        // Ignore stop errors
      }
    }
    this.mediaRecorder = null;
    this.recordedBlobs = [];
    this.fallbackChunks = [];
    if (!this.isMonitoring) {
      this.stopMeterLoop();
    }
  }

  public async stopRecording(): Promise<CaptureResult | null> {
    if (!this.isRecording || !this.audioCtx || !this.currentOptions) {
      this.isRecording = false;
      return null;
    }

    this.isRecording = false;
    const durationMs = Math.max(0, Math.round(performance.now() - this.recordStartedAt));
    const hadVoiceActivity = this.hadVoiceFrames >= 2;

    if (!this.isMonitoring) {
      this.stopMeterLoop();
    }

    const recorder = this.mediaRecorder;
    this.mediaRecorder = null;

    if (recorder && recorder.state !== 'inactive') {
      const audioBlob = await new Promise<Blob>((resolve) => {
        recorder.onstop = () => {
          resolve(new Blob(this.recordedBlobs, { type: this.activeMimeType }));
        };
        try {
          recorder.stop();
        } catch {
          resolve(new Blob(this.recordedBlobs, { type: this.activeMimeType }));
        }
      });
      this.recordedBlobs = [];
      if (audioBlob.size === 0) return null;
      return {
        audioBlob,
        mimeType: this.activeMimeType,
        durationMs,
        hadVoiceActivity,
      };
    }

    // Uncompressed WAV fallback for browsers without MediaRecorder Opus
    const totalLength = this.fallbackChunks.reduce((acc, c) => acc + c.length, 0);
    if (totalLength === 0) return null;
    const merged = new Float32Array(totalLength);
    let offset = 0;
    for (const chunk of this.fallbackChunks) {
      merged.set(chunk, offset);
      offset += chunk.length;
    }
    this.fallbackChunks = [];
    const wavBlob = encodeWavBlob(merged, this.audioCtx.sampleRate);
    return {
      audioBlob: wavBlob,
      mimeType: 'audio/wav',
      durationMs,
      hadVoiceActivity,
    };
  }

  public dispose(): void {
    this.isRecording = false;
    this.isMonitoring = false;
    this.stopMeterLoop();
    if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
      try {
        this.mediaRecorder.stop();
      } catch {
        // Ignore
      }
    }
    this.mediaRecorder = null;
    this.recordedBlobs = [];
    this.fallbackChunks = [];

    try {
      this.fallbackProcessor?.disconnect();
      this.analyserNode?.disconnect();
      this.highPassNode?.disconnect();
      this.sourceNode?.disconnect();
      this.silentGainNode?.disconnect();
    } catch {
      // Ignore disconnect errors on teardown
    }

    this.stream?.getTracks().forEach((track) => track.stop());
    if (this.audioCtx && this.audioCtx.state !== 'closed') {
      void this.audioCtx.close();
    }

    this.stream = null;
    this.audioCtx = null;
    this.sourceNode = null;
    this.highPassNode = null;
    this.analyserNode = null;
    this.destNode = null;
    this.fallbackProcessor = null;
    this.silentGainNode = null;
    this.activeDeviceId = '';
  }

  private startMeterLoop(): void {
    if (this.rafId !== null) return;

    const timeData = new Float32Array(256);
    const freqData = new Uint8Array(128);

    const tick = () => {
      if (!this.isRecording && !this.isMonitoring) {
        this.rafId = null;
        return;
      }

      if (this.analyserNode && this.currentOptions) {
        this.analyserNode.getFloatTimeDomainData(timeData);
        this.analyserNode.getByteFrequencyData(freqData);

        let sumSq = 0;
        for (let i = 0; i < timeData.length; i++) {
          sumSq += timeData[i] * timeData[i];
        }
        const rms = Math.sqrt(sumSq / timeData.length);
        const db = rms > 0.00001 ? Math.max(-72, 20 * Math.log10(rms)) : -72;
        const thresholdDb = NOISE_GATE_THRESHOLDS_DB[this.currentOptions.noiseGateLevel];
        const gateOpen = db >= thresholdDb;

        // Track voice activity with a 4dB grace margin so quiet consonants always count
        if (this.isRecording && db >= thresholdDb - 4) {
          this.hadVoiceFrames++;
        }

        const normalizedLevel = Math.max(0, Math.min(1, (db + 64) / 56));

        const bars: number[] = [];
        const half = Math.floor(BAR_COUNT / 2);
        const speechBins = [2, 4, 7, 11, 16, 22];
        for (let i = 0; i < BAR_COUNT; i++) {
          const distFromCenter = Math.abs(i - half);
          const binIndex = speechBins[Math.min(speechBins.length - 1, distFromCenter)];
          const rawBin = (freqData[binIndex] ?? 0) / 255;
          const centerWeight = 1 - distFromCenter * 0.11;
          const shaped = gateOpen
            ? Math.min(1, Math.max(0.18, (rawBin * 0.72 + normalizedLevel * 0.52) * centerWeight))
            : Math.min(0.24, Math.max(0.12, rawBin * 0.25 * centerWeight));
          bars.push(shaped);
        }

        this.currentOptions.onMetrics?.({
          db: Math.round(db),
          normalizedLevel,
          gateOpen,
          bars,
        });
      }

      this.rafId = requestAnimationFrame(tick);
    };

    this.rafId = requestAnimationFrame(tick);
  }

  private stopMeterLoop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }
}
