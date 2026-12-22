/**
 * Lightweight zero-dependency Web Audio API engine for Pixel Room Sanctuary.
 * Provides a cozy GBA / lo-fi pentatonic chiptune ambient loop and classic
 * Pokémon-style UI & movement SFX. Never auto-plays before a user gesture.
 */

let ctx: AudioContext | null = null;
let masterGain: GainNode | null = null;
let musicGain: GainNode | null = null;
let sfxGain: GainNode | null = null;
let musicFilter: BiquadFilterNode | null = null;

let enabled = false;
let userUnlocked = false;
let loopTimer: number | null = null;
let stepIndex = 0;

// Cozy GBA town progression in C major pentatonic (Hz)
// 4-bar gentle chord progression: Cmaj9 -> Fmaj7 -> Am7 -> G6
interface ChordStep {
  bass: number;
  arp: number[];
  melody?: number;
}

const PROGRESSION: ChordStep[] = [
  // Bar 1: Cmaj9
  { bass: 130.81, arp: [261.63, 329.63, 392.0, 493.88], melody: 659.25 },
  { bass: 130.81, arp: [329.63, 392.0, 523.25, 587.33], melody: 587.33 },
  // Bar 2: Fmaj7
  { bass: 174.61, arp: [261.63, 349.23, 440.0, 523.25], melody: 659.25 },
  { bass: 174.61, arp: [329.63, 440.0, 523.25, 659.25], melody: 783.99 },
  // Bar 3: Am7
  { bass: 220.0, arp: [261.63, 329.63, 392.0, 440.0], melody: 659.25 },
  { bass: 220.0, arp: [329.63, 392.0, 440.0, 523.25], melody: 523.25 },
  // Bar 4: G6
  { bass: 196.0, arp: [246.94, 293.66, 329.63, 392.0], melody: 587.33 },
  { bass: 196.0, arp: [293.66, 392.0, 440.0, 523.25] },
];

function getAudioContextConstructor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

function ensureContext(): AudioContext | null {
  if (ctx) return ctx;
  const Ctor = getAudioContextConstructor();
  if (!Ctor) return null;

  try {
    ctx = new Ctor();
    masterGain = ctx.createGain();
    masterGain.gain.value = enabled ? 0.55 : 0.0;
    masterGain.connect(ctx.destination);

    musicFilter = ctx.createBiquadFilter();
    musicFilter.type = 'lowpass';
    musicFilter.frequency.value = 1450;
    musicFilter.Q.value = 0.7;

    musicGain = ctx.createGain();
    musicGain.gain.value = 0.22;
    musicGain.connect(musicFilter);
    musicFilter.connect(masterGain);

    sfxGain = ctx.createGain();
    sfxGain.gain.value = 0.42;
    sfxGain.connect(masterGain);

    return ctx;
  } catch {
    return null;
  }
}

function scheduleTone(
  freq: number,
  startTime: number,
  duration: number,
  type: OscillatorType,
  peakGain: number,
  destination: AudioNode,
  attack = 0.015
): void {
  if (!ctx) return;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freq, startTime);

  gain.gain.setValueAtTime(0.0001, startTime);
  gain.gain.linearRampToValueAtTime(peakGain, startTime + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

  osc.connect(gain);
  gain.connect(destination);

  osc.start(startTime);
  osc.stop(startTime + duration + 0.03);
}

function playMusicBar(): void {
  if (!enabled || !userUnlocked || !ctx || !musicGain || ctx.state !== 'running') {
    return;
  }

  const chord = PROGRESSION[stepIndex % PROGRESSION.length];
  stepIndex += 1;

  const now = ctx.currentTime + 0.04;
  const eighth = 0.36; // Gentle cozy tempo (~83 BPM eighth notes)

  // Warm triangle bass note
  scheduleTone(chord.bass, now, eighth * 3.6, 'triangle', 0.28, musicGain, 0.04);

  // Soft pentatonic arpeggio
  chord.arp.forEach((freq, idx) => {
    const t = now + idx * eighth;
    scheduleTone(freq, t, eighth * 1.6, 'triangle', 0.14, musicGain!, 0.02);
  });

  // Delicate sine chime melody accent on beat 1 or 3
  if (chord.melody) {
    const melodyOffset = stepIndex % 2 === 1 ? 0 : eighth * 2;
    scheduleTone(chord.melody, now + melodyOffset, eighth * 2.1, 'sine', 0.11, musicGain, 0.03);
  }
}

function startAmbientLoop(): void {
  if (typeof window === 'undefined') return;
  if (loopTimer !== null) return;
  playMusicBar();
  loopTimer = window.setInterval(playMusicBar, 1440);
}

function stopAmbientLoop(): void {
  if (typeof window === 'undefined') return;
  if (loopTimer !== null) {
    window.clearInterval(loopTimer);
    loopTimer = null;
  }
}

/**
 * Call inside any click/keydown handler to safely unlock Web Audio after a user gesture.
 */
export function unlockAudio(): void {
  userUnlocked = true;
  if (!enabled) return;

  const audioCtx = ensureContext();
  if (!audioCtx) return;

  if (audioCtx.state === 'suspended') {
    void audioCtx.resume().then(() => {
      if (enabled) startAmbientLoop();
    });
  } else {
    startAmbientLoop();
  }
}

export function setAudioEnabled(nextEnabled: boolean): void {
  enabled = nextEnabled;

  if (!nextEnabled) {
    stopAmbientLoop();
    if (ctx && masterGain) {
      masterGain.gain.setTargetAtTime(0, ctx.currentTime, 0.06);
    }
    return;
  }

  if (userUnlocked) {
    const audioCtx = ensureContext();
    if (audioCtx && masterGain) {
      masterGain.gain.setTargetAtTime(0.55, audioCtx.currentTime, 0.08);
      if (audioCtx.state === 'suspended') {
        void audioCtx.resume().then(() => {
          if (enabled) startAmbientLoop();
        });
      } else {
        startAmbientLoop();
      }
    }
  }
}

export function getAudioEnabled(): boolean {
  return enabled;
}

function canPlaySfx(): boolean {
  if (!enabled) return false;
  userUnlocked = true;
  const audioCtx = ensureContext();
  if (!audioCtx || !sfxGain) return false;
  if (masterGain) {
    masterGain.gain.setTargetAtTime(0.55, audioCtx.currentTime, 0.02);
  }
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume().then(() => {
      if (enabled) startAmbientLoop();
    });
  } else if (loopTimer === null) {
    startAmbientLoop();
  }
  return true;
}

/** Classic crisp Pokémon Gen 3 dialogue/menu blip */
export function playBlip(): void {
  if (!canPlaySfx() || !ctx || !sfxGain) return;
  const t = ctx.currentTime;
  scheduleTone(784, t, 0.055, 'square', 0.12, sfxGain, 0.004);
}

/** Bright two-note GBA confirm chime */
export function playConfirm(): void {
  if (!canPlaySfx() || !ctx || !sfxGain) return;
  const t = ctx.currentTime;
  scheduleTone(659.25, t, 0.075, 'square', 0.13, sfxGain, 0.004);
  scheduleTone(987.77, t + 0.055, 0.11, 'triangle', 0.22, sfxGain, 0.005);
}

/** Gentle two-note cancel/back sound */
export function playCancel(): void {
  if (!canPlaySfx() || !ctx || !sfxGain) return;
  const t = ctx.currentTime;
  scheduleTone(523.25, t, 0.065, 'triangle', 0.16, sfxGain, 0.004);
  scheduleTone(392.0, t + 0.05, 0.09, 'triangle', 0.14, sfxGain, 0.004);
}

/** Subtle wooden-floor footstep tap */
export function playStep(): void {
  if (!canPlaySfx() || !ctx || !sfxGain) return;
  const t = ctx.currentTime;
  const jitter = 155 + Math.random() * 25;
  scheduleTone(jitter, t, 0.038, 'triangle', 0.085, sfxGain, 0.003);
}

/** Uplifting 3-note Pokémon quest / save success fanfare */
export function playSuccess(): void {
  if (!canPlaySfx() || !ctx || !sfxGain) return;
  const t = ctx.currentTime;
  scheduleTone(523.25, t, 0.09, 'triangle', 0.22, sfxGain, 0.005);
  scheduleTone(659.25, t + 0.08, 0.09, 'triangle', 0.22, sfxGain, 0.005);
  scheduleTone(783.99, t + 0.16, 0.12, 'triangle', 0.24, sfxGain, 0.005);
  scheduleTone(1046.5, t + 0.24, 0.26, 'sine', 0.24, sfxGain, 0.008);
}

export const sanctuaryAudio = {
  unlockAudio,
  setAudioEnabled,
  getAudioEnabled,
  playBlip,
  playConfirm,
  playCancel,
  playStep,
  playSuccess,
};
