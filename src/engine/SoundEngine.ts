import { AUDIO_VOLUME_MAX } from '../types/simulation';

const LASER_AUDIO_URL = `${import.meta.env.BASE_URL}assets/audio/Spaceship_laser_cann__3-1795449680461_a36c0711.mp3`;
const ATMOSPHERE_ENTRY_AUDIO_URL = `${import.meta.env.BASE_URL}assets/audio/Spaceship_entering_p__3-1795449171341_080b202b.mp3`;

// Propulsores da nave e jetpack (valores agrupados para ajuste fino)
const THRUSTER_NOISE_SCALE = 1.33;          // antes: 0.95 (original: 1.9)
const THRUSTER_SUB_SHIP = 0.32;             // antes: 0.22 (original: 0.42)
const THRUSTER_SUB_JETPACK = 0.10;          // mais suave (antes: 0.16)
const THRUSTER_SHIP_BASE_GAIN = 0.0225;     // antes: 0.015 (original: 0.03)
const THRUSTER_SHIP_THRUST_GAIN = 0.0825;   // antes: 0.055 (original: 0.11)
const THRUSTER_SHIP_BOOST_GAIN = 0.045;     // antes: 0.03 (original: 0.06)
const THRUSTER_SHIP_MAX_GAIN = 0.15;        // antes: 0.10 (original: 0.20)
const THRUSTER_JETPACK_BASE_GAIN = 0.011;   // mais suave (antes: 0.018)
const THRUSTER_JETPACK_THRUST_GAIN = 0.038; // mais suave (antes: 0.064)
const THRUSTER_JETPACK_MAX_GAIN = 0.052;    // mais suave (antes: 0.085)
const THRUSTER_Q_SHIP = 1.4;                // antes: 1.0 (original: 1.8)
const THRUSTER_Q_JETPACK = 0.7;             // sem pico ressonante (antes: 1.6)

// Camada de médios: alto-falantes de celular reproduzem mal graves (<150 Hz),
// então o "jato" audível vem desta faixa. Ganho relativo ao ganho principal.
const THRUSTER_MID_CENTER_SHIP = 700;       // Hz (sobe um pouco com a potência)
const THRUSTER_MID_CENTER_JETPACK = 680;    // Hz (mais grave e suave; antes: 1100)
const THRUSTER_MID_SPAN = 500;              // Hz somados em potência máxima (nave)
const THRUSTER_MID_SPAN_JETPACK = 260;      // Hz somados em potência máxima (jetpack)
const THRUSTER_MID_Q_SHIP = 0.8;
const THRUSTER_MID_Q_JETPACK = 0.65;
const THRUSTER_MID_GAIN_SHIP = 1.0;
const THRUSTER_MID_GAIN_JETPACK = 0.45;     // menos chiado (antes: 1.1)

// Barramento próprio dos propulsores (fora do compressor geral) com limitador leve.
const THRUSTER_BUS_LIMITER_THRESHOLD = -10; // dB
const THRUSTER_BUS_LIMITER_RATIO = 3;

// O antigo 300% agora é o novo 100% (ganho base aplicado DEPOIS do limitador,
// preservando exatamente a dinâmica anterior do compressor dos propulsores).
const THRUSTER_OUTPUT_BASE = 3.0;
const THRUSTER_VOLUME_MAX = AUDIO_VOLUME_MAX; // 150%

// Teste sonoro (botões "Testar" nos ajustes)
const THRUSTER_TEST_POWER = 0.8;
const THRUSTER_TEST_DURATION_SEC = 3;

/**
 * Low-latency Web Audio engine for Starfighter laser cannon bursts
 * and continuous planetary atmosphere re-entry soundscapes.
 */
export type FootstepSurface = 'grass' | 'sand' | 'snow' | 'stone' | 'metal' | 'dirt';

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private safetyLimiter: DynamicsCompressorNode | null = null;

  private laserBuffer: AudioBuffer | null = null;
  private reentryBuffer: AudioBuffer | null = null;
  private rawLaser: Promise<ArrayBuffer | null>;
  private rawReentry: Promise<ArrayBuffer | null>;
  private loadStarted = false;

  private reentrySource: AudioBufferSourceNode | null = null;
  private reentryGain: GainNode | null = null;
  private thrusterNoiseSrc: AudioBufferSourceNode | null = null;
  private thrusterFilter: BiquadFilterNode | null = null;
  private thrusterOsc: OscillatorNode | null = null;
  private thrusterSubGain: GainNode | null = null;
  private thrusterGain: GainNode | null = null;
  private thrusterMidFilter: BiquadFilterNode | null = null;
  private thrusterMidGain: GainNode | null = null;
  private thrusterBus: GainNode | null = null;
  private thrusterLimiter: DynamicsCompressorNode | null = null;
  private thrusterPostGain: GainNode | null = null;
  /** Abaixa os demais sons enquanto a reentrada toca (ela tem prioridade). */
  private duckGain: GainNode | null = null;
  private uiHolds = 0;
  private sfxNoiseBuffer: AudioBuffer | null = null;
  private footstepSide = 1;
  private lastFootstepAt = 0;
  private stationHumOscs: OscillatorNode[] = [];
  private stationHumGain: GainNode | null = null;
  private ambienceStation = 0;
  private reentryBus: GainNode | null = null;
  private activeTestKind: 'ship' | 'jetpack' | null = null;
  private activeTestStop: (() => void) | null = null;
  private thrusterNoiseBuffer: AudioBuffer | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private lastLaserTime = 0;
  private thrusterVolume = 1.0;
  private jetpackVolume = 1.0;
  private lastThrustPower = 0;
  private lastIsBoosting = false;
  private lastIsJetpack = false;
  private thrusterStopping = false;
  private thrusterStopAt = 0;
  private muted = false;
  private paused = false;
  private disposed = false;

  constructor() {
    const fetchRaw = (url: string) =>
      fetch(url)
        .then((r) => (r.ok ? r.arrayBuffer() : null))
        .catch(() => null);
    this.rawLaser = fetchRaw(LASER_AUDIO_URL);
    this.rawReentry = fetchRaw(ATMOSPHERE_ENTRY_AUDIO_URL);
  }

  public unlock(): void {
    if (this.disposed) return;

    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return;

      this.ctx = new AudioCtx();
      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -14;
      this.compressor.knee.value = 18;
      this.compressor.ratio.value = 6;
      this.compressor.attack.value = 0.004;
      this.compressor.release.value = 0.18;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.9;

      // Limitador final de segurança: impede clipping digital ("papoco") quando
      // thrusterPostGain (3x–4.5x) soma com passos, impactos ou reentrada.
      this.safetyLimiter = this.ctx.createDynamicsCompressor();
      this.safetyLimiter.threshold.value = -2;
      this.safetyLimiter.knee.value = 6;
      this.safetyLimiter.ratio.value = 12;
      this.safetyLimiter.attack.value = 0.002;
      this.safetyLimiter.release.value = 0.12;

      this.duckGain = this.ctx.createGain();
      this.duckGain.gain.value = 1;
      this.compressor.connect(this.duckGain);
      this.duckGain.connect(this.masterGain);
      this.masterGain.connect(this.safetyLimiter);
      this.safetyLimiter.connect(this.ctx.destination);

      // Reentrada: barramento próprio, fora do compressor geral, para não ser comprimida.
      this.reentryBus = this.ctx.createGain();
      this.reentryBus.gain.value = 1;
      this.reentryBus.connect(this.masterGain);

      // Propulsores: barramento próprio, fora do compressor geral.
      this.thrusterLimiter = this.ctx.createDynamicsCompressor();
      this.thrusterLimiter.threshold.value = THRUSTER_BUS_LIMITER_THRESHOLD;
      this.thrusterLimiter.knee.value = 12;
      this.thrusterLimiter.ratio.value = THRUSTER_BUS_LIMITER_RATIO;
      this.thrusterLimiter.attack.value = 0.01;
      this.thrusterLimiter.release.value = 0.2;
      this.thrusterBus = this.ctx.createGain();
      this.thrusterBus.gain.value = 1;
      this.thrusterPostGain = this.ctx.createGain();
      this.thrusterPostGain.gain.value =
        (this.lastIsJetpack ? this.jetpackVolume : this.thrusterVolume) *
        THRUSTER_OUTPUT_BASE;
      this.thrusterBus.connect(this.thrusterLimiter);
      this.thrusterLimiter.connect(this.thrusterPostGain);
      this.thrusterPostGain.connect(this.duckGain);
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }

    if (!this.loadStarted) {
      this.loadStarted = true;
      void this.loadBuffers();
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(
        muted ? 0 : 0.9,
        this.ctx.currentTime,
        0.04,
      );
    }
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    if (!this.ctx || this.disposed) return;
    if (paused) {
      void this.ctx.suspend();
    } else if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  private applyThrusterPostGain(isJetpack: boolean): void {
    if (!this.ctx || !this.thrusterPostGain) return;
    const now = this.ctx.currentTime;
    const volScale = isJetpack ? this.jetpackVolume : this.thrusterVolume;
    const param = this.thrusterPostGain.gain;
    param.cancelScheduledValues(now);
    param.setTargetAtTime(
      Math.max(0, volScale * THRUSTER_OUTPUT_BASE),
      now,
      0.035,
    );
  }

  public setThrusterVolume(value: number): void {
    const clamped = Number.isFinite(value) ? Math.max(0, Math.min(THRUSTER_VOLUME_MAX, value)) : 1.0;
    this.thrusterVolume = clamped;
    if (!this.ctx) return;
    if (this.activeTestKind === 'ship') {
      this.applyThrusterPostGain(false);
    } else if (this.activeTestKind === null && !this.lastIsJetpack) {
      this.applyThrusterPostGain(false);
      if (this.thrusterGain) {
        const targetVol = this.computeThrusterTargetGain(
          this.lastThrustPower,
          this.lastIsBoosting,
          false,
        );
        this.thrusterGain.gain.setTargetAtTime(targetVol, this.ctx.currentTime, 0.04);
      }
    }
  }

  public setJetpackVolume(value: number): void {
    const clamped = Number.isFinite(value) ? Math.max(0, Math.min(THRUSTER_VOLUME_MAX, value)) : 1.0;
    this.jetpackVolume = clamped;
    if (!this.ctx) return;
    if (this.activeTestKind === 'jetpack') {
      this.applyThrusterPostGain(true);
    } else if (this.activeTestKind === null && this.lastIsJetpack) {
      this.applyThrusterPostGain(true);
      if (this.thrusterGain) {
        const targetVol = this.computeThrusterTargetGain(
          this.lastThrustPower,
          false,
          true,
        );
        this.thrusterGain.gain.setTargetAtTime(targetVol, this.ctx.currentTime, 0.04);
      }
    }
  }

  private computeThrusterTargetGain(
    thrustPower: number,
    isBoosting: boolean,
    isJetpack: boolean,
  ): number {
    const p = Math.max(0, Math.min(1, thrustPower));
    const volScale = isJetpack ? this.jetpackVolume : this.thrusterVolume;
    if (this.muted || this.paused || p <= 0.02 || volScale <= 0) {
      return 0;
    }
    // Ganho bruto antes do limitador; o slider (0–300%) é aplicado em thrusterPostGain.
    return this.computeThrusterRawGain(p, isBoosting, isJetpack);
  }

  private computeThrusterRawGain(
    p: number,
    isBoosting: boolean,
    isJetpack: boolean,
  ): number {
    return isJetpack
      ? Math.min(
          THRUSTER_JETPACK_MAX_GAIN,
          THRUSTER_JETPACK_BASE_GAIN + p * THRUSTER_JETPACK_THRUST_GAIN,
        )
      : Math.min(
          THRUSTER_SHIP_MAX_GAIN,
          THRUSTER_SHIP_BASE_GAIN +
            p * THRUSTER_SHIP_THRUST_GAIN +
            (isBoosting ? THRUSTER_SHIP_BOOST_GAIN : 0),
        );
  }

  /**
   * Toca o som do propulsor por ~3 s para ajustar o volume nos ajustes. Funciona
   * mesmo com o jogo pausado (o contexto de áudio é retomado só durante o teste)
   * e responde ao vivo se o slider for arrastado durante a prévia.
   */
  public playThrusterTest(isJetpack: boolean): void {
    if (this.disposed || this.muted) return;
    this.unlock();
    const ctx = this.ctx;
    const bus = this.thrusterBus;
    const postGain = this.thrusterPostGain;
    if (!ctx || !bus || !postGain) return;

    // Reinicia qualquer prévia anterior para que o slider controle sempre o teste ativo.
    if (this.activeTestStop) {
      this.activeTestStop();
    }

    this.activeTestKind = isJetpack ? 'jetpack' : 'ship';
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }

    const now = ctx.currentTime;
    const p = THRUSTER_TEST_POWER;
    const rawLevel = this.computeThrusterRawGain(p, false, isJetpack);
    const volScale = isJetpack ? this.jetpackVolume : this.thrusterVolume;
    postGain.gain.cancelScheduledValues(now);
    postGain.gain.setValueAtTime(Math.max(0, volScale * THRUSTER_OUTPUT_BASE), now);
    const end = now + THRUSTER_TEST_DURATION_SEC;

    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = this.getThrusterNoiseBuffer(ctx);
    noiseSrc.loop = true;

    const lowpass = ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.value = isJetpack ? 340 + p * 420 : 260 + p * 540;
    lowpass.Q.value = isJetpack ? THRUSTER_Q_JETPACK : THRUSTER_Q_SHIP;

    const midFilter = ctx.createBiquadFilter();
    midFilter.type = 'bandpass';
    midFilter.frequency.value =
      (isJetpack ? THRUSTER_MID_CENTER_JETPACK : THRUSTER_MID_CENTER_SHIP) +
      p * (isJetpack ? THRUSTER_MID_SPAN_JETPACK : THRUSTER_MID_SPAN);
    midFilter.Q.value = isJetpack ? THRUSTER_MID_Q_JETPACK : THRUSTER_MID_Q_SHIP;
    const midGain = ctx.createGain();
    midGain.gain.value = isJetpack ? THRUSTER_MID_GAIN_JETPACK : THRUSTER_MID_GAIN_SHIP;

    const osc = ctx.createOscillator();
    osc.type = isJetpack ? 'sine' : 'triangle';
    osc.frequency.value = isJetpack ? 82 + p * 44 : 50 + p * 46;
    const subGain = ctx.createGain();
    subGain.gain.value = isJetpack ? THRUSTER_SUB_JETPACK : THRUSTER_SUB_SHIP;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(Math.max(0.0001, rawLevel), now + 0.35);
    env.gain.setValueAtTime(Math.max(0.0001, rawLevel), end - 0.45);
    env.gain.linearRampToValueAtTime(0.0001, end);

    noiseSrc.connect(lowpass);
    lowpass.connect(env);
    noiseSrc.connect(midFilter);
    midFilter.connect(midGain);
    midGain.connect(env);
    osc.connect(subGain);
    subGain.connect(env);
    env.connect(bus);

    noiseSrc.start(now);
    osc.start(now);
    noiseSrc.stop(end + 0.05);
    osc.stop(end + 0.05);

    let finished = false;
    const finish = (suspendIfPaused: boolean): void => {
      if (finished) return;
      finished = true;
      noiseSrc.onended = null;
      try {
        noiseSrc.stop();
      } catch {
        // Ignore if already stopped
      }
      try {
        osc.stop();
      } catch {
        // Ignore if already stopped
      }
      noiseSrc.disconnect();
      lowpass.disconnect();
      midFilter.disconnect();
      midGain.disconnect();
      osc.disconnect();
      subGain.disconnect();
      env.disconnect();
      if (this.activeTestStop === stopSelf) {
        this.activeTestStop = null;
        this.activeTestKind = null;
        if (!this.disposed && this.thrusterPostGain) {
          this.applyThrusterPostGain(this.lastIsJetpack);
        }
        if (suspendIfPaused && this.paused && this.ctx && !this.disposed) {
          void this.ctx.suspend();
        }
      }
    };
    const stopSelf = (): void => finish(false);
    this.activeTestStop = stopSelf;
    noiseSrc.onended = () => finish(true);
  }

  private async loadBuffers(): Promise<void> {
    if (!this.ctx || this.disposed) return;

    const decodeRaw = async (
      rawPromise: Promise<ArrayBuffer | null>,
    ): Promise<AudioBuffer | null> => {
      try {
        const arr = await rawPromise;
        if (!arr || !this.ctx || this.disposed) return null;
        return await this.ctx.decodeAudioData(arr);
      } catch {
        return null;
      }
    };

    const [laser, reentry] = await Promise.all([
      decodeRaw(this.rawLaser),
      decodeRaw(this.rawReentry),
    ]);

    if (this.disposed) return;
    this.laserBuffer = laser;
    this.reentryBuffer = reentry;
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer) return this.noiseBuffer;
    const length = Math.max(1, Math.floor(ctx.sampleRate * 0.16));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  private getThrusterNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.thrusterNoiseBuffer) return this.thrusterNoiseBuffer;
    const length = Math.max(1, Math.floor(ctx.sampleRate * 4.0));
    const fadeLen = Math.min(Math.floor(length * 0.15), Math.floor(ctx.sampleRate * 0.4));
    const warmup = 2048;
    const rawLen = length + fadeLen;
    const raw = new Float32Array(rawLen);
    // Warm pink-ish filtered noise with DC blocker and warmup so energy is completely uniform
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let prevPink = 0;
    let dcOut = 0;
    for (let i = -warmup; i < rawLen; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.950 * b2 + white * 0.048;
      const pink = b0 + b1 + b2 + white * 0.08;
      dcOut = pink - prevPink + 0.997 * dcOut;
      prevPink = pink;
      if (i >= 0) {
        raw[i] = Math.max(-1, Math.min(1, dcOut * THRUSTER_NOISE_SCALE));
      }
    }

    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    // Equal-power cosine crossfade from tail back into head with NO edge zeroing:
    // data[length - 1] = raw[length - 1] wraps directly into data[0] = raw[length] (zero dip/click)
    for (let i = 0; i < fadeLen; i++) {
      const t = i / fadeLen;
      const wIn = Math.sin(t * Math.PI * 0.5);
      const wOut = Math.cos(t * Math.PI * 0.5);
      data[i] = Math.max(-1, Math.min(1, raw[i] * wIn + raw[length + i] * wOut));
    }
    for (let i = fadeLen; i < length; i++) {
      data[i] = raw[i];
    }

    this.thrusterNoiseBuffer = buffer;
    return buffer;
  }

  public playLaser(): void {
    this.unlock();
    if (
      this.disposed ||
      this.muted ||
      this.paused ||
      !this.ctx ||
      !this.compressor ||
      !this.laserBuffer
    ) {
      return;
    }

    const now = this.ctx.currentTime;
    if (now - this.lastLaserTime < 0.08) return;
    this.lastLaserTime = now;

    const source = this.ctx.createBufferSource();
    source.buffer = this.laserBuffer;
    // Slight pitch variation makes rapid-fire twin wing cannons sound natural
    source.playbackRate.value = 0.96 + Math.random() * 0.09;

    const shotGain = this.ctx.createGain();
    shotGain.gain.setValueAtTime(0.14, now);
    shotGain.gain.exponentialRampToValueAtTime(0.006, now + Math.min(this.laserBuffer.duration, 1.1));

    source.connect(shotGain);
    shotGain.connect(this.compressor);

    source.onended = () => {
      source.disconnect();
      shotGain.disconnect();
    };
    source.start(now, 0, Math.min(this.laserBuffer.duration, 1.4));
  }

  public playGear(extending: boolean): void {
    if (
      this.disposed ||
      this.muted ||
      this.paused ||
      !this.ctx ||
      !this.compressor ||
      this.ctx.state !== 'running'
    ) {
      return;
    }

    const now = this.ctx.currentTime;
    const dur = 0.6;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(extending ? 180 : 260, now);
    osc.frequency.linearRampToValueAtTime(extending ? 260 : 180, now + dur);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(extending ? 420 : 520, now);
    filter.frequency.linearRampToValueAtTime(extending ? 580 : 380, now + dur);
    filter.Q.value = 3.0;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.05, now + 0.04);
    gain.gain.setValueAtTime(0.05, now + dur - 0.08);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.compressor);

    osc.onended = () => {
      osc.disconnect();
      filter.disconnect();
      gain.disconnect();
    };
    osc.start(now);
    osc.stop(now + dur + 0.01);
  }

  public playTouchdown(): void {
    if (
      this.disposed ||
      this.muted ||
      this.paused ||
      !this.ctx ||
      !this.compressor ||
      this.ctx.state !== 'running'
    ) {
      return;
    }

    const now = this.ctx.currentTime;
    const thumpDur = 0.25;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(90, now);
    osc.frequency.exponentialRampToValueAtTime(40, now + thumpDur);

    const thumpGain = this.ctx.createGain();
    thumpGain.gain.setValueAtTime(0.2, now);
    thumpGain.gain.exponentialRampToValueAtTime(0.0001, now + thumpDur);

    osc.connect(thumpGain);
    thumpGain.connect(this.compressor);

    osc.onended = () => {
      osc.disconnect();
      thumpGain.disconnect();
    };
    osc.start(now);
    osc.stop(now + thumpDur + 0.01);

    const noiseDur = 0.14;
    const noiseSrc = this.ctx.createBufferSource();
    noiseSrc.buffer = this.getNoiseBuffer(this.ctx);

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(400, now);

    const noiseGain = this.ctx.createGain();
    noiseGain.gain.setValueAtTime(0.2, now);
    noiseGain.gain.exponentialRampToValueAtTime(0.0001, now + noiseDur);

    noiseSrc.connect(lp);
    lp.connect(noiseGain);
    noiseGain.connect(this.compressor);

    noiseSrc.onended = () => {
      noiseSrc.disconnect();
      lp.disconnect();
      noiseGain.disconnect();
    };
    noiseSrc.start(now, 0, noiseDur);
  }

  public playCollect(kind: 'crystal' | 'wreck' | 'ruin' | 'flora'): void {
    this.unlock();
    if (
      this.disposed ||
      this.muted ||
      this.paused ||
      !this.ctx ||
      !this.compressor ||
      this.ctx.state !== 'running'
    ) {
      return;
    }

    const now = this.ctx.currentTime;
    const baseFreq =
      kind === 'crystal'
        ? 660
        : kind === 'ruin'
          ? 520
          : kind === 'wreck'
            ? 440
            : 587.33;
    const notes = kind === 'ruin' ? [1, 1.25, 1.5, 2] : [1, 1.25, 1.5];

    for (let i = 0; i < notes.length; i++) {
      const t0 = now + i * 0.055;
      const dur = 0.16;
      const osc = this.ctx.createOscillator();
      osc.type = kind === 'wreck' ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(baseFreq * notes[i], t0);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(0.11, t0 + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

      osc.connect(gain);
      gain.connect(this.compressor);
      osc.onended = () => {
        osc.disconnect();
        gain.disconnect();
      };
      osc.start(t0);
      osc.stop(t0 + dur + 0.01);
    }
  }

  public playTradeSell(): void {
    if (!this.beginUiSound(1.0)) return;
    if (!this.ctx || !this.compressor) return;

    const now = this.ctx.currentTime;
    const freqs = [587.33, 880, 1174.66];
    for (let i = 0; i < freqs.length; i++) {
      const t0 = now + i * 0.045;
      const dur = 0.14;
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freqs[i], t0);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(0.09, t0 + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

      osc.connect(gain);
      gain.connect(this.compressor);
      osc.onended = () => {
        osc.disconnect();
        gain.disconnect();
      };
      osc.start(t0);
      osc.stop(t0 + dur + 0.01);
    }
  }

  public playTradeBuy(): void {
    if (!this.beginUiSound(1.0)) return;
    if (!this.ctx || !this.compressor) return;

    const now = this.ctx.currentTime;
    const freqs = [440, 659.25];
    for (let i = 0; i < freqs.length; i++) {
      const t0 = now + i * 0.06;
      const dur = 0.16;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freqs[i], t0);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(0.11, t0 + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

      osc.connect(gain);
      gain.connect(this.compressor);
      osc.onended = () => {
        osc.disconnect();
        gain.disconnect();
      };
      osc.start(t0);
      osc.stop(t0 + dur + 0.01);
    }
  }

  /** Escotilha da nave: sai (entering=false) ou entra (entering=true) o personagem. */
  public playShipHatch(entering: boolean): void {
    if (
      this.disposed ||
      this.muted ||
      this.paused ||
      !this.ctx ||
      !this.compressor ||
      this.ctx.state !== 'running'
    ) {
      return;
    }
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const out = this.compressor;
    const tone = (
      type: OscillatorType,
      f0: number,
      f1: number,
      start: number,
      dur: number,
      peak: number,
      lp: number,
    ): void => {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.setValueAtTime(f0, start);
      osc.frequency.exponentialRampToValueAtTime(f1, start + dur);
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = lp;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(peak, start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(out);
      osc.onended = () => {
        osc.disconnect();
        filter.disconnect();
        gain.disconnect();
      };
      osc.start(start);
      osc.stop(start + dur + 0.02);
    };
    // Pressurização: chiado de ar filtrado
    const hissDur = 0.45;
    const buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * hissDur), ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 0.8;
    bp.frequency.setValueAtTime(entering ? 1200 : 3200, now);
    bp.frequency.exponentialRampToValueAtTime(entering ? 3200 : 1200, now + hissDur);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.0001, now);
    ng.gain.linearRampToValueAtTime(0.16, now + 0.06);
    ng.gain.exponentialRampToValueAtTime(0.0001, now + hissDur);
    noise.connect(bp);
    bp.connect(ng);
    ng.connect(out);
    noise.onended = () => {
      noise.disconnect();
      bp.disconnect();
      ng.disconnect();
    };
    noise.start(now);
    // Motor da escotilha + trava metálica
    tone('triangle', entering ? 110 : 190, entering ? 190 : 100, now, 0.38, 0.1, 500);
    tone('square', entering ? 520 : 760, entering ? 300 : 420, now + 0.4, 0.09, 0.05, 1800);
  }

  // ───────────────────────── Interface / UI sounds ─────────────────────────

  /**
   * Prepara um som de interface. Funciona com o jogo pausado (menus e loja pausam
   * o contexto de áudio): retoma o contexto e o suspende de novo ao terminar.
   */
  private beginUiSound(holdSec: number): boolean {
    this.unlock();
    if (this.disposed || this.muted || !this.ctx || !this.compressor) return false;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    this.uiHolds++;
    window.setTimeout(() => {
      this.uiHolds = Math.max(0, this.uiHolds - 1);
      if (
        this.uiHolds === 0 &&
        this.paused &&
        !this.activeTestStop &&
        this.ctx &&
        !this.disposed
      ) {
        void this.ctx.suspend();
      }
    }, holdSec * 1000 + 150);
    return true;
  }

  private uiBlip(
    type: OscillatorType,
    f0: number,
    f1: number,
    start: number,
    dur: number,
    peak: number,
  ): void {
    const ctx = this.ctx;
    if (!ctx || !this.compressor) return;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, start);
    if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(f1, start + dur);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(peak, start + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    osc.connect(gain);
    gain.connect(this.compressor);
    osc.onended = () => {
      osc.disconnect();
      gain.disconnect();
    };
    osc.start(start);
    osc.stop(start + dur + 0.02);
  }

  public playUi(
    kind: 'click' | 'tab' | 'toggleOn' | 'toggleOff' | 'open' | 'close' | 'deny',
  ): void {
    if (!this.beginUiSound(0.3)) return;
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    switch (kind) {
      case 'click':
        this.uiBlip('sine', 1250, 900, t, 0.06, 0.07);
        break;
      case 'tab':
        this.uiBlip('triangle', 760, 980, t, 0.07, 0.07);
        break;
      case 'toggleOn':
        this.uiBlip('sine', 700, 700, t, 0.06, 0.07);
        this.uiBlip('sine', 1050, 1050, t + 0.055, 0.08, 0.07);
        break;
      case 'toggleOff':
        this.uiBlip('sine', 1050, 1050, t, 0.06, 0.07);
        this.uiBlip('sine', 640, 640, t + 0.055, 0.08, 0.07);
        break;
      case 'open':
        this.uiBlip('triangle', 420, 880, t, 0.14, 0.08);
        this.uiBlip('sine', 1320, 1320, t + 0.09, 0.1, 0.04);
        break;
      case 'close':
        this.uiBlip('triangle', 880, 380, t, 0.14, 0.08);
        break;
      case 'deny':
        this.uiBlip('square', 190, 150, t, 0.16, 0.05);
        break;
    }
  }

  // ───────────────────────────── Passos ─────────────────────────────

  private getSfxNoise(ctx: AudioContext): AudioBuffer {
    if (!this.sfxNoiseBuffer || this.sfxNoiseBuffer.sampleRate !== ctx.sampleRate) {
      const len = Math.ceil(ctx.sampleRate * 1.0);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.sfxNoiseBuffer = buf;
    }
    return this.sfxNoiseBuffer;
  }

  private noiseHit(
    filterType: BiquadFilterType,
    freq: number,
    q: number,
    start: number,
    dur: number,
    peak: number,
  ): void {
    const ctx = this.ctx;
    if (!ctx || !this.compressor) return;
    const src = ctx.createBufferSource();
    src.buffer = this.getSfxNoise(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.value = freq;
    filter.Q.value = q;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(peak, start + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.compressor);
    src.onended = () => {
      src.disconnect();
      filter.disconnect();
      gain.disconnect();
    };
    src.start(start, Math.random() * 0.5);
    src.stop(start + dur + 0.02);
  }

  /** Passo do personagem. `surface` vem do tipo de terreno sob os pés. */
  public playFootstep(surface: FootstepSurface, sprinting: boolean): void {
    if (
      this.disposed ||
      this.muted ||
      this.paused ||
      !this.ctx ||
      !this.compressor ||
      this.ctx.state !== 'running'
    ) {
      return;
    }
    const t = this.ctx.currentTime;
    if (t - this.lastFootstepAt < 0.07) return;
    this.lastFootstepAt = t;
    this.footstepSide = -this.footstepSide;
    const v = sprinting ? 1.25 : 1;
    const j = 0.92 + Math.random() * 0.16;
    const alt = this.footstepSide > 0 ? 1 : 0.9;
    switch (surface) {
      case 'grass':
        this.noiseHit('bandpass', 700 * j, 0.7, t, 0.11, 0.2 * v * alt);
        this.noiseHit('highpass', 3800, 0.5, t + 0.01, 0.07, 0.05 * v);
        break;
      case 'sand':
        this.noiseHit('bandpass', 1500 * j, 0.5, t, 0.2, 0.17 * v * alt);
        break;
      case 'snow':
        this.noiseHit('highpass', 2400 * j, 0.6, t, 0.06, 0.14 * v * alt);
        this.noiseHit('highpass', 3300 * j, 0.6, t + 0.045, 0.07, 0.12 * v);
        this.noiseHit('lowpass', 500, 0.7, t, 0.1, 0.08 * v);
        break;
      case 'stone':
        this.noiseHit('bandpass', 1900 * j, 1.4, t, 0.05, 0.22 * v * alt);
        this.uiBlip('triangle', 260 * j, 140, t, 0.07, 0.08 * v);
        break;
      case 'metal':
        this.noiseHit('highpass', 2200, 0.8, t, 0.03, 0.12 * v * alt);
        this.uiBlip('triangle', 520 * j * alt, 500 * j, t, 0.14, 0.07 * v);
        this.uiBlip('sine', 1310 * j, 1290 * j, t, 0.1, 0.035 * v);
        break;
      default:
        this.noiseHit('bandpass', 950 * j, 0.8, t, 0.09, 0.2 * v * alt);
        this.uiBlip('sine', 150 * j, 90, t, 0.07, 0.06 * v);
    }
  }

  /** Aterrissagem do personagem (queda curta/longa); `intensity` 0..1. */
  public playFootLanding(surface: FootstepSurface, intensity: number): void {
    if (
      this.disposed ||
      this.muted ||
      this.paused ||
      !this.ctx ||
      !this.compressor ||
      this.ctx.state !== 'running'
    ) {
      return;
    }
    const t = this.ctx.currentTime;
    this.lastFootstepAt = t;
    const k = 0.5 + Math.min(1, Math.max(0, intensity)) * 0.9;
    this.noiseHit('lowpass', 420, 0.7, t, 0.2, 0.26 * k);
    this.uiBlip('sine', 170, 70, t, 0.16, 0.1 * k);
    if (surface === 'metal') {
      this.uiBlip('triangle', 430, 410, t, 0.22, 0.08 * k);
    } else if (surface === 'sand' || surface === 'snow') {
      this.noiseHit('bandpass', 1500, 0.5, t, 0.24, 0.15 * k);
    } else {
      this.noiseHit('bandpass', 1100, 0.9, t, 0.1, 0.14 * k);
    }
  }

  // ───────────────────────────── Ambiente ─────────────────────────────

  private ensureAmbience(): void {
    const ctx = this.ctx;
    if (!ctx || !this.compressor) return;
    if (!this.stationHumGain) {
      const gain = ctx.createGain();
      gain.gain.value = 0;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 900;
      // Frequências médias: celulares não reproduzem graves profundos.
      const freqs = [110, 164.8, 220.6];
      const peaks = [0.5, 0.3, 0.16];
      for (let i = 0; i < freqs.length; i++) {
        const osc = ctx.createOscillator();
        osc.type = i === 0 ? 'triangle' : 'sine';
        osc.frequency.value = freqs[i];
        const g = ctx.createGain();
        g.gain.value = peaks[i];
        osc.connect(g);
        g.connect(lp);
        osc.start();
        this.stationHumOscs.push(osc);
      }
      lp.connect(gain);
      gain.connect(this.compressor);
      this.stationHumGain = gain;
    }
  }

  /** station em 0..1: proximidade/interior da estação (zumbido). */
  public updateAmbience(station: number): void {
    if (this.disposed || !this.ctx) return;
    const st = Math.min(1, Math.max(0, station));
    if (st < 0.01 && this.ambienceStation < 0.01) return;
    this.ambienceStation = st;
    this.ensureAmbience();
    const now = this.ctx.currentTime;
    const on = !this.muted && !this.paused;
    this.stationHumGain?.gain.setTargetAtTime(on ? st * 0.06 : 0, now, 0.5);
  }

  public playStationDoor(opening: boolean): void {
    if (
      this.disposed ||
      this.muted ||
      this.paused ||
      !this.ctx ||
      !this.compressor ||
      this.ctx.state !== 'running'
    ) {
      return;
    }

    const now = this.ctx.currentTime;
    const dur = 0.34;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(opening ? 140 : 210, now);
    osc.frequency.exponentialRampToValueAtTime(opening ? 220 : 120, now + dur);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(420, now);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.075, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.compressor);
    osc.onended = () => {
      osc.disconnect();
      filter.disconnect();
      gain.disconnect();
    };
    osc.start(now);
    osc.stop(now + dur + 0.01);
  }

  public playMissionAccepted(): void {
    if (!this.beginUiSound(1.0)) return;
    if (!this.ctx || !this.compressor) return;

    const now = this.ctx.currentTime;
    const freqs = [523.25, 659.25, 783.99];
    for (let i = 0; i < freqs.length; i++) {
      const t0 = now + i * 0.05;
      const dur = 0.14;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freqs[i], t0);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(0.09, t0 + 0.014);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

      osc.connect(gain);
      gain.connect(this.compressor);
      osc.onended = () => {
        osc.disconnect();
        gain.disconnect();
      };
      osc.start(t0);
      osc.stop(t0 + dur + 0.01);
    }
  }

  public playMissionCompleted(): void {
    if (!this.beginUiSound(1.0)) return;
    if (!this.ctx || !this.compressor) return;

    const now = this.ctx.currentTime;
    const freqs = [523.25, 659.25, 783.99, 1046.5];
    for (let i = 0; i < freqs.length; i++) {
      const t0 = now + i * 0.065;
      const dur = i === freqs.length - 1 ? 0.28 : 0.16;
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freqs[i], t0);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(0.11, t0 + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

      osc.connect(gain);
      gain.connect(this.compressor);
      osc.onended = () => {
        osc.disconnect();
        gain.disconnect();
      };
      osc.start(t0);
      osc.stop(t0 + dur + 0.01);
    }
  }

  public playSonarPing(): void {
    this.unlock();
    if (
      this.disposed ||
      this.muted ||
      this.paused ||
      !this.ctx ||
      !this.compressor ||
      this.ctx.state !== 'running'
    ) {
      return;
    }

    const now = this.ctx.currentTime;

    // Primary resonant ping
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1320, now);
    osc.frequency.exponentialRampToValueAtTime(1140, now + 0.42);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.16, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.48);

    osc.connect(gain);
    gain.connect(this.compressor);
    osc.onended = () => {
      osc.disconnect();
      gain.disconnect();
    };
    osc.start(now);
    osc.stop(now + 0.5);

    // Subtle soft echo repeat
    const echoT = now + 0.18;
    const echoOsc = this.ctx.createOscillator();
    echoOsc.type = 'sine';
    echoOsc.frequency.setValueAtTime(1320, echoT);
    echoOsc.frequency.exponentialRampToValueAtTime(1180, echoT + 0.28);

    const echoGain = this.ctx.createGain();
    echoGain.gain.setValueAtTime(0.0001, echoT);
    echoGain.gain.linearRampToValueAtTime(0.05, echoT + 0.01);
    echoGain.gain.exponentialRampToValueAtTime(0.0001, echoT + 0.32);

    echoOsc.connect(echoGain);
    echoGain.connect(this.compressor);
    echoOsc.onended = () => {
      echoOsc.disconnect();
      echoGain.disconnect();
    };
    echoOsc.start(echoT);
    echoOsc.stop(echoT + 0.34);
  }

  public playImpact(severity = 0.6): void {
    this.unlock();
    if (
      this.disposed ||
      this.muted ||
      this.paused ||
      !this.ctx ||
      !this.compressor ||
      this.ctx.state !== 'running'
    ) {
      return;
    }

    const now = this.ctx.currentTime;
    const s = Math.max(0.2, Math.min(1, severity));

    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(115, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.24);

    const oscGain = this.ctx.createGain();
    oscGain.gain.setValueAtTime(0.26 * s, now);
    oscGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);

    osc.connect(oscGain);
    oscGain.connect(this.compressor);
    osc.onended = () => {
      osc.disconnect();
      oscGain.disconnect();
    };
    osc.start(now);
    osc.stop(now + 0.27);

    const noiseSrc = this.ctx.createBufferSource();
    noiseSrc.buffer = this.getNoiseBuffer(this.ctx);

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(640, now);
    bp.Q.value = 1.1;

    const noiseGain = this.ctx.createGain();
    noiseGain.gain.setValueAtTime(0.32 * s, now);
    noiseGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);

    noiseSrc.connect(bp);
    bp.connect(noiseGain);
    noiseGain.connect(this.compressor);
    noiseSrc.onended = () => {
      noiseSrc.disconnect();
      bp.disconnect();
      noiseGain.disconnect();
    };
    noiseSrc.start(now, 0, 0.16);
  }

  public updateAtmosphereEntry(reentryIntensity: number): void {
    if (
      this.disposed ||
      !this.ctx ||
      !this.compressor ||
      !this.reentryBuffer
    ) {
      return;
    }

    const now = this.ctx.currentTime;
    const active = !this.muted && !this.paused && reentryIntensity > 0.04;

    if (active && !this.reentrySource) {
      const source = this.ctx.createBufferSource();
      source.buffer = this.reentryBuffer;
      source.loop = true;
      // Seamless loop across the dense sustained atmospheric roar segment
      const dur = this.reentryBuffer.duration;
      if (dur > 6) {
        source.loopStart = 1.6;
        source.loopEnd = Math.max(4.5, dur - 2.4);
      }

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.001, now);

      source.connect(gain);
      gain.connect(this.reentryBus ?? this.compressor);
      source.start(now);

      this.reentrySource = source;
      this.reentryGain = gain;
    }

    if (this.reentryGain && this.reentrySource) {
      const targetVol = active
        ? Math.min(1.1, 0.25 + reentryIntensity * 0.85)
        : 0;
      // Os outros sons (propulsores, efeitos) recuam até ~35% no pico da reentrada.
      if (this.duckGain) {
        const duck = active ? Math.max(0.35, 1 - reentryIntensity * 0.65) : 1;
        this.duckGain.gain.setTargetAtTime(duck, now, active ? 0.12 : 0.4);
      }
      this.reentryGain.gain.setTargetAtTime(targetVol, now, active ? 0.14 : 0.22);
      this.reentrySource.playbackRate.setTargetAtTime(
        0.92 + reentryIntensity * 0.16,
        now,
        0.15,
      );

      if (!active && this.reentryGain.gain.value < 0.005) {
        try {
          this.reentrySource.stop();
        } catch {
          // Ignore if already stopped
        }
        this.reentrySource.disconnect();
        this.reentryGain.disconnect();
        this.reentrySource = null;
        this.reentryGain = null;
      }
    }
  }

  public updateThrusters(
    thrustPower: number,
    isBoosting: boolean,
    isJetpack = false,
  ): void {
    if (
      this.disposed ||
      !this.ctx ||
      !this.compressor ||
      this.ctx.state !== 'running'
    ) {
      return;
    }

    const now = this.ctx.currentTime;
    const p = Math.max(0, Math.min(1, thrustPower));
    this.lastThrustPower = p;
    this.lastIsBoosting = isBoosting;
    this.lastIsJetpack = isJetpack;

    const targetVol = this.computeThrusterTargetGain(p, isBoosting, isJetpack);
    const active = targetVol > 0;

    if (active && !this.thrusterGain) {
      const noiseSrc = this.ctx.createBufferSource();
      noiseSrc.buffer = this.getThrusterNoiseBuffer(this.ctx);
      noiseSrc.loop = true;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(isJetpack ? 360 : 280, now);
      filter.Q.value = isJetpack ? THRUSTER_Q_JETPACK : THRUSTER_Q_SHIP;

      const osc = this.ctx.createOscillator();
      osc.type = isJetpack ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(isJetpack ? 86 : 54, now);

      const subGain = this.ctx.createGain();
      subGain.gain.setValueAtTime(
        isJetpack ? THRUSTER_SUB_JETPACK : THRUSTER_SUB_SHIP,
        now,
      );

      const midFilter = this.ctx.createBiquadFilter();
      midFilter.type = 'bandpass';
      midFilter.frequency.setValueAtTime(
        isJetpack ? THRUSTER_MID_CENTER_JETPACK : THRUSTER_MID_CENTER_SHIP,
        now,
      );
      midFilter.Q.value = isJetpack ? THRUSTER_MID_Q_JETPACK : THRUSTER_MID_Q_SHIP;
      const midGain = this.ctx.createGain();
      midGain.gain.setValueAtTime(
        isJetpack ? THRUSTER_MID_GAIN_JETPACK : THRUSTER_MID_GAIN_SHIP,
        now,
      );

      const master = this.ctx.createGain();
      master.gain.setValueAtTime(0, now);
      master.gain.linearRampToValueAtTime(0.0001, now + 0.006);
      master.gain.setTargetAtTime(targetVol, now + 0.006, isJetpack ? 0.095 : 0.09);

      noiseSrc.connect(filter);
      filter.connect(master);
      noiseSrc.connect(midFilter);
      midFilter.connect(midGain);
      midGain.connect(master);
      osc.connect(subGain);
      subGain.connect(master);
      master.connect(this.thrusterBus ?? this.compressor);

      noiseSrc.start(now);
      osc.start(now);

      this.thrusterNoiseSrc = noiseSrc;
      this.thrusterFilter = filter;
      this.thrusterOsc = osc;
      this.thrusterSubGain = subGain;
      this.thrusterGain = master;
      this.thrusterMidFilter = midFilter;
      this.thrusterMidGain = midGain;
      this.thrusterStopping = false;
      this.thrusterStopAt = 0;
    }

    if (
      this.thrusterGain &&
      this.thrusterFilter &&
      this.thrusterOsc &&
      this.thrusterSubGain
    ) {
      const targetCut = isJetpack
        ? 340 + p * 420
        : 260 + p * 540 + (isBoosting ? 380 : 0);
      const targetOsc = isJetpack
        ? 82 + p * 44
        : 50 + p * 46 + (isBoosting ? 34 : 0);

      const desiredOscType: OscillatorType = isJetpack ? 'sine' : 'triangle';
      if (this.thrusterOsc.type !== desiredOscType) {
        this.thrusterOsc.type = desiredOscType;
      }

      if (this.activeTestKind === null) {
        this.applyThrusterPostGain(isJetpack);
      }

      const gainParam = this.thrusterGain.gain;
      if (active) {
        const attackTau = isJetpack ? 0.095 : 0.09;
        if (this.thrusterStopping) {
          // Cancel pending fade-out smoothly instead of stacking conflicting ramps
          gainParam.cancelScheduledValues(now);
          gainParam.setTargetAtTime(targetVol, now, attackTau);
          this.thrusterStopping = false;
          this.thrusterStopAt = 0;
        } else {
          gainParam.setTargetAtTime(targetVol, now, isJetpack ? 0.095 : 0.09);
        }
      } else {
        if (!this.thrusterStopping) {
          // Pure exponential decay from the real audio-thread value to ~-75 dB before disconnect
          gainParam.cancelScheduledValues(now);
          gainParam.setTargetAtTime(0, now, isJetpack ? 0.045 : 0.08);
          this.thrusterStopping = true;
          this.thrusterStopAt = now + (isJetpack ? 0.36 : 0.55);
        } else if (now >= this.thrusterStopAt) {
          this.stopThrusterNodes();
          return;
        }
      }

      const filterTau = isJetpack ? 0.08 : 0.11;
      this.thrusterFilter.frequency.setTargetAtTime(targetCut, now, filterTau);
      this.thrusterFilter.Q.setTargetAtTime(
        isJetpack ? THRUSTER_Q_JETPACK : THRUSTER_Q_SHIP,
        now,
        filterTau,
      );
      this.thrusterOsc.frequency.setTargetAtTime(targetOsc, now, filterTau);
      if (this.thrusterMidFilter && this.thrusterMidGain) {
        this.thrusterMidFilter.frequency.setTargetAtTime(
          (isJetpack ? THRUSTER_MID_CENTER_JETPACK : THRUSTER_MID_CENTER_SHIP) +
            p * (isJetpack ? THRUSTER_MID_SPAN_JETPACK : THRUSTER_MID_SPAN) +
            (isBoosting ? 250 : 0),
          now,
          filterTau,
        );
        this.thrusterMidFilter.Q.setTargetAtTime(
          isJetpack ? THRUSTER_MID_Q_JETPACK : THRUSTER_MID_Q_SHIP,
          now,
          filterTau,
        );
        this.thrusterMidGain.gain.setTargetAtTime(
          isJetpack ? THRUSTER_MID_GAIN_JETPACK : THRUSTER_MID_GAIN_SHIP,
          now,
          filterTau,
        );
      }
      this.thrusterSubGain.gain.setTargetAtTime(
        isJetpack ? THRUSTER_SUB_JETPACK : THRUSTER_SUB_SHIP,
        now,
        filterTau,
      );
    }
  }

  private stopThrusterNodes(): void {
    if (this.thrusterNoiseSrc) {
      try {
        this.thrusterNoiseSrc.stop();
      } catch {
        // Ignore if already stopped
      }
      this.thrusterNoiseSrc.disconnect();
      this.thrusterNoiseSrc = null;
    }
    if (this.thrusterOsc) {
      try {
        this.thrusterOsc.stop();
      } catch {
        // Ignore if already stopped
      }
      this.thrusterOsc.disconnect();
      this.thrusterOsc = null;
    }
    if (this.thrusterFilter) {
      this.thrusterFilter.disconnect();
      this.thrusterFilter = null;
    }
    if (this.thrusterSubGain) {
      this.thrusterSubGain.disconnect();
      this.thrusterSubGain = null;
    }
    if (this.thrusterMidFilter) {
      this.thrusterMidFilter.disconnect();
      this.thrusterMidFilter = null;
    }
    if (this.thrusterMidGain) {
      this.thrusterMidGain.disconnect();
      this.thrusterMidGain = null;
    }
    if (this.thrusterGain) {
      this.thrusterGain.disconnect();
      this.thrusterGain = null;
    }
    this.thrusterStopping = false;
    this.thrusterStopAt = 0;
  }

  public dispose(): void {
    this.disposed = true;
    this.activeTestStop?.();
    this.activeTestStop = null;
    this.activeTestKind = null;
    this.noiseBuffer = null;
    this.thrusterNoiseBuffer = null;
    this.stopThrusterNodes();
    if (this.reentrySource) {
      try {
        this.reentrySource.stop();
      } catch {
        // Ignore
      }
      this.reentrySource.disconnect();
      this.reentrySource = null;
    }
    if (this.reentryGain) {
      this.reentryGain.disconnect();
      this.reentryGain = null;
    }
    if (this.thrusterBus) {
      this.thrusterBus.disconnect();
      this.thrusterBus = null;
    }
    if (this.thrusterLimiter) {
      this.thrusterLimiter.disconnect();
      this.thrusterLimiter = null;
    }
    if (this.thrusterPostGain) {
      this.thrusterPostGain.disconnect();
      this.thrusterPostGain = null;
    }
    if (this.compressor) {
      this.compressor.disconnect();
      this.compressor = null;
    }
    for (const o of this.stationHumOscs) {
      try {
        o.stop();
      } catch {
        // already stopped
      }
      o.disconnect();
    }
    this.stationHumOscs = [];
    this.stationHumGain?.disconnect();
    this.stationHumGain = null;
    if (this.duckGain) {
      this.duckGain.disconnect();
      this.duckGain = null;
    }
    if (this.reentryBus) {
      this.reentryBus.disconnect();
      this.reentryBus = null;
    }
    if (this.masterGain) {
      this.masterGain.disconnect();
      this.masterGain = null;
    }
    if (this.safetyLimiter) {
      this.safetyLimiter.disconnect();
      this.safetyLimiter = null;
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
