// Sonidos de reacción para The Wild Times (Web Audio, sin archivos).
// Se crean dentro del gesto del usuario para que el navegador los permita.

type ToneOptions = {
  start: number;
  duration: number;
  gain: number;
  endFrequency?: number;
  type?: OscillatorType;
};

let audioContext: AudioContext | null = null;

function getContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor = window.AudioContext || (window as any).webkitAudioContext;
  if (!Ctor) return null;
  if (!audioContext) audioContext = new Ctor();
  if (audioContext.state === 'suspended') {
    void audioContext.resume();
  }
  return audioContext;
}

function tone(ctx: AudioContext, frequency: number, options: ToneOptions): void {
  const { start, duration, gain, endFrequency, type = 'sine' } = options;
  const oscillator = ctx.createOscillator();
  const envelope = ctx.createGain();

  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, start);
  if (endFrequency) {
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(1, endFrequency), start + duration);
  }

  envelope.gain.setValueAtTime(0.0001, start);
  envelope.gain.exponentialRampToValueAtTime(gain, start + 0.012);
  envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration);

  oscillator.connect(envelope);
  envelope.connect(ctx.destination);
  oscillator.start(start);
  oscillator.stop(start + duration + 0.03);
}

export type UiSound =
  | 'tap'
  | 'nav'
  | 'toggle'
  | 'share'
  | 'success'
  | 'error'
  | 'pop'
  | 'message'
  | 'whoosh';

function soundsEnabled(): boolean {
  try {
    if (window.localStorage.getItem('wg-ui-sounds') === 'off') return false;
    if (window.localStorage.getItem('wg-reaction-sounds') === 'off') return false;
  } catch {
    /* noop */
  }
  return true;
}

export function playUiSound(name: UiSound): void {
  if (typeof window === 'undefined') return;
  if (!soundsEnabled()) return;

  const ctx = getContext();
  if (!ctx) return;
  const now = ctx.currentTime + 0.005;

  switch (name) {
    case 'nav':
      tone(ctx, 520, { start: now, duration: 0.1, gain: 0.05, endFrequency: 820 });
      break;
    case 'share':
      tone(ctx, 880, { start: now, duration: 0.07, gain: 0.06 });
      tone(ctx, 1318.5, { start: now + 0.06, duration: 0.1, gain: 0.05 });
      break;
    case 'success':
      tone(ctx, 659.25, { start: now, duration: 0.09, gain: 0.07 });
      tone(ctx, 987.77, { start: now + 0.08, duration: 0.14, gain: 0.06 });
      break;
    case 'error':
      tone(ctx, 220, { start: now, duration: 0.18, gain: 0.06, endFrequency: 150, type: 'triangle' });
      break;
    case 'toggle':
      tone(ctx, 760, { start: now, duration: 0.035, gain: 0.05, type: 'square' });
      break;
    case 'pop':
      tone(ctx, 380, { start: now, duration: 0.08, gain: 0.07, endFrequency: 640 });
      break;
    case 'message':
      tone(ctx, 620, { start: now, duration: 0.07, gain: 0.06, endFrequency: 880 });
      break;
    case 'whoosh':
      tone(ctx, 900, { start: now, duration: 0.16, gain: 0.04, endFrequency: 300, type: 'triangle' });
      break;
    default: // tap
      tone(ctx, 900, { start: now, duration: 0.03, gain: 0.045 });
      break;
  }
}

export function playReactionSound(type: string): void {
  if (typeof window === 'undefined') return;
  if (!soundsEnabled()) return;

  const ctx = getContext();
  if (!ctx) return;
  const now = ctx.currentTime + 0.01;

  switch (type) {
    case 'love':
      tone(ctx, 523.25, { start: now, duration: 0.13, gain: 0.16 });
      tone(ctx, 783.99, { start: now + 0.09, duration: 0.18, gain: 0.13 });
      break;

    case 'haha':
      tone(ctx, 659.25, { start: now, duration: 0.05, gain: 0.1, type: 'square' });
      tone(ctx, 880, { start: now + 0.07, duration: 0.05, gain: 0.09, type: 'square' });
      tone(ctx, 659.25, { start: now + 0.14, duration: 0.05, gain: 0.1, type: 'square' });
      break;

    case 'sad':
      tone(ctx, 392, { start: now, duration: 0.38, gain: 0.13, endFrequency: 220, type: 'triangle' });
      break;

    case 'angry':
      tone(ctx, 150, { start: now, duration: 0.24, gain: 0.11, endFrequency: 90, type: 'sawtooth' });
      break;

    case 'remove':
      tone(ctx, 460, { start: now, duration: 0.12, gain: 0.09, endFrequency: 260 });
      break;

    default: // like
      tone(ctx, 440, { start: now, duration: 0.12, gain: 0.15, endFrequency: 660 });
      break;
  }
}
