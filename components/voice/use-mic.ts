"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { isMicDenied, showMicButton } from "@/lib/voice";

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

function subscribeSupport() {
  return () => {};
}

/** Live transcript while listening. The final text is handed back when listening stops. */
export function useMic(onText: (text: string, isFinal: boolean) => void) {
  const supported = useSyncExternalStore(subscribeSupport, () => Boolean(recognitionCtor()), () => false);
  const [denied, setDenied] = useState(false);
  const [listening, setListening] = useState(false);
  const recRef = useRef<Recognition | null>(null);
  const finalRef = useRef("");
  const sendOnEnd = useRef(false);
  const onTextRef = useRef(onText);

  useEffect(() => {
    onTextRef.current = onText;
  }, [onText]);

  useEffect(() => {
    const permissions = navigator.permissions;
    if (!permissions?.query) return;
    let status: PermissionStatus | null = null;
    let stop = false;
    permissions
      .query({ name: "microphone" as PermissionName })
      .then((next) => {
        status = next;
        if (stop) return;
        if (next.state === "denied") setDenied(true);
        next.onchange = () => {
          if (next.state === "denied") setDenied(true);
        };
      })
      .catch(() => {});
    return () => {
      stop = true;
      if (status) status.onchange = null;
      sendOnEnd.current = false;
      recRef.current?.abort();
    };
  }, []);

  const toggle = useCallback(() => {
    if (recRef.current) {
      sendOnEnd.current = true;
      recRef.current.stop();
      return;
    }
    const Ctor = recognitionCtor();
    if (!Ctor) return;
    const rec = new Ctor();
    rec.lang = "en-US";
    rec.interimResults = true;
    rec.continuous = true;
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
      finalRef.current = finalText;
      onTextRef.current(`${finalText} ${interim}`.trim(), false);
    };
    rec.onerror = (event) => {
      if (isMicDenied(event.error)) setDenied(true);
      sendOnEnd.current = false;
      setListening(false);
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
      setListening(true);
    } catch {
      recRef.current = null;
      setListening(false);
    }
  }, []);

  const cancel = useCallback(() => {
    sendOnEnd.current = false;
    recRef.current?.abort();
    setListening(false);
  }, []);

  return { showMic: showMicButton(supported, denied), listening, toggle, cancel };
}
