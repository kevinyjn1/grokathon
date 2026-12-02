export const SPEAKER_KEY = "lw-speaker";

export function isMicDenied(error: string) {
  return error === "not-allowed" || error === "service-not-allowed";
}

/** Why the mic cannot listen. An empty string means a tap can start it. */
export function micHint(input: { supported: boolean; denied: boolean; insecure: boolean }) {
  if (input.insecure) return "The microphone needs https, or localhost on this computer.";
  if (!input.supported) return "This browser can't type from the microphone. Use the keyboard, or Chrome.";
  if (input.denied) return "The microphone is blocked. Allow it for this site in the address bar, then tap again.";
  return "";
}
