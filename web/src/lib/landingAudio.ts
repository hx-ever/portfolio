export interface LandingAudioState {
  muted: boolean;
  unlocked: boolean;
  supported: boolean;
}

export interface LandingAudioController {
  init(): void;
  unlock(): Promise<boolean>;
  getState(): LandingAudioState;
  subscribe(listener: (state: LandingAudioState) => void): () => void;
  setMuted(muted: boolean): void;
  toggleMute(): boolean;
  playSoundEnabled(): void;
  playTypeTick(char: string, lineIndex: number): void;
  playCameraPullback(): void;
  playStageReveal(): void;
  playCtaAppear(): void;
  playInputTick(): void;
  playPostSuccess(): void;
  playMaskDrop(): void;
  dispose(): void;
}

type AudioContextConstructor = typeof AudioContext;

interface WindowWithWebkitAudio extends Window {
  webkitAudioContext?: AudioContextConstructor;
}

interface PlayableAudioGraph {
  ctx: AudioContext;
  bus: AudioNode;
  crispNoise: AudioBuffer;
  silkNoise: AudioBuffer;
}

const GESTURE_EVENTS = ["pointerdown", "keydown", "touchstart", "click"] as const;
const GESTURE_LISTENER_OPTIONS: AddEventListenerOptions = {
  capture: true,
  passive: true,
};

const MASTER_GAIN_LEVEL = 0.92;
const MIN_EXP_GAIN = 0.0001;
const INPUT_TICK_MIN_INTERVAL_S = 0.024;
const TYPE_TICK_MIN_INTERVAL_S = 0.016;

function getAudioContextConstructor(): AudioContextConstructor | null {
  if (typeof window === "undefined") {
    return null;
  }
  const win = window as WindowWithWebkitAudio;
  return window.AudioContext ?? win.webkitAudioContext ?? null;
}

function randomFactor(spread: number): number {
  return 1 + (Math.random() * 2 - 1) * spread;
}

function createFrozenState(
  muted: boolean,
  unlocked: boolean,
  supported: boolean,
): LandingAudioState {
  return Object.freeze({ muted, unlocked, supported });
}

/**
 * Generates a short velvet-smoothed noise buffer without harsh >10 kHz fizz,
 * suitable for precision glass-key and tactile micro-mechanical transients.
 */
function buildCrispNoiseBuffer(ctx: AudioContext): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate * 0.35));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);

  let prev = 0;
  for (let i = 0; i < length; i += 1) {
    const white = Math.random() * 2 - 1;
    // Gentle 1-pole HF taming removes digital brittle hiss while preserving snap.
    const shaped = 0.62 * white + 0.38 * prev;
    prev = shaped;
    data[i] = shaped * 0.9;
  }

  return buffer;
}

/**
 * Generates a warm Paul Kellet pink-noise buffer (-3 dB/octave) for silky,
 * studio-grade air sweeps and cinematic transitions with zero high-frequency hiss.
 */
function buildSilkNoiseBuffer(ctx: AudioContext): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate * 1.1));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);

  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let b3 = 0;
  let b4 = 0;
  let b5 = 0;
  let b6 = 0;

  for (let i = 0; i < length; i += 1) {
    const white = Math.random() * 2 - 1;
    b0 = 0.99886 * b0 + white * 0.0555179;
    b1 = 0.99332 * b1 + white * 0.0750759;
    b2 = 0.969 * b2 + white * 0.153852;
    b3 = 0.8665 * b3 + white * 0.3104856;
    b4 = 0.55 * b4 + white * 0.5329522;
    b5 = -0.7616 * b5 - white * 0.016898;
    const pink = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
    b6 = white * 0.115926;
    data[i] = Math.max(-0.98, Math.min(0.98, pink * 0.16));
  }

  return buffer;
}

function safeDisconnect(nodes: readonly AudioNode[]): void {
  for (const node of nodes) {
    try {
      node.disconnect();
    } catch {
      // Ignore already-disconnected nodes.
    }
  }
}

class ProceduralLandingAudio implements LandingAudioController {
  private ctx: AudioContext | null = null;
  private busInput: BiquadFilterNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  private crispNoise: AudioBuffer | null = null;
  private silkNoise: AudioBuffer | null = null;

  private muted = false;
  private unlocked = false;
  private supported = false;
  private snapshot: LandingAudioState = createFrozenState(false, false, false);

  private gestureListenersAttached = false;
  private gestureTurnActive = false;
  private currentTurnUnlock: Promise<boolean> | null = null;
  private silentPulseActive = false;
  private readonly pendingUnlockCancels = new Set<() => void>();
  private lastInputTickTime = -1;
  private lastTypeTickTime = -1;

  private readonly listeners = new Set<(state: LandingAudioState) => void>();

  private readonly handleGesture = (event: Event): void => {
    // The sound control handles activation itself. Unlocking on pointerdown
    // here could make its subsequent click mute an already-running context.
    if (event.target instanceof Element && event.target.closest("[data-sound-state]")) return;

    this.gestureTurnActive = true;
    queueMicrotask(() => {
      this.gestureTurnActive = false;
    });
    void this.unlock();
  };

  private readonly handleContextStateChange = (): void => {
    const running = this.ctx?.state === "running";
    if (running) {
      this.removeGestureListeners();
    } else if (this.ctx) {
      this.attachGestureListeners();
    }
    this.updateState(this.muted, running, this.detectSupport());
  };

  private detectSupport(): boolean {
    return getAudioContextConstructor() !== null;
  }

  private updateState(
    muted: boolean,
    unlocked: boolean,
    supported: boolean,
  ): void {
    const changed =
      this.snapshot.muted !== muted ||
      this.snapshot.unlocked !== unlocked ||
      this.snapshot.supported !== supported;

    this.muted = muted;
    this.unlocked = unlocked;
    this.supported = supported;

    if (!changed) {
      return;
    }

    this.snapshot = createFrozenState(muted, unlocked, supported);
    const activeListeners = Array.from(this.listeners);
    for (const listener of activeListeners) {
      listener(this.snapshot);
    }
  }

  private attachGestureListeners(): void {
    if (this.gestureListenersAttached || typeof window === "undefined") {
      return;
    }
    for (const eventName of GESTURE_EVENTS) {
      window.addEventListener(eventName, this.handleGesture, GESTURE_LISTENER_OPTIONS);
    }
    this.gestureListenersAttached = true;
  }

  private removeGestureListeners(): void {
    if (!this.gestureListenersAttached || typeof window === "undefined") {
      return;
    }
    for (const eventName of GESTURE_EVENTS) {
      window.removeEventListener(
        eventName,
        this.handleGesture,
        GESTURE_LISTENER_OPTIONS,
      );
    }
    this.gestureListenersAttached = false;
  }

  private ensureContext(): AudioContext | null {
    if (this.ctx && this.ctx.state !== "closed") {
      return this.ctx;
    }

    const Ctor = getAudioContextConstructor();
    if (!Ctor) {
      this.updateState(this.muted, false, false);
      return null;
    }

    let ctx: AudioContext | null = null;
    try {
      ctx = new Ctor({ latencyHint: "interactive" });

      // Sub-rumble DC blocker -> transparent studio compressor -> master gain -> destination
      const highpass = ctx.createBiquadFilter();
      highpass.type = "highpass";
      highpass.frequency.value = 28;
      highpass.Q.value = 0.707;

      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -12;
      compressor.knee.value = 16;
      compressor.ratio.value = 3.0;
      compressor.attack.value = 0.002;
      compressor.release.value = 0.14;

      const masterGain = ctx.createGain();
      masterGain.gain.value = this.muted ? 0 : MASTER_GAIN_LEVEL;

      highpass.connect(compressor);
      compressor.connect(masterGain);
      masterGain.connect(ctx.destination);

      const crispNoise = buildCrispNoiseBuffer(ctx);
      const silkNoise = buildSilkNoiseBuffer(ctx);
      if (typeof ctx.addEventListener === "function") {
        ctx.addEventListener("statechange", this.handleContextStateChange);
      }

      this.ctx = ctx;
      this.busInput = highpass;
      this.compressor = compressor;
      this.masterGain = masterGain;
      this.crispNoise = crispNoise;
      this.silkNoise = silkNoise;
      this.silentPulseActive = false;
      this.lastInputTickTime = -1;
      this.lastTypeTickTime = -1;

      const isRunning = ctx.state === "running";
      if (isRunning) {
        this.removeGestureListeners();
      }
      this.updateState(this.muted, isRunning, true);

      return ctx;
    } catch {
      if (ctx && ctx.state !== "closed") void ctx.close().catch(() => {});
      this.updateState(this.muted, false, false);
      return null;
    }
  }

  private getPlayableGraph(): PlayableAudioGraph | null {
    if (this.muted) {
      return null;
    }
    const ctx = this.ctx;
    const bus = this.busInput;
    const crispNoise = this.crispNoise;
    const silkNoise = this.silkNoise;

    // Never schedule sounds on a suspended/locked context so unlocking mid-way
    // never unleashes a queued backlog of stale sound effects.
    if (!ctx || !bus || !crispNoise || !silkNoise || ctx.state !== "running") {
      return null;
    }

    return { ctx, bus, crispNoise, silkNoise };
  }

  private runWhenUnlocked(fn: (graph: PlayableAudioGraph) => void): void {
    if (this.muted) {
      return;
    }

    const immediateGraph = this.getPlayableGraph();
    if (immediateGraph) {
      fn(immediateGraph);
      return;
    }

    void this.unlock().then((ok) => {
      if (!ok || this.muted) {
        return;
      }
      const graph = this.getPlayableGraph();
      if (graph) {
        fn(graph);
      }
    });
  }

  public init(): void {
    if (typeof window === "undefined") {
      return;
    }

    const isSupported = this.detectSupport();
    if (!isSupported) {
      this.updateState(this.muted, false, false);
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx) {
      return;
    }

    if (ctx.state !== "running") {
      this.attachGestureListeners();
    }

    // Eagerly attempt unlock so browsers/desktop sessions that allow immediate playback
    // start right away, while suspended contexts stay pre-warmed for instant first-gesture resume.
    void this.unlock();
  }

  public unlock(): Promise<boolean> {
    if (typeof window === "undefined") {
      return Promise.resolve(false);
    }

    const ctx = this.ensureContext();
    if (!ctx) {
      return Promise.resolve(false);
    }

    if (ctx.state === "running") {
      this.removeGestureListeners();
      this.updateState(this.muted, true, true);
      return Promise.resolve(true);
    }

    if (!this.gestureTurnActive && navigator.userActivation?.hasBeenActive === false) {
      return Promise.resolve(false);
    }

    if (this.currentTurnUnlock) {
      return this.currentTurnUnlock;
    }

    // Call ctx.resume() synchronously inside the user-gesture call stack (critical for WebKit/iOS
    // and Chromium autoplay activation), paired with a single silent 1-sample buffer pulse.
    let resumePromise: Promise<void>;
    try {
      if (!this.silentPulseActive) {
        const silentBuffer = ctx.createBuffer(1, 1, 22050);
        const silentSource = ctx.createBufferSource();
        silentSource.buffer = silentBuffer;
        silentSource.connect(ctx.destination);
        silentSource.start(0);
        this.silentPulseActive = true;
        silentSource.onended = () => {
          this.silentPulseActive = false;
          safeDisconnect([silentSource]);
        };
      }
      resumePromise = ctx.resume();
    } catch {
      return Promise.resolve(false);
    }

    const hasUserActivation =
      this.gestureTurnActive ||
      typeof navigator === "undefined" ||
      navigator.userActivation === undefined ||
      navigator.userActivation.isActive;

    const timeoutMs = hasUserActivation ? 1200 : 180;

    const pending = new Promise<boolean>((resolve) => {
      let settled = false;
      let timer: ReturnType<typeof setTimeout> | null = null;

      const cancel = (): void => {
        if (settled) return;
        settled = true;
        this.pendingUnlockCancels.delete(cancel);
        if (timer !== null) {
          clearTimeout(timer);
          timer = null;
        }
        if (typeof ctx.removeEventListener === "function") {
          ctx.removeEventListener("statechange", onStateChange);
        }
        resolve(false);
      };

      const finish = (): void => {
        if (settled) return;
        settled = true;
        this.pendingUnlockCancels.delete(cancel);
        if (timer !== null) {
          clearTimeout(timer);
          timer = null;
        }
        if (typeof ctx.removeEventListener === "function") {
          ctx.removeEventListener("statechange", onStateChange);
        }
        if (this.ctx !== ctx) {
          resolve(false);
          return;
        }
        const running = ctx.state === "running";
        if (running) {
          this.removeGestureListeners();
        }
        this.updateState(this.muted, running, this.detectSupport());
        resolve(running);
      };

      const onStateChange = (): void => {
        if (ctx.state === "running" || ctx.state === "closed") {
          finish();
        }
      };

      this.pendingUnlockCancels.add(cancel);
      if (typeof ctx.addEventListener === "function") {
        ctx.addEventListener("statechange", onStateChange);
      }

      timer = setTimeout(finish, timeoutMs);
      if (typeof timer === "object" && timer !== null && "unref" in timer) {
        (timer as { unref?: () => void }).unref?.();
      }

      resumePromise.then(finish, finish);
    });

    this.currentTurnUnlock = pending;
    queueMicrotask(() => {
      if (this.currentTurnUnlock === pending) {
        this.currentTurnUnlock = null;
      }
    });

    return pending;
  }

  public getState(): LandingAudioState {
    if (typeof window !== "undefined") {
      const isSupported = this.detectSupport();
      const isRunning = this.ctx?.state === "running";
      if (
        this.snapshot.supported !== isSupported ||
        this.snapshot.unlocked !== isRunning
      ) {
        this.supported = isSupported;
        this.unlocked = isRunning;
        this.snapshot = createFrozenState(this.muted, isRunning, isSupported);
      }
    }
    return this.snapshot;
  }

  public subscribe(listener: (state: LandingAudioState) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public setMuted(muted: boolean): void {
    const nextMuted = Boolean(muted);
    const targetGain = nextMuted ? 0 : MASTER_GAIN_LEVEL;
    if (this.ctx && this.masterGain && this.ctx.state !== "closed") {
      const now = this.ctx.currentTime;
      const gainParam = this.masterGain.gain;
      gainParam.cancelScheduledValues(now);
      if (this.ctx.state === "running") {
        gainParam.setValueAtTime(gainParam.value, now);
        gainParam.linearRampToValueAtTime(targetGain, now + 0.018);
      } else {
        gainParam.value = targetGain;
        gainParam.setValueAtTime(targetGain, now);
      }
    }
    this.updateState(
      nextMuted,
      this.ctx?.state === "running",
      typeof window === "undefined" ? this.supported : this.detectSupport(),
    );
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  public playSoundEnabled(): void {
    this.runWhenUnlocked(({ ctx, bus }) => {
      const now = ctx.currentTime;

      // Crisp micro-tactile switch engagement at t=0.
      this.triggerPitchDropBody(ctx, bus, {
        startTime: now,
        duration: 0.016,
        type: "sine",
        startFreq: 420,
        endFreq: 235,
        peakGain: 0.065,
      });

      // Note 1: Warm D5 tactile chime onset.
      this.triggerWarmTone(ctx, bus, {
        startTime: now,
        attack: 0.004,
        duration: 0.125,
        type: "sine",
        freq: 587.33,
        peakGain: 0.13,
      });
      this.triggerWarmTone(ctx, bus, {
        startTime: now,
        attack: 0.005,
        duration: 0.11,
        type: "triangle",
        freq: 293.66,
        lowpassFreq: 2200,
        peakGain: 0.045,
      });

      // Note 2 (+58ms -> ~240ms total): Resolving A5 confirmation glow.
      this.triggerWarmTone(ctx, bus, {
        startTime: now + 0.058,
        attack: 0.005,
        duration: 0.182,
        type: "sine",
        freq: 880,
        peakGain: 0.14,
      });
      this.triggerWarmTone(ctx, bus, {
        startTime: now + 0.058,
        attack: 0.006,
        duration: 0.16,
        type: "triangle",
        freq: 440,
        lowpassFreq: 2500,
        peakGain: 0.048,
      });
    });
  }

  public playTypeTick(char: string, lineIndex: number): void {
    const graph = this.getPlayableGraph();
    if (!graph) {
      return;
    }

    const { ctx, bus, crispNoise } = graph;
    const now = ctx.currentTime;
    if (now - this.lastTypeTickTime < TYPE_TICK_MIN_INTERVAL_S) {
      return;
    }
    this.lastTypeTickTime = now;

    const pitchJitter = randomFactor(0.06);
    const filterJitter = randomFactor(0.06);
    const isSpace = char === " " || char.trim().length === 0;
    const isPeriod = char === ".";
    const isLineTwo = lineIndex === 2;

    if (isSpace) {
      // Soft, muted damped spacebar thud.
      this.triggerFilteredClick(ctx, bus, crispNoise, {
        startTime: now,
        duration: 0.015,
        bandpassFreq: 960 * filterJitter,
        bandpassQ: 1.7,
        lowpassFreq: 1950,
        peakGain: 0.09,
      });

      this.triggerPitchDropBody(ctx, bus, {
        startTime: now,
        duration: 0.024,
        type: "sine",
        startFreq: 430 * pitchJitter,
        endFreq: 215 * pitchJitter,
        peakGain: 0.11,
      });
      return;
    }

    // Crisp micro-mechanical / precision glass-key transient (~13-16ms).
    const clickDuration = 0.013 + Math.random() * 0.004;
    const baseClickFreq = isLineTwo ? 2680 : lineIndex === 1 ? 2180 : 2340;
    const punctuationScale = char === "," || char === "-" ? 0.88 : 1;

    this.triggerFilteredClick(ctx, bus, crispNoise, {
      startTime: now,
      duration: clickDuration,
      bandpassFreq: baseClickFreq * filterJitter,
      bandpassQ: isLineTwo ? 2.5 : 2.2,
      lowpassFreq: isLineTwo ? 4800 : 4100,
      peakGain: (isLineTwo ? 0.135 : 0.125) * punctuationScale,
    });

    // Tight pitched sine/triangle micro-body (~680-1040 Hz dropping over ~22ms).
    const baseBodyStart = isLineTwo ? 920 : lineIndex === 1 ? 740 : 810;
    const baseBodyEnd = isLineTwo ? 560 : lineIndex === 1 ? 465 : 505;

    this.triggerPitchDropBody(ctx, bus, {
      startTime: now,
      duration: 0.022,
      type: isLineTwo ? "triangle" : "sine",
      startFreq: baseBodyStart * pitchJitter,
      endFreq: baseBodyEnd * pitchJitter,
      lowpassFreq: isLineTwo ? 3300 : undefined,
      peakGain: (isLineTwo ? 0.14 : 0.145) * punctuationScale,
    });

    // Line 2 ("Design Engineer"): subtle crystalline upper harmonic tint.
    if (isLineTwo && !isPeriod) {
      this.triggerPitchDropBody(ctx, bus, {
        startTime: now + 0.001,
        duration: 0.02,
        type: "sine",
        startFreq: 1380 * pitchJitter,
        endFreq: 990 * pitchJitter,
        peakGain: 0.048 * punctuationScale,
      });
    }

    // Period (".") on "Hsu Hsin-Wei.": warm, subtly resonant copper-bell accent.
    if (isPeriod) {
      const bellJitter = randomFactor(0.012);
      this.triggerWarmTone(ctx, bus, {
        startTime: now + 0.002,
        attack: 0.004,
        duration: 0.21,
        type: "sine",
        freq: 587.33 * bellJitter, // D5 warm fundamental
        peakGain: 0.19,
      });
      this.triggerWarmTone(ctx, bus, {
        startTime: now + 0.004,
        attack: 0.005,
        duration: 0.165,
        type: "triangle",
        freq: 880 * bellJitter, // A5 resonant fifth
        lowpassFreq: 2400,
        peakGain: 0.085,
      });
      this.triggerWarmTone(ctx, bus, {
        startTime: now + 0.003,
        attack: 0.003,
        duration: 0.09,
        type: "sine",
        freq: 1409.6 * bellJitter, // Delicate copper bell partial
        peakGain: 0.038,
      });
    }
  }

  public playCameraPullback(): void {
    this.runWhenUnlocked(({ ctx, bus, silkNoise }) => {
      const now = ctx.currentTime;
      const duration = 0.455;

      // 1. Silky, airy reverse-like bandpass-swept shimmer (~450ms).
      const noiseSource = ctx.createBufferSource();
      noiseSource.buffer = silkNoise;

      const bandpass = ctx.createBiquadFilter();
      bandpass.type = "bandpass";
      bandpass.Q.setValueAtTime(3.1, now);
      bandpass.frequency.setValueAtTime(360, now);
      bandpass.frequency.exponentialRampToValueAtTime(1780, now + 0.36);
      bandpass.frequency.exponentialRampToValueAtTime(1320, now + duration);

      const silkLowpass = ctx.createBiquadFilter();
      silkLowpass.type = "lowpass";
      silkLowpass.frequency.setValueAtTime(3300, now);

      const shimmerGain = ctx.createGain();
      shimmerGain.gain.setValueAtTime(MIN_EXP_GAIN, now);
      shimmerGain.gain.exponentialRampToValueAtTime(0.14, now + 0.31);
      shimmerGain.gain.exponentialRampToValueAtTime(
        MIN_EXP_GAIN,
        now + duration - 0.01,
      );
      shimmerGain.gain.linearRampToValueAtTime(0, now + duration);

      noiseSource.connect(bandpass);
      bandpass.connect(silkLowpass);
      silkLowpass.connect(shimmerGain);
      shimmerGain.connect(bus);

      const maxOffset = Math.max(0, silkNoise.duration - duration - 0.02);
      noiseSource.start(now, Math.random() * maxOffset, duration + 0.015);
      noiseSource.onended = () => {
        safeDisconnect([noiseSource, bandpass, silkLowpass, shimmerGain]);
      };

      // 2. Reverse glass fifth sheen gliding gently into focus.
      const sheenFreqs: readonly [number, number][] = [
        [428, 440], // -> A4
        [642, 659.25], // -> E5
      ];
      for (const [startFreq, endFreq] of sheenFreqs) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(startFreq, now);
        osc.frequency.exponentialRampToValueAtTime(endFreq, now + 0.37);

        gain.gain.setValueAtTime(MIN_EXP_GAIN, now);
        gain.gain.exponentialRampToValueAtTime(0.075, now + 0.32);
        gain.gain.exponentialRampToValueAtTime(
          MIN_EXP_GAIN,
          now + duration - 0.008,
        );
        gain.gain.linearRampToValueAtTime(0, now + duration);

        osc.connect(gain);
        gain.connect(bus);
        osc.start(now);
        osc.stop(now + duration + 0.01);
        osc.onended = () => {
          safeDisconnect([osc, gain]);
        };
      }

      // 3. Soft sub-bass optical pullback glide (~450ms).
      const subOsc = ctx.createOscillator();
      const subGain = ctx.createGain();
      subOsc.type = "sine";
      subOsc.frequency.setValueAtTime(138, now);
      subOsc.frequency.exponentialRampToValueAtTime(73.42, now + 0.43);

      subGain.gain.setValueAtTime(MIN_EXP_GAIN, now);
      subGain.gain.linearRampToValueAtTime(0.22, now + 0.095);
      subGain.gain.exponentialRampToValueAtTime(
        MIN_EXP_GAIN,
        now + duration - 0.01,
      );
      subGain.gain.linearRampToValueAtTime(0, now + duration);

      subOsc.connect(subGain);
      subGain.connect(bus);
      subOsc.start(now);
      subOsc.stop(now + duration + 0.01);
      subOsc.onended = () => {
        safeDisconnect([subOsc, subGain]);
      };
    });
  }

  public playStageReveal(): void {
    this.runWhenUnlocked(({ ctx, bus }) => {
      const now = ctx.currentTime;
      const totalDuration = 0.72;

      // Shared gentle lowpass envelope over ~700ms for a cohesive studio synth bloom.
      const chordFilter = ctx.createBiquadFilter();
      chordFilter.type = "lowpass";
      chordFilter.Q.setValueAtTime(0.85, now);
      chordFilter.frequency.setValueAtTime(420, now);
      chordFilter.frequency.exponentialRampToValueAtTime(2650, now + 0.21);
      chordFilter.frequency.exponentialRampToValueAtTime(
        680,
        now + totalDuration,
      );
      chordFilter.connect(bus);

      // Warm Apple-inspired Dmaj9 voicing: detuned root + fifth + major-3rd + major-9th shimmer.
      const voices: readonly {
        freq: number;
        detune: number;
        type: OscillatorType;
        delay: number;
        attack: number;
        duration: number;
        peak: number;
      }[] = [
        { freq: 146.83, detune: 0, type: "sine", delay: 0, attack: 0.055, duration: 0.68, peak: 0.16 }, // D3 warm foundation
        { freq: 293.66, detune: -4, type: "triangle", delay: 0, attack: 0.05, duration: 0.7, peak: 0.125 }, // D4
        { freq: 293.66, detune: 4, type: "sine", delay: 0.008, attack: 0.055, duration: 0.7, peak: 0.11 }, // D4 chorus
        { freq: 440.0, detune: 3, type: "triangle", delay: 0.016, attack: 0.06, duration: 0.7, peak: 0.12 }, // A4 fifth
        { freq: 369.99, detune: -3, type: "sine", delay: 0.022, attack: 0.065, duration: 0.66, peak: 0.085 }, // F#4 soft 3rd
        { freq: 554.37, detune: 2, type: "sine", delay: 0.032, attack: 0.07, duration: 0.65, peak: 0.068 }, // C#5 maj7 glass
        { freq: 659.25, detune: -3, type: "sine", delay: 0.028, attack: 0.065, duration: 0.69, peak: 0.105 }, // E5 maj9 shimmer
        { freq: 659.25, detune: 5, type: "triangle", delay: 0.036, attack: 0.075, duration: 0.66, peak: 0.065 }, // E5 warm air
      ];

      let remainingVoices = voices.length;
      for (const v of voices) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const t0 = now + v.delay;
        const tEnd = t0 + v.duration;

        osc.type = v.type;
        osc.frequency.setValueAtTime(v.freq, t0);
        osc.detune.setValueAtTime(v.detune, t0);

        if (t0 > now) {
          gain.gain.setValueAtTime(0, now);
        }
        gain.gain.setValueAtTime(MIN_EXP_GAIN, t0);
        gain.gain.linearRampToValueAtTime(v.peak, t0 + v.attack);
        gain.gain.exponentialRampToValueAtTime(MIN_EXP_GAIN, tEnd - 0.012);
        gain.gain.linearRampToValueAtTime(0, tEnd);

        osc.connect(gain);
        gain.connect(chordFilter);
        osc.start(t0);
        osc.stop(tEnd + 0.01);
        osc.onended = () => {
          safeDisconnect([osc, gain]);
          remainingVoices -= 1;
          if (remainingVoices <= 0) {
            safeDisconnect([chordFilter]);
          }
        };
      }
    });
  }

  public playCtaAppear(): void {
    this.runWhenUnlocked(({ ctx, bus }) => {
      const now = ctx.currentTime;

      // Subtle magnetic lock-in micro-snap at t=0.
      this.triggerPitchDropBody(ctx, bus, {
        startTime: now,
        duration: 0.018,
        type: "sine",
        startFreq: 250,
        endFreq: 148,
        peakGain: 0.09,
      });

      // Note 1: crystalline A5 glass ping.
      this.triggerWarmTone(ctx, bus, {
        startTime: now,
        attack: 0.004,
        duration: 0.145,
        type: "sine",
        freq: 880,
        peakGain: 0.13,
      });
      this.triggerWarmTone(ctx, bus, {
        startTime: now,
        attack: 0.003,
        duration: 0.055,
        type: "sine",
        freq: 1760,
        peakGain: 0.026,
      });

      // Note 2 (~66ms later): resolving D6 crystalline lock-in (~260ms total window).
      this.triggerWarmTone(ctx, bus, {
        startTime: now + 0.066,
        attack: 0.005,
        duration: 0.195,
        type: "sine",
        freq: 1174.66,
        peakGain: 0.16,
      });
      this.triggerWarmTone(ctx, bus, {
        startTime: now + 0.066,
        attack: 0.006,
        duration: 0.16,
        type: "triangle",
        freq: 587.33,
        lowpassFreq: 2600,
        peakGain: 0.065,
      });
    });
  }

  public playInputTick(): void {
    this.runWhenUnlocked(({ ctx, bus, crispNoise }) => {
      const now = ctx.currentTime;
      if (now - this.lastInputTickTime < INPUT_TICK_MIN_INTERVAL_S) {
        return;
      }
      this.lastInputTickTime = now;

      const jitter = randomFactor(0.045);

      // Crisp, refined tactile key-press tick.
      this.triggerFilteredClick(ctx, bus, crispNoise, {
        startTime: now,
        duration: 0.011,
        bandpassFreq: 1850 * jitter,
        bandpassQ: 1.9,
        lowpassFreq: 3000,
        peakGain: 0.065,
      });

      this.triggerPitchDropBody(ctx, bus, {
        startTime: now,
        duration: 0.016,
        type: "sine",
        startFreq: 575 * jitter,
        endFreq: 350 * jitter,
        peakGain: 0.08,
      });
    });
  }

  public playPostSuccess(): void {
    this.runWhenUnlocked(({ ctx, bus }) => {
      const now = ctx.currentTime;

      // Step 1: Clean open fifth dyad (A4 + E5).
      this.triggerWarmTone(ctx, bus, {
        startTime: now,
        attack: 0.006,
        duration: 0.19,
        type: "sine",
        freq: 440,
        peakGain: 0.14,
      });
      this.triggerWarmTone(ctx, bus, {
        startTime: now,
        attack: 0.006,
        duration: 0.18,
        type: "triangle",
        freq: 659.25,
        lowpassFreq: 2700,
        peakGain: 0.11,
      });

      // Step 2 (+92ms): Uplifting harmonic resolution (D5 + F#5 + A5).
      const stepTwo = now + 0.092;
      this.triggerWarmTone(ctx, bus, {
        startTime: stepTwo,
        attack: 0.007,
        duration: 0.31,
        type: "sine",
        freq: 587.33,
        peakGain: 0.16,
      });
      this.triggerWarmTone(ctx, bus, {
        startTime: stepTwo + 0.004,
        attack: 0.008,
        duration: 0.28,
        type: "sine",
        freq: 739.99,
        peakGain: 0.11,
      });
      this.triggerWarmTone(ctx, bus, {
        startTime: stepTwo + 0.006,
        attack: 0.008,
        duration: 0.32,
        type: "triangle",
        freq: 880,
        lowpassFreq: 3200,
        peakGain: 0.125,
      });
    });
  }

  public playMaskDrop(): void {
    this.runWhenUnlocked(({ ctx, bus, silkNoise }) => {
      const now = ctx.currentTime;
      const duration = 0.52;

      // 1. Tactile latch release snap at t=0 so the click feels immediate.
      this.triggerPitchDropBody(ctx, bus, {
        startTime: now,
        duration: 0.024,
        type: "sine",
        startFreq: 510,
        endFreq: 210,
        peakGain: 0.1,
      });

      // 2. Downward-to-open cinematic silk whoosh (~520ms).
      const whooshSource = ctx.createBufferSource();
      whooshSource.buffer = silkNoise;

      const whooshBand = ctx.createBiquadFilter();
      whooshBand.type = "bandpass";
      whooshBand.Q.setValueAtTime(1.85, now);
      // Sweeps downward with gravity, then opens upward as the Design page reveals.
      whooshBand.frequency.setValueAtTime(1320, now);
      whooshBand.frequency.exponentialRampToValueAtTime(490, now + 0.19);
      whooshBand.frequency.exponentialRampToValueAtTime(1620, now + 0.48);

      const whooshLowpass = ctx.createBiquadFilter();
      whooshLowpass.type = "lowpass";
      whooshLowpass.frequency.setValueAtTime(3300, now);

      const whooshGain = ctx.createGain();
      whooshGain.gain.setValueAtTime(MIN_EXP_GAIN, now);
      whooshGain.gain.linearRampToValueAtTime(0.18, now + 0.14);
      whooshGain.gain.exponentialRampToValueAtTime(
        MIN_EXP_GAIN,
        now + duration - 0.012,
      );
      whooshGain.gain.linearRampToValueAtTime(0, now + duration);

      whooshSource.connect(whooshBand);
      whooshBand.connect(whooshLowpass);
      whooshLowpass.connect(whooshGain);
      whooshGain.connect(bus);

      const maxOffset = Math.max(0, silkNoise.duration - duration - 0.02);
      whooshSource.start(now, Math.random() * maxOffset, duration + 0.015);
      whooshSource.onended = () => {
        safeDisconnect([whooshSource, whooshBand, whooshLowpass, whooshGain]);
      };

      // 3. Warm sub-release (~520ms) providing smooth physical curtain weight.
      const subOsc = ctx.createOscillator();
      const subGain = ctx.createGain();
      subOsc.type = "sine";
      subOsc.frequency.setValueAtTime(146.83, now);
      subOsc.frequency.exponentialRampToValueAtTime(65.41, now + 0.46);

      subGain.gain.setValueAtTime(MIN_EXP_GAIN, now);
      subGain.gain.linearRampToValueAtTime(0.24, now + 0.022);
      subGain.gain.exponentialRampToValueAtTime(
        MIN_EXP_GAIN,
        now + duration - 0.012,
      );
      subGain.gain.linearRampToValueAtTime(0, now + duration);

      subOsc.connect(subGain);
      subGain.connect(bus);
      subOsc.start(now);
      subOsc.stop(now + duration + 0.01);
      subOsc.onended = () => {
        safeDisconnect([subOsc, subGain]);
      };

      // 4. Open-horizon fifth air breath as the underlying page opens.
      this.triggerWarmTone(ctx, bus, {
        startTime: now + 0.075,
        attack: 0.085,
        duration: 0.43,
        type: "sine",
        freq: 293.66,
        peakGain: 0.065,
      });
      this.triggerWarmTone(ctx, bus, {
        startTime: now + 0.095,
        attack: 0.095,
        duration: 0.41,
        type: "sine",
        freq: 440,
        peakGain: 0.065,
      });
    });
  }

  public dispose(): void {
    this.removeGestureListeners();
    this.listeners.clear();
    this.currentTurnUnlock = null;
    this.gestureTurnActive = false;
    this.silentPulseActive = false;

    const cancels = Array.from(this.pendingUnlockCancels);
    this.pendingUnlockCancels.clear();
    for (const cancel of cancels) {
      cancel();
    }

    const ctx = this.ctx;
    const nodesToDisconnect: AudioNode[] = [];
    if (this.busInput) nodesToDisconnect.push(this.busInput);
    if (this.compressor) nodesToDisconnect.push(this.compressor);
    if (this.masterGain) nodesToDisconnect.push(this.masterGain);

    this.ctx = null;
    this.busInput = null;
    this.compressor = null;
    this.masterGain = null;
    this.crispNoise = null;
    this.silkNoise = null;
    this.unlocked = false;
    this.snapshot = createFrozenState(this.muted, false, this.supported);

    if (ctx) {
      if (typeof ctx.removeEventListener === "function") {
        ctx.removeEventListener("statechange", this.handleContextStateChange);
      }
      if (ctx.state !== "closed") {
        void ctx.close().catch(() => {
          // Ignore close errors on already-closing contexts.
        });
      }
    }

    safeDisconnect(nodesToDisconnect);
  }

  private triggerFilteredClick(
    ctx: AudioContext,
    destination: AudioNode,
    noiseBuffer: AudioBuffer,
    options: {
      startTime: number;
      duration: number;
      bandpassFreq: number;
      bandpassQ: number;
      lowpassFreq: number;
      peakGain: number;
    },
  ): void {
    const {
      startTime,
      duration,
      bandpassFreq,
      bandpassQ,
      lowpassFreq,
      peakGain,
    } = options;

    const source = ctx.createBufferSource();
    source.buffer = noiseBuffer;

    const bandpass = ctx.createBiquadFilter();
    bandpass.type = "bandpass";
    bandpass.frequency.setValueAtTime(bandpassFreq, startTime);
    bandpass.Q.setValueAtTime(bandpassQ, startTime);

    const lowpass = ctx.createBiquadFilter();
    lowpass.type = "lowpass";
    lowpass.frequency.setValueAtTime(lowpassFreq, startTime);

    const gain = ctx.createGain();
    const endTime = startTime + duration;
    gain.gain.setValueAtTime(MIN_EXP_GAIN, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + 0.0014);
    gain.gain.exponentialRampToValueAtTime(MIN_EXP_GAIN, endTime - 0.001);
    gain.gain.linearRampToValueAtTime(0, endTime);

    source.connect(bandpass);
    bandpass.connect(lowpass);
    lowpass.connect(gain);
    gain.connect(destination);

    const maxOffset = Math.max(0, noiseBuffer.duration - duration - 0.01);
    source.start(startTime, Math.random() * maxOffset, duration + 0.004);
    source.onended = () => {
      safeDisconnect([source, bandpass, lowpass, gain]);
    };
  }

  private triggerPitchDropBody(
    ctx: AudioContext,
    destination: AudioNode,
    options: {
      startTime: number;
      duration: number;
      type: OscillatorType;
      startFreq: number;
      endFreq: number;
      lowpassFreq?: number;
      peakGain: number;
    },
  ): void {
    const {
      startTime,
      duration,
      type,
      startFreq,
      endFreq,
      lowpassFreq,
      peakGain,
    } = options;

    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, startTime);
    osc.frequency.exponentialRampToValueAtTime(endFreq, startTime + duration);

    const gain = ctx.createGain();
    const endTime = startTime + duration;
    gain.gain.setValueAtTime(MIN_EXP_GAIN, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + 0.0016);
    gain.gain.exponentialRampToValueAtTime(MIN_EXP_GAIN, endTime - 0.0015);
    gain.gain.linearRampToValueAtTime(0, endTime);

    const cleanupNodes: AudioNode[] = [osc, gain];

    if (lowpassFreq !== undefined) {
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(lowpassFreq, startTime);
      osc.connect(filter);
      filter.connect(gain);
      cleanupNodes.push(filter);
    } else {
      osc.connect(gain);
    }

    gain.connect(destination);
    osc.start(startTime);
    osc.stop(endTime + 0.004);
    osc.onended = () => {
      safeDisconnect(cleanupNodes);
    };
  }

  private triggerWarmTone(
    ctx: AudioContext,
    destination: AudioNode,
    options: {
      startTime: number;
      attack: number;
      duration: number;
      type: OscillatorType;
      freq: number;
      lowpassFreq?: number;
      peakGain: number;
    },
  ): void {
    const {
      startTime,
      attack,
      duration,
      type,
      freq,
      lowpassFreq,
      peakGain,
    } = options;

    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);

    const gain = ctx.createGain();
    const endTime = startTime + duration;
    const clampedAttack = Math.min(attack, duration * 0.45);

    if (startTime > ctx.currentTime) {
      gain.gain.setValueAtTime(0, ctx.currentTime);
    }
    gain.gain.setValueAtTime(MIN_EXP_GAIN, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + clampedAttack);
    gain.gain.exponentialRampToValueAtTime(MIN_EXP_GAIN, endTime - 0.008);
    gain.gain.linearRampToValueAtTime(0, endTime);

    const cleanupNodes: AudioNode[] = [osc, gain];

    if (lowpassFreq !== undefined) {
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(lowpassFreq, startTime);
      osc.connect(filter);
      filter.connect(gain);
      cleanupNodes.push(filter);
    } else {
      osc.connect(gain);
    }

    gain.connect(destination);
    osc.start(startTime);
    osc.stop(endTime + 0.008);
    osc.onended = () => {
      safeDisconnect(cleanupNodes);
    };
  }
}

let landingAudioSingleton: LandingAudioController | null = null;

export function getLandingAudio(): LandingAudioController {
  if (!landingAudioSingleton) {
    landingAudioSingleton = new ProceduralLandingAudio();
  }
  return landingAudioSingleton;
}
