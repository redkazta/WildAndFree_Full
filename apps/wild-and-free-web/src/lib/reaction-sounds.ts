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

export function playReactionSound(type: string): void {
  if (typeof window === 'undefined') return;
  try {
    if (window.localStorage.getItem('wg-reaction-sounds') === 'off') return;
  } catch {
    /* noop */
  }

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
