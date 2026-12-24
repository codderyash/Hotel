/**
 * ScanServe 100% Offline Table-Specific Voice Notification Engine
 * - Always enabled by default (persisted in localStorage across refresh/nav/language/restart).
 * - Never overlaps: plays short chime tone -> prerecorded EN/MR voice MP3 in FIFO queue.
 * - Repeats unacknowledged ("placed") orders every configured interval (default 15s).
 * - Stops immediately when order is accepted/rejected/completed on ANY synced device.
 * - Honestly reports playback state ("active" | "blocked" | "muted") and auto-unlocks on first tap.
 */

import { useEffect, useState } from "react";

export type SoundState = "active" | "blocked" | "muted";
export type VoiceLang = "en" | "mr";

const KEY_ENABLED = "scanserve_sound_enabled";
const KEY_VOLUME = "scanserve_sound_volume";
const KEY_REPEAT_SEC = "scanserve_repeat_seconds";
const KEY_LANG = "scanserve_lang";

const EN_TEXT: Record<string, string> = {
  "1": "New order from table number one.",
  "2": "New order from table number two.",
  "3": "New order from table number three.",
  "4": "New order from table number four.",
  "5": "New order from table number five.",
  generic: "New order received.",
  w1: "Customer request from table number one.",
  w2: "Customer request from table number two.",
  w3: "Customer request from table number three.",
  w4: "Customer request from table number four.",
  w5: "Customer request from table number five.",
  wgeneric: "New customer request.",
};

const MR_TEXT: Record<string, string> = {
  "1": "टेबल क्रमांक एक वरून नवीन ऑर्डर आली आहे.",
  "2": "टेबल क्रमांक दोन वरून नवीन ऑर्डर आली आहे.",
  "3": "टेबल क्रमांक तीन वरून नवीन ऑर्डर आली आहे.",
  "4": "टेबल क्रमांक चार वरून नवीन ऑर्डर आली आहे.",
  "5": "टेबल क्रमांक पाच वरून नवीन ऑर्डर आली आहे.",
  generic: "नवीन ऑर्डर आली आहे.",
  w1: "टेबल क्रमांक एक वरून वेटर किंवा बिलची विनंती आली आहे.",
  w2: "टेबल क्रमांक दोन वरून वेटर किंवा बिलची विनंती आली आहे.",
  w3: "टेबल क्रमांक तीन वरून वेटर किंवा बिलची विनंती आली आहे.",
  w4: "टेबल क्रमांक चार वरून वेटर किंवा बिलची विनंती आली आहे.",
  w5: "टेबल क्रमांक पाच वरून वेटर किंवा बिलची विनंती आली आहे.",
  wgeneric: "नवीन ग्राहक विनंती आली आहे.",
};

interface AnnouncementJob {
  kind: "order" | "waiter";
  tableNumber?: number | null;
  orderId?: number;
  force?: boolean;
}

type StateListener = (state: SoundState) => void;

let audioCtx: AudioContext | null = null;
let unlocked = false;
let playbackBlocked = false;
let playing = false;
const queue: AnnouncementJob[] = [];
const listeners = new Set<StateListener>();
const audioCache = new Map<string, HTMLAudioElement>();

// Unacknowledged ("placed") orders synced across all devices
const unacknowledgedOrders = new Map<number, { tableNumber: number | null; lastSpokenAt: number }>();
let repeatTimer: number | null = null;
let gestureAttached = false;

export function getSoundEnabled(): boolean {
  try {
    const raw = localStorage.getItem(KEY_ENABLED);
    // Default ON forever unless the user explicitly turns it off
    if (raw === null) return true;
    return raw !== "false";
  } catch {
    return true;
  }
}

export function setSoundEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(KEY_ENABLED, enabled ? "true" : "false");
  } catch {
    // ignore
  }
  if (enabled) {
    ensureGestureUnlock();
    playbackBlocked = false;
  } else {
    queue.length = 0;
  }
  emitState();
}

export function getSoundVolume(): number {
  try {
    const raw = localStorage.getItem(KEY_VOLUME);
    if (raw === null) return 1.0;
    const n = Number(raw);
    if (Number.isNaN(n)) return 1.0;
    return Math.min(1, Math.max(0.1, n));
  } catch {
    return 1.0;
  }
}

export function setSoundVolume(vol: number): void {
  const clamped = Math.min(1, Math.max(0.1, vol));
  try {
    localStorage.setItem(KEY_VOLUME, String(clamped));
  } catch {
    // ignore
  }
  audioCache.forEach((el) => {
    el.volume = clamped;
  });
}

export function getRepeatIntervalSeconds(): number {
  try {
    const raw = localStorage.getItem(KEY_REPEAT_SEC);
    if (raw === null) return 15;
    const n = Number(raw);
    if (Number.isNaN(n)) return 15;
    return Math.min(120, Math.max(8, Math.round(n)));
  } catch {
    return 15;
  }
}

export function setRepeatIntervalSeconds(seconds: number): void {
  const clamped = Math.min(120, Math.max(8, Math.round(seconds)));
  try {
    localStorage.setItem(KEY_REPEAT_SEC, String(clamped));
  } catch {
    // ignore
  }
}

function getCurrentLang(): VoiceLang {
  try {
    return localStorage.getItem(KEY_LANG) === "mr" ? "mr" : "en";
  } catch {
    return "en";
  }
}

export function getSoundState(): SoundState {
  if (!getSoundEnabled()) return "muted";
  if (playbackBlocked) return "blocked";
  return "active";
}

function emitState(): void {
  const s = getSoundState();
  listeners.forEach((fn) => fn(s));
}

export function subscribeSoundState(fn: StateListener): () => void {
  listeners.add(fn);
  ensureGestureUnlock();
  ensureRepeatLoop();
  fn(getSoundState());
  return () => {
    listeners.delete(fn);
  };
}

export function useSoundAlertState() {
  const [state, setState] = useState<SoundState>(() => getSoundState());
  useEffect(() => subscribeSoundState(setState), []);
  return state;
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
    void audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function getCachedAudio(src: string): HTMLAudioElement {
  let el = audioCache.get(src);
  if (!el) {
    el = new Audio(src);
    el.preload = "auto";
    audioCache.set(src, el);
  }
  el.volume = getSoundVolume();
  return el;
}

function ensureGestureUnlock(): void {
  if (typeof window === "undefined" || gestureAttached) return;
  gestureAttached = true;

  const unlockHandler = () => {
    if (unlocked && !playbackBlocked) return;
    ensureContext();
    // Pre-warm chime silently so future background WS events can play cleanly
    const el = getCachedAudio("/sounds/new-order.wav");
    const prevVol = el.volume;
    el.volume = 0.01;
    el.currentTime = 0;
    const p = el.play();
    if (p && typeof p.then === "function") {
      p.then(() => {
        el.pause();
        el.currentTime = 0;
        el.volume = prevVol;
        unlocked = true;
        playbackBlocked = false;
        emitState();
        // Flush anything queued while blocked
        if (!playing && queue.length > 0) void processQueue();
      }).catch(() => {
        el.volume = prevVol;
        playbackBlocked = true;
        emitState();
      });
    }
  };

  window.addEventListener("pointerdown", unlockHandler, { passive: true });
  window.addEventListener("keydown", unlockHandler, { passive: true });
  window.addEventListener("touchstart", unlockHandler, { passive: true });
}

function vibrate(pattern: number[]): void {
  if (typeof navigator !== "undefined" && "vibrate" in navigator) {
    try {
      navigator.vibrate(pattern);
    } catch {
      // ignore
    }
  }
}

function playAudioFile(src: string, timeoutMs = 6000): Promise<boolean> {
  return new Promise((resolve) => {
    try {
      const el = getCachedAudio(src);
      el.currentTime = 0;
      el.volume = getSoundVolume();

      let done = false;
      const finish = (ok: boolean) => {
        if (done) return;
        done = true;
        window.clearTimeout(timer);
        el.onended = null;
        el.onerror = null;
        resolve(ok);
      };

      const timer = window.setTimeout(() => finish(true), timeoutMs);
      el.onended = () => finish(true);
      el.onerror = () => finish(false);

      const p = el.play();
      if (p && typeof p.then === "function") {
        p.then(() => {
          unlocked = true;
          if (playbackBlocked) {
            playbackBlocked = false;
            emitState();
          }
        }).catch((err: unknown) => {
          const msg = err instanceof Error ? err.name : "";
          if (msg === "NotAllowedError") {
            playbackBlocked = true;
            emitState();
          }
          finish(false);
        });
      }
    } catch {
      resolve(false);
    }
  });
}

function speakFallback(text: string, lang: VoiceLang): Promise<void> {
  return new Promise((resolve) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      resolve();
      return;
    }
    try {
      const utt = new SpeechSynthesisUtterance(text);
      utt.lang = lang === "mr" ? "mr-IN" : "en-IN";
      utt.volume = getSoundVolume();
      utt.rate = 0.95;
      const timer = window.setTimeout(resolve, 4500);
      utt.onend = () => {
        window.clearTimeout(timer);
        resolve();
      };
      utt.onerror = () => {
        window.clearTimeout(timer);
        resolve();
      };
      window.speechSynthesis.speak(utt);
    } catch {
      resolve();
    }
  });
}

function resolveVoiceAsset(kind: "order" | "waiter", tableNumber?: number | null) {
  const lang = getCurrentLang();
  const validNum =
    typeof tableNumber === "number" && tableNumber >= 1 && tableNumber <= 5
      ? tableNumber
      : null;

  if (kind === "waiter") {
    const file = validNum
      ? `/sounds/voice/${lang}_waiter_${validNum}.mp3`
      : `/sounds/voice/${lang}_waiter_generic.mp3`;
    const key = validNum ? `w${validNum}` : "wgeneric";
    const text = lang === "mr" ? MR_TEXT[key] : EN_TEXT[key];
    return { lang, file, text, chime: "/sounds/alert.wav" };
  }

  const file = validNum
    ? `/sounds/voice/${lang}_table_${validNum}.mp3`
    : `/sounds/voice/${lang}_generic.mp3`;
  const key = validNum ? String(validNum) : "generic";
  const text = lang === "mr" ? MR_TEXT[key] : EN_TEXT[key];
  return { lang, file, text, chime: "/sounds/new-order.wav" };
}

async function processQueue(): Promise<void> {
  if (playing) return;
  playing = true;
  try {
    while (queue.length > 0) {
      const job = queue.shift()!;
      if (!job.force && !getSoundEnabled()) continue;
      // Skip queued repeat if the order was already accepted while waiting in queue
      if (job.kind === "order" && job.orderId && !job.force && !unacknowledgedOrders.has(job.orderId)) {
        continue;
      }

      const { lang, file, text, chime } = resolveVoiceAsset(job.kind, job.tableNumber);
      vibrate(job.kind === "order" ? [260, 90, 260] : [180, 70, 180]);

      const chimeOk = await playAudioFile(chime, 2600);
      if (!chimeOk && playbackBlocked && !job.force) {
        // Put back so it fires immediately once the user interacts once
        queue.unshift(job);
        break;
      }
      // Small breath between chime tone and voice announcement
      await new Promise((r) => window.setTimeout(r, 120));

      const voiceOk = await playAudioFile(file, 6500);
      if (!voiceOk && !playbackBlocked) {
        await speakFallback(text, lang);
      }
      // Short pause before next queued announcement so two tables never collide
      await new Promise((r) => window.setTimeout(r, 350));
    }
  } finally {
    playing = false;
  }
}

function enqueue(job: AnnouncementJob): void {
  ensureGestureUnlock();
  ensureRepeatLoop();
  // Avoid queuing duplicate pending announcement for the same order ID
  if (job.orderId && !job.force && queue.some((q) => q.orderId === job.orderId && q.kind === job.kind)) {
    return;
  }
  queue.push(job);
  void processQueue();
}

function ensureRepeatLoop(): void {
  if (typeof window === "undefined" || repeatTimer !== null) return;
  repeatTimer = window.setInterval(() => {
    if (!getSoundEnabled() || unacknowledgedOrders.size === 0) return;
    const intervalMs = getRepeatIntervalSeconds() * 1000;
    const now = Date.now();
    unacknowledgedOrders.forEach((info, orderId) => {
      if (now - info.lastSpokenAt >= intervalMs) {
        info.lastSpokenAt = now;
        enqueue({ kind: "order", tableNumber: info.tableNumber, orderId });
      }
    });
  }, 2000);
}

/** Announce a newly received order immediately with chime + table voice. */
export function announceNewOrder(orderId: number, tableNumber?: number | null): void {
  unacknowledgedOrders.set(orderId, {
    tableNumber: tableNumber ?? null,
    lastSpokenAt: Date.now(),
  });
  enqueue({ kind: "order", tableNumber: tableNumber ?? null, orderId });
}

/** Announce a customer waiter/bill request with chime + table voice. */
export function announceWaiterRequest(tableNumber?: number | null): void {
  enqueue({ kind: "waiter", tableNumber: tableNumber ?? null });
}

/**
 * Synchronize active unacknowledged ("placed") orders from backend state.
 * - Orders that moved to accepted/preparing/ready/served/completed/cancelled stop repeating immediately.
 * - Newly detected "placed" orders start repeating until accepted.
 */
export function syncPendingOrdersForAlerts(
  orders: Array<{ id: number; status: string; table_number?: number | null }>,
  announceNewOnSync = false
): void {
  const activePlacedIds = new Set<number>();
  for (const o of orders) {
    if (o.status === "placed") {
      activePlacedIds.add(o.id);
      if (!unacknowledgedOrders.has(o.id)) {
        unacknowledgedOrders.set(o.id, {
          tableNumber: o.table_number ?? null,
          // If this is initial page refresh, don't blast old orders immediately — wait one interval;
          // if newly arrived during live sync, announce right away!
          lastSpokenAt: announceNewOnSync ? Date.now() : Date.now(),
        });
        if (announceNewOnSync) {
          enqueue({ kind: "order", tableNumber: o.table_number ?? null, orderId: o.id });
        }
      }
    }
  }
  // Immediately stop repeating any order that is no longer "placed"
  Array.from(unacknowledgedOrders.keys()).forEach((id) => {
    if (!activePlacedIds.has(id)) {
      unacknowledgedOrders.delete(id);
    }
  });
  ensureRepeatLoop();
}

export function stopOrderAlert(orderId: number): void {
  unacknowledgedOrders.delete(orderId);
}

/** Play a loud test sound + Table 1 voice announcement in the current language. */
export function playTestVoiceAnnouncement(tableNumber = 1): void {
  ensureContext();
  unlocked = true;
  playbackBlocked = false;
  setSoundEnabled(true);
  enqueue({ kind: "order", tableNumber, force: true });
}

/** Backward-compatible helpers */
export function unlockNotificationSound(): boolean {
  ensureContext();
  unlocked = true;
  playbackBlocked = false;
  setSoundEnabled(true);
  playTestVoiceAnnouncement(1);
  return true;
}

export function playNewOrderChime(tableNumber?: number | null): void {
  enqueue({ kind: "order", tableNumber: tableNumber ?? null });
}

export function playAlertBeep(tableNumber?: number | null): void {
  enqueue({ kind: "waiter", tableNumber: tableNumber ?? null });
}
