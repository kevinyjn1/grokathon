"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { isIosDevice, isMicDenied, micHint, unlockSpeech } from "@/lib/voice";

type Result = { isFinal: boolean; 0?: { transcript?: string } };

type Recognition = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((event: { results: ArrayLike<Result> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
};

type RecognitionCtor = new () => Recognition;

function recognitionCtor(): RecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const host = window as Window & { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return host.SpeechRecognition || host.webkitSpeechRecognition || null;
}

function subscribe() {
  return () => {};
}

/** Live transcript while listening. The final text is handed back when listening stops. */
export function useMic(onText: (text: string, isFinal: boolean) => void) {
  const supported = useSyncExternalStore(subscribe, () => Boolean(recognitionCtor()), () => false);
  const insecure = useSyncExternalStore(subscribe, () => !window.isSecureContext, () => false);
  const ios = useSyncExternalStore(subscribe, () => isIosDevice(), () => false);
  const [hint, setHint] = useState("");
  const [listening, setListening] = useState(false);
  const recRef = useRef<Recognition | null>(null);
  const finalRef = useRef("");
  const sendOnEnd = useRef(false);
  const onTextRef = useRef(onText);

  useEffect(() => {
    onTextRef.current = onText;
  }, [onText]);

  useEffect(() => {
    return () => {
      sendOnEnd.current = false;
      recRef.current?.abort();
    };
  }, []);

  const toggle = useCallback(() => {
    unlockSpeech();
    if (recRef.current) {
      sendOnEnd.current = true;
      recRef.current.stop();
      return;
    }
    const blocked = micHint({
      supported: Boolean(recognitionCtor()),
      denied: false,
      insecure: !window.isSecureContext,
      ios: isIosDevice(),
    });
    if (blocked) {
      setHint(blocked);
      return;
    }
    const Ctor = recognitionCtor();
    if (!Ctor) return;
    const rec = new Ctor();
    rec.lang = "en-US";
    rec.interimResults = true;
    rec.continuous = false;
    finalRef.current = "";
    sendOnEnd.current = true;
    rec.onresult = (event) => {
      let finalText = "";
      let interim = "";
      for (let index = 0; index < event.results.length; index += 1) {
        const result = event.results[index];
        const piece = result?.[0]?.transcript ?? "";
        if (result?.isFinal) finalText = `${finalText} ${piece}`.trim();
        else interim = `${interim} ${piece}`.trim();
      }
      finalRef.current = finalText || interim;
      onTextRef.current(`${finalText} ${interim}`.trim(), false);
    };
    rec.onerror = (event) => {
      sendOnEnd.current = false;
      setListening(false);
      if (isMicDenied(event.error)) {
        setHint(micHint({ supported: true, denied: true, insecure: false, ios: isIosDevice() }));
        return;
      }
      if (event.error === "no-speech") {
        setHint("Didn't hear anything. Tap the mic and try again.");
        return;
      }
      setHint("The microphone didn't start. Tap it and try again.");
    };
    rec.onend = () => {
      setListening(false);
      recRef.current = null;
      const text = finalRef.current.trim();
      if (sendOnEnd.current && text) onTextRef.current(text, true);
      sendOnEnd.current = false;
    };
    recRef.current = rec;
    try {
      rec.start();
      setHint("");
      setListening(true);
    } catch {
      recRef.current = null;
      setListening(false);
      setHint("The microphone didn't start. Tap it and try again.");
    }
  }, []);

  const cancel = useCallback(() => {
    sendOnEnd.current = false;
    recRef.current?.abort();
    setListening(false);
  }, []);

  const shown = hint || micHint({ supported, denied: false, insecure, ios });
  return { listening, hint: shown, toggle, cancel };
}
