/**
 * Tile "click" sounds, synthesised with the Web Audio API: no audio files to load or license, and a
 * little random pitch variation on every play so repeated moves don't sound robotic.
 *
 * Each preset layers short noise bursts (the contact) with quickly decaying tones (the body of the
 * piece or the board). Browsers only allow audio after a user gesture; the first tap unlocks it.
 */

export type SoundName = 'stone' | 'wood' | 'felt' | 'snap' | 'marble';

export const SOUNDS: Record<SoundName, { label: string; description: string }> = {
  stone: { label: 'Go stone', description: 'A crisp, bright clack, like a slate stone on a wooden board.' },
  wood: { label: 'Wood block', description: 'A warm, hollow knock with a short woody body.' },
  felt: { label: 'Felt tap', description: 'A soft, muted thud, like a piece set down on a cloth board.' },
  snap: { label: 'Snap in', description: 'Two quick clicks, like a piece snapping into its slot.' },
  marble: { label: 'Marble', description: 'A glassy little ring, like a marble dropping into a hole.' },
};

let ctx: AudioContext | undefined;
let noise: AudioBuffer | undefined;

const stateListeners = new Set<() => void>();

function audio(): AudioContext | undefined {
  if (typeof window === 'undefined' || !('AudioContext' in window)) return undefined;
  if (!ctx) {
    ctx = new AudioContext();
    ctx.addEventListener('statechange', () => {
      for (const l of stateListeners) l();
    });
  }
  if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
  return ctx;
}

/** True once the browser lets this page play sound (after the first user interaction). */
export const audioUnlocked = (): boolean => ctx?.state === 'running';

/** Calls back when audio becomes (un)available; returns an unsubscribe function. */
export function onAudioStateChange(callback: () => void): () => void {
  stateListeners.add(callback);
  return () => stateListeners.delete(callback);
}

/**
 * Browsers only allow sound after the user has interacted with the page. Start the audio engine on
 * the first interaction anywhere (even "New game" on the home page counts, since the game page is
 * in the same document), so that an opponent's move can be heard later, even from another tab.
 */
export function installAudioUnlock(): void {
  if (typeof window === 'undefined') return;
  const unlock = () => {
    const c = audio();
    if (c?.state === 'running') {
      for (const type of ['pointerdown', 'keydown', 'touchend'] as const)
        window.removeEventListener(type, unlock, true);
    }
  };
  for (const type of ['pointerdown', 'keydown', 'touchend'] as const) window.addEventListener(type, unlock, true);
}

function noiseBuffer(c: AudioContext): AudioBuffer {
  if (!noise) {
    noise = c.createBuffer(1, Math.ceil(c.sampleRate * 0.2), c.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  return noise;
}

/** A filtered noise burst: the "contact" part of a click. */
function burst(
  c: AudioContext,
  out: AudioNode,
  t: number,
  o: { dur: number; type: BiquadFilterType; freq: number; q?: number; gain: number }
) {
  const src = c.createBufferSource();
  src.buffer = noiseBuffer(c);
  const filter = c.createBiquadFilter();
  filter.type = o.type;
  filter.frequency.value = o.freq;
  filter.Q.value = o.q ?? 1;
  const g = c.createGain();
  g.gain.setValueAtTime(o.gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
  src.connect(filter).connect(g).connect(out);
  src.start(t, Math.random() * 0.1);
  src.stop(t + o.dur + 0.02);
}

/** A decaying tone, optionally sliding in pitch: the "body" of the piece or board. */
function tone(
  c: AudioContext,
  out: AudioNode,
  t: number,
  o: { freq: number; to?: number; dur: number; gain: number; type?: OscillatorType }
) {
  const osc = c.createOscillator();
  osc.type = o.type ?? 'sine';
  osc.frequency.setValueAtTime(o.freq, t);
  if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t + o.dur);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(o.gain, t + 0.002);
  g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
  osc.connect(g).connect(out);
  osc.start(t);
  osc.stop(t + o.dur + 0.02);
}

const PRESETS: Record<SoundName, (c: AudioContext, out: AudioNode, t: number, pitch: number) => void> = {
  stone: (c, out, t, p) => {
    burst(c, out, t, { dur: 0.018, type: 'bandpass', freq: 3600 * p, q: 9, gain: 1.4 });
    tone(c, out, t, { freq: 1900 * p, dur: 0.05, gain: 0.12, type: 'triangle' });
    tone(c, out, t, { freq: 140 * p, to: 90 * p, dur: 0.07, gain: 0.35 });
  },
  wood: (c, out, t, p) => {
    burst(c, out, t, { dur: 0.03, type: 'bandpass', freq: 1500 * p, q: 4, gain: 0.9 });
    tone(c, out, t, { freq: 420 * p, to: 330 * p, dur: 0.09, gain: 0.35, type: 'triangle' });
    tone(c, out, t, { freq: 190 * p, to: 140 * p, dur: 0.11, gain: 0.3 });
  },
  felt: (c, out, t, p) => {
    burst(c, out, t, { dur: 0.04, type: 'lowpass', freq: 900 * p, gain: 0.9 });
    tone(c, out, t, { freq: 120 * p, to: 70 * p, dur: 0.08, gain: 0.55 });
  },
  // The game's sound. Pitched lower than a plastic tick, with a little body, so it reads as a piece
  // meeting a board.
  snap: (c, out, t, p) => {
    burst(c, out, t, { dur: 0.012, type: 'bandpass', freq: 1700 * p, q: 2.5, gain: 1.2 });
    burst(c, out, t + 0.024, { dur: 0.01, type: 'bandpass', freq: 2200 * p, q: 2.5, gain: 0.7 });
    tone(c, out, t + 0.024, { freq: 1500 * p, dur: 0.035, gain: 0.05, type: 'square' });
    tone(c, out, t, { freq: 210 * p, to: 150 * p, dur: 0.05, gain: 0.22 });
  },
  marble: (c, out, t, p) => {
    burst(c, out, t, { dur: 0.006, type: 'highpass', freq: 5000 * p, gain: 0.6 });
    tone(c, out, t, { freq: 1250 * p, to: 1180 * p, dur: 0.16, gain: 0.25 });
    tone(c, out, t, { freq: 3150 * p, dur: 0.05, gain: 0.08 });
  },
};

/**
 * Plays a click. `volume` 0–1; `tune` scales the pitch (1 = as designed); each play also varies pitch by
 * up to ±3%. Never throws.
 */
export function playClick(name: SoundName, volume = 1, tune = 1): void {
  try {
    const c = audio();
    if (!c) return;
    const out = c.createGain();
    out.gain.value = Math.max(0, Math.min(1, volume)) * 0.8;
    out.connect(c.destination);
    PRESETS[name](c, out, c.currentTime + 0.005, tune * (0.97 + Math.random() * 0.06));
  } catch {
    // Audio is a nicety: never let it break a move.
  }
}

// ---------- in-game preference ----------

/** The game's tile sound (chosen from the presets above). */
export const GAME_SOUND: SoundName = 'snap';

const MUTE_KEY = 'hexaflex:sound';

export function isMuted(): boolean {
  try {
    return localStorage.getItem(MUTE_KEY) === 'off';
  } catch {
    return false;
  }
}

export function setMuted(muted: boolean): void {
  try {
    localStorage.setItem(MUTE_KEY, muted ? 'off' : 'on');
  } catch {
    // Storage blocked: the choice lasts for this page view only.
  }
}

/**
 * The game's tile click, unless muted. Opponents' moves play at nearly full volume too, so you hear
 * them when you're on another tab (desktop browsers keep playing audio for background tabs).
 */
export function playTile({ own }: { own: boolean }): void {
  if (!isMuted()) playClick(GAME_SOUND, own ? 0.9 : 0.8);
}
