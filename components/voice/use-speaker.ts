"use client";

import { useCallback, useSyncExternalStore } from "react";
import { SPEAKER_KEY, unlockSpeech } from "@/lib/voice";

function subscribe(onStoreChange: () => void) {
  window.addEventListener("lw-speaker", onStoreChange);
  window.addEventListener("storage", onStoreChange);
  return () => {
    window.removeEventListener("lw-speaker", onStoreChange);
    window.removeEventListener("storage", onStoreChange);
  };
}

function speakerOn() {
  return window.localStorage.getItem(SPEAKER_KEY) === "on";
}

export function useSpeaker() {
  const on = useSyncExternalStore(subscribe, speakerOn, () => false);

  const speak = useCallback((text: string) => {
    try {
      if (window.localStorage.getItem(SPEAKER_KEY) !== "on") return;
      const line = text.trim();
      if (!line || !window.speechSynthesis || typeof SpeechSynthesisUtterance !== "function") return;
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(line);
      utter.lang = "en-US";
      utter.rate = 1;
      window.speechSynthesis.speak(utter);
    } catch {
      // A missing speech engine should leave the screen usable.
    }
  }, []);

  const toggle = useCallback(() => {
    const next = window.localStorage.getItem(SPEAKER_KEY) !== "on";
    window.localStorage.setItem(SPEAKER_KEY, next ? "on" : "off");
    if (next) unlockSpeech();
    else window.speechSynthesis?.cancel();
    window.dispatchEvent(new Event("lw-speaker"));
  }, []);

  return { on, toggle, speak };
}
