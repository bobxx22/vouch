import { getPrefs } from "./prefs";

/**
 * Sounds of the auction wheel.
 *
 * They are synthesised with Web Audio: nothing to download, nothing to license, and the
 * timing is exact, which matters for a tick that has to land on the frame a slice passes the
 * pointer. Every function is a no-op while sound is switched off in Settings, and stays silent
 * until the page has been clicked or tapped once (browsers require that).
 *
 * This is also the seam for recorded or generated audio later: the wheel only ever calls
 * `tick`, `land` and `win`.
 */

type Tone = {
  type: OscillatorType;
  /** Start and end pitch, Hz. */
  from: number;
  to: number;
  /** Seconds. */
  duration: number;
  /** Peak loudness, 0..1. */
  gain: number;
  /** Seconds from now. */
  delay?: number;
};

let context: AudioContext | undefined;

function audio(): AudioContext | undefined {
  if (typeof window === "undefined" || getPrefs().sound !== "on") return undefined;
  try {
    context ??= new AudioContext();
    if (context.state === "suspended") void context.resume().catch(() => undefined);
    // A suspended context has a frozen clock: anything scheduled now would pile up and play
    // all at once when it wakes. Skip instead.
    return context.state === "running" ? context : undefined;
  } catch {
    return undefined;
  }
}

function play(tone: Tone): void {
  const ctx = audio();
  if (!ctx) return;
  const start = ctx.currentTime + (tone.delay ?? 0);
  const end = start + tone.duration;
  const oscillator = ctx.createOscillator();
  const envelope = ctx.createGain();
  oscillator.type = tone.type;
  oscillator.frequency.setValueAtTime(tone.from, start);
  oscillator.frequency.exponentialRampToValueAtTime(tone.to, end);
  // A few milliseconds of attack and a decay to silence: no clicks at either end.
  envelope.gain.setValueAtTime(0.0001, start);
  envelope.gain.exponentialRampToValueAtTime(tone.gain, start + 0.004);
  envelope.gain.exponentialRampToValueAtTime(0.0001, end);
  oscillator.connect(envelope).connect(ctx.destination);
  oscillator.start(start);
  oscillator.stop(end + 0.02);
}

export const wheelSound = {
  /** Wakes the audio clock. Call from a click or a tap, before the first spin. */
  unlock(): void {
    audio();
  },
  /** A slice edge passes under the pointer. */
  tick(): void {
    play({ type: "triangle", from: 1900, to: 1100, duration: 0.035, gain: 0.07 });
  },
  /** The wheel stops on an option. */
  land(): void {
    play({ type: "sine", from: 230, to: 105, duration: 0.24, gain: 0.24 });
  },
  /** The last option standing: a short rising chord. */
  win(): void {
    [523.25, 659.25, 783.99, 1046.5].forEach((pitch, step) =>
      play({ type: "triangle", from: pitch, to: pitch, duration: 0.55, gain: 0.11, delay: step * 0.085 }),
    );
  },
};
