import { rng } from './rng.ts';
import type { Tone } from './types.ts';

const SR = 44100;
const midi = (n: number): number => 440 * Math.pow(2, (n - 69) / 12);

interface Style { bpm: number; root: number; minor: boolean; kick: boolean; hat: boolean; pluck: boolean; pad: number; keyName: string }
const STYLES: Record<Tone, Style> = {
  rustig:   { bpm: 84,  root: 60, minor: false, kick: false, hat: false, pluck: false, pad: 0.55, keyName: 'C-groot' },
  energiek: { bpm: 112, root: 57, minor: true,  kick: true,  hat: true,  pluck: true,  pad: 0.32, keyName: 'A-klein' },
  speels:   { bpm: 100, root: 67, minor: false, kick: false, hat: true,  pluck: true,  pad: 0.4,  keyName: 'G-groot' },
};

export function styleFor(tone: Tone): { bpm: number; keyName: string } { return { bpm: STYLES[tone].bpm, keyName: STYLES[tone].keyName }; }

/**
 * Makes an original royalty-free backing track (pads, plucks, soft drums) of `seconds` seconds.
 * Nothing is sampled from existing music, so there are no music rights to clear.
 * Returns a 16-bit stereo WAV file as a Buffer.
 */
export function synthTrack(tone: Tone, seconds: number, seed: number): Buffer {
  const st = STYLES[tone];
  const r = rng(seed);
  const n = Math.floor(seconds * SR);
  const L = new Float32Array(n), R = new Float32Array(n);
  const beat = 60 / st.bpm;
  const scale = st.minor ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11];
  const degree = (d: number): number => st.root + scale[((d % 7) + 7) % 7] + 12 * Math.floor(d / 7);
  const prog = [0, 5, 3, 4].map(d => d % 7); // I vi IV V (or i VI iv v in minor)
  const bars = Math.ceil(seconds / (beat * 4));

  const add = (start: number, dur: number, f: number, amp: number, pan: number, kind: 'pad' | 'pluck' | 'kick' | 'hat'): void => {
    const i0 = Math.floor(start * SR), len = Math.floor(dur * SR);
    let ph = 0;
    for (let i = 0; i < len && i0 + i < n; i++) {
      const t = i / SR;
      let s: number, env: number;
      if (kind === 'pad') { env = Math.min(1, t / 0.25) * Math.min(1, (dur - t) / 0.35); s = Math.sin(2 * Math.PI * f * t) + 0.35 * Math.sin(2 * Math.PI * f * 2.003 * t); }
      else if (kind === 'pluck') { env = Math.exp(-t * 7); s = Math.sin(2 * Math.PI * f * t) + 0.5 * Math.sin(2 * Math.PI * f * 2 * t) * Math.exp(-t * 12); }
      else if (kind === 'kick') { env = Math.exp(-t * 14); ph += 2 * Math.PI * (45 + 90 * Math.exp(-t * 25)) / SR; s = Math.sin(ph); }
      else { env = Math.exp(-t * 60); s = r.next() * 2 - 1; }
      const v = s * env * amp;
      L[i0 + i] += v * (1 - pan) * 0.5 + v * 0.5; R[i0 + i] += v * (1 + pan) * 0.5 + v * 0.5;
    }
  };

  for (let bar = 0; bar < bars; bar++) {
    const root = prog[bar % 4];
    const t0 = bar * beat * 4;
    for (const off of [0, 2, 4]) add(t0, beat * 4, midi(degree(root + off) - 12), st.pad * 0.22, off === 2 ? -0.3 : 0.3, 'pad');
    for (let step = 0; step < 8; step++) {
      const t = t0 + step * beat / 2;
      if (st.pluck) {
        const d = root + [0, 2, 4, 7, 4, 2, 4, 2][step] + (r.next() < 0.2 ? 2 : 0);
        add(t, beat * 1.5, midi(degree(d)), 0.13, step % 2 ? 0.4 : -0.4, 'pluck');
      } else if (step % 2 === 0) add(t, beat * 2, midi(degree(root + [0, 2, 4, 2][step / 2])), 0.1, 0, 'pluck');
      if (st.hat && step % 2 === 1) add(t, 0.06, 0, 0.05, 0.2, 'hat');
    }
    if (st.kick) for (let b = 0; b < 4; b++) add(t0 + b * beat, 0.3, 0, 0.5, 0, 'kick');
  }

  const out = Buffer.alloc(44 + n * 4);
  out.write('RIFF', 0); out.writeUInt32LE(36 + n * 4, 4); out.write('WAVEfmt ', 8);
  out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(2, 22); out.writeUInt32LE(SR, 24);
  out.writeUInt32LE(SR * 4, 28); out.writeUInt16LE(4, 32); out.writeUInt16LE(16, 34); out.write('data', 36); out.writeUInt32LE(n * 4, 40);
  const fadeIn = 0.4 * SR, fadeOut = 1.6 * SR;
  for (let i = 0; i < n; i++) {
    const g = Math.min(1, i / fadeIn) * Math.min(1, (n - i) / fadeOut) * 0.9;
    out.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(Math.tanh(L[i] * 1.4) * g * 32767))), 44 + i * 4);
    out.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(Math.tanh(R[i] * 1.4) * g * 32767))), 46 + i * 4);
  }
  return out;
}
