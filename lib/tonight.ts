export type Tonight = {
  seasonal: string | null;
  weather: string | null;
};

function detroitParts(now: Date) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Detroit",
    month: "numeric",
    day: "numeric",
  }).formatToParts(now);
  const month = Number(parts.find((part) => part.type === "month")?.value);
  const day = Number(parts.find((part) => part.type === "day")?.value);
  return { month, day };
}

/** General season only. No showtimes. */
export function seasonalNote(now = new Date()) {
  const { month, day } = detroitParts(now);
  const lateNovember = month === 11 && day >= 20;
  const earlyDecember = month === 12 && day <= 24;
  if (lateNovember || earlyDecember) {
    return "South Main is in its holiday lights, the Midnight Madness stretch of the year.";
  }
  return null;
}

function weatherSentence(code: number, celsius: number) {
  const temp = Math.round((celsius * 9) / 5 + 32);
  let sky = "mixed skies";
  if (code === 0) sky = "clear";
  else if (code <= 3) sky = "cloudy";
  else if (code === 45 || code === 48) sky = "foggy";
  else if (code >= 51 && code <= 67) sky = "rainy";
  else if (code >= 71 && code <= 77) sky = "snowy";
  else if (code >= 80 && code <= 82) sky = "showery";
  else if (code >= 95) sky = "stormy";
  return `${temp}° and ${sky}`;
}

let cache: { at: number; value: Tonight } | null = null;

export async function loadTonight(now = new Date()): Promise<Tonight> {
  const seasonal = seasonalNote(now);
  if (cache && Date.now() - cache.at < 10 * 60 * 1000) return { ...cache.value, seasonal };
  if (process.env.LONG_WAY_SKIP_REMOTE === "1") return { seasonal, weather: null };
  let weather: string | null = null;
  try {
    const url = "https://api.open-meteo.com/v1/forecast?latitude=42.2808&longitude=-83.743&current=temperature_2m,weather_code&timezone=America%2FDetroit";
    const response = await fetch(url, { signal: AbortSignal.timeout(800) });
    if (response.ok) {
      const body = (await response.json()) as { current?: { temperature_2m?: number; weather_code?: number } };
      const temperature = body.current?.temperature_2m;
      const code = body.current?.weather_code;
      if (typeof temperature === "number" && typeof code === "number") weather = weatherSentence(code, temperature);
    }
  } catch {
    weather = null;
  }
  const value = { seasonal, weather };
  cache = { at: Date.now(), value };
  return value;
}
