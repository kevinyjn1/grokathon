export const SPEAKER_KEY = "lw-speaker";

/** The mic stays hidden when the browser has no speech recognition, or the rider denied it. */
export function showMicButton(supported: boolean, denied: boolean) {
  return supported && !denied;
}

export function isMicDenied(error: string) {
  return error === "not-allowed" || error === "service-not-allowed";
}
