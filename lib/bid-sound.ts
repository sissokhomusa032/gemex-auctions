"use client";

import { useEffect, useRef } from "react";

// A short beep for each new accepted bid. Browsers only allow sound after the person has
// touched, clicked or pressed a key on the page, so audio is switched on at that moment.
let audio: AudioContext | null = null;
let lastBeep = 0;

function unlock() {
  try {
    audio ??= new AudioContext();
    if (audio.state !== "running") void audio.resume().catch(() => {});
  } catch {
    // No audio support: the page works as before, without sound.
  }
}

function beep() {
  // Blocked audio is skipped, not queued. Bids arriving together share one beep.
  if (!audio || audio.state !== "running" || performance.now() - lastBeep < 400) return;
  lastBeep = performance.now();
  const tone = audio.createOscillator(), volume = audio.createGain(), now = audio.currentTime;
  tone.frequency.value = 880;
  volume.gain.setValueAtTime(0.0001, now);
  volume.gain.exponentialRampToValueAtTime(0.5, now + 0.02);
  volume.gain.exponentialRampToValueAtTime(0.0001, now + 0.25);
  tone.connect(volume).connect(audio.destination);
  tone.start(now);
  tone.stop(now + 0.26);
}

export function useBidSound(roundId: number | null | undefined, count: number | undefined) {
  // Highest bid count already seen for each round, so one bid never beeps twice.
  const seen = useRef<Map<number, number> | null>(null);

  useEffect(() => {
    const events = ["pointerdown", "touchend", "keydown"] as const;
    events.forEach((name) => window.addEventListener(name, unlock, true));
    if (navigator.userActivation?.hasBeenActive) unlock();
    return () => events.forEach((name) => window.removeEventListener(name, unlock, true));
  }, []);

  useEffect(() => {
    // Bids already there when the page opens are not new.
    const first = seen.current === null;
    seen.current ??= new Map();
    if (roundId == null || count === undefined) return;
    const before = seen.current.get(roundId) ?? 0;
    if (count <= before) return;
    seen.current.set(roundId, count);
    if (!first) beep();
  }, [roundId, count]);
}
