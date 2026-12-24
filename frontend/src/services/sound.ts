/** 100% offline kitchen notification audio using locally stored WAV files + Web Audio fallback. */

let newOrderAudio: HTMLAudioElement | null = null;
let alertAudio: HTMLAudioElement | null = null;
let audioCtx: AudioContext | null = null;

function ensureAudioElements() {
  if (typeof window === "undefined") return;
  if (!newOrderAudio) {
    newOrderAudio = new Audio("/sounds/new-order.wav");
    newOrderAudio.preload = "auto";
    newOrderAudio.volume = 1.0;
  }
  if (!alertAudio) {
    alertAudio = new Audio("/sounds/alert.wav");
    alertAudio.preload = "auto";
    alertAudio.volume = 0.85;
  }
}

function ensureContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!audioCtx) {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return null;
    audioCtx = new Ctx();
  }
  if (audioCtx.state === "suspended") {
    void audioCtx.resume();
  }
  return audioCtx;
}

function fallbackSynthChime(): void {
  const ctx = ensureContext();
  if (!ctx) return;
  const now = ctx.currentTime;
  const notes = [
    { freq: 783.99, start: 0, dur: 0.18 },
    { freq: 1046.5, start: 0.15, dur: 0.28 },
    { freq: 1318.51, start: 0.3, dur: 0.4 },
  ];
  notes.forEach(({ freq, start, dur }) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(freq, now + start);
    gain.gain.setValueAtTime(0.001, now + start);
    gain.gain.exponentialRampToValueAtTime(0.25, now + start + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, now + start + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + start);
    osc.stop(now + start + dur + 0.05);
  });
}

/** Call directly from a user tap (Enable Sound button) to unlock mobile browser audio. */
export function unlockNotificationSound(): boolean {
  ensureAudioElements();
  ensureContext();
  playNewOrderChime();
  return true;
}

export function playNewOrderChime(): void {
  ensureAudioElements();
  if (newOrderAudio) {
    try {
      newOrderAudio.currentTime = 0;
      const p = newOrderAudio.play();
      if (p && typeof p.catch === "function") {
        p.catch(() => fallbackSynthChime());
      }
      if (typeof navigator !== "undefined" && "vibrate" in navigator) {
        try {
          navigator.vibrate([220, 100, 220]);
        } catch {
          // Vibration not supported or blocked
        }
      }
      return;
    } catch {
      fallbackSynthChime();
    }
  }
  fallbackSynthChime();
}

export function playAlertBeep(): void {
  ensureAudioElements();
  if (alertAudio) {
    try {
      alertAudio.currentTime = 0;
      const p = alertAudio.play();
      if (p && typeof p.catch === "function") {
        p.catch(() => {});
      }
      if (typeof navigator !== "undefined" && "vibrate" in navigator) {
        try {
          navigator.vibrate([150]);
        } catch {
          // Ignore
        }
      }
      return;
    } catch {
      // Ignore
    }
  }
}
