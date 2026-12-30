let audioCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) audioCtx = new Ctx();
  return audioCtx;
}

export function playTone(
  freq: number,
  durationMs: number,
  type: OscillatorType = 'triangle',
  muted = false,
  gainVal = 0.08,
): void {
  if (muted) return;
  const ctx = getCtx();
  if (!ctx) return;
  try {
    if (ctx.state === 'suspended') void ctx.resume();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(gainVal, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + durationMs / 1000);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + durationMs / 1000);
  } catch {
    // ignore audio autoplay restrictions
  }
}

export const sfx = {
  tick: (muted: boolean) => playTone(620, 45, 'square', muted, 0.03),
  win: (muted: boolean) => {
    playTone(523, 110, 'triangle', muted, 0.09);
    setTimeout(() => playTone(659, 120, 'triangle', muted, 0.09), 90);
    setTimeout(() => playTone(784, 180, 'triangle', muted, 0.1), 180);
  },
  lose: (muted: boolean) => {
    playTone(210, 180, 'sawtooth', muted, 0.06);
    setTimeout(() => playTone(155, 240, 'sawtooth', muted, 0.06), 140);
  },
  click: (muted: boolean) => playTone(440, 50, 'sine', muted, 0.05),
};
