export const SPEAKER_KEY = "lw-speaker";

export function isMicDenied(error: string) {
  return error === "not-allowed" || error === "service-not-allowed";
}

const IOS_MIC = "Turn on Siri and Dictation in Settings, then try again.";

/** Why the mic cannot listen. An empty string means a tap can start it. Typing stays available. */
export function micHint(input: { supported: boolean; denied: boolean; insecure: boolean; ios?: boolean }) {
  if (input.insecure) return "The microphone needs https, or localhost on this computer.";
  if (!input.supported) {
    return input.ios ? IOS_MIC : "This browser can't type from the microphone. Use the keyboard, or Chrome.";
  }
  if (input.denied) {
    return input.ios ? IOS_MIC : "The microphone is blocked. Allow it for this site in the address bar, then tap again.";
  }
  return "";
}

/** iOS only starts speech from inside a tap. Call this synchronously from the click. */
export function unlockSpeech() {
  if (typeof window === "undefined" || !window.speechSynthesis || typeof SpeechSynthesisUtterance !== "function") return;
  try {
    const utter = new SpeechSynthesisUtterance(" ");
    utter.volume = 0;
    window.speechSynthesis.speak(utter);
  } catch {
    // Typing still works if speech cannot start.
  }
}

export function isIosDevice() {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent;
  return /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}
