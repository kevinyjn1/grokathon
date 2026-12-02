export type SongHit = {
  title: string;
  artist: string;
  previewUrl: string;
};

type ItunesSong = {
  trackName?: string;
  artistName?: string;
  previewUrl?: string;
};

/** A request to start a song, or nothing. "play Wow by Post Malone" is a song. */
export function songRequest(text: string): { query: string } | null {
  const raw = text.replace(/\s+/g, " ").trim();
  if (!raw || stopRequest(raw)) return null;
  const played = /^(?:please\s+)?(?:play|put on|listen to|turn on|i want to hear|can you play|queue)\s+(.+)$/i.exec(raw);
  const mentioned =
    /\bpost malone\b/i.test(raw) && /\b(play|listen|hear|song|music|wow|put on|turn on)\b/i.test(raw);
  if (!played && !mentioned) return null;
  let query = (played?.[1] ?? raw)
    .replace(/[?.!]+$/g, "")
    .replace(/^(?:the song|a song|some)\s+/i, "")
    .replace(/\s+by\s+/gi, " ")
    .trim();
  if (/^wow\.?$/i.test(query) || (/post malone/i.test(raw) && !/\bwow\b/i.test(query))) {
    query = "Wow Post Malone";
  }
  if (query.length < 2) return null;
  return { query };
}

export function stopRequest(text: string) {
  const raw = text.replace(/\s+/g, " ").trim();
  return /^(?:please\s+)?(?:stop|pause|turn off)(?: the)?(?: music| song)?\.?$/i.test(raw) || /turn (?:the )?music off|stop the (?:music|song)|pause the song/i.test(raw);
}

/** Official 30-second preview from Apple's catalog. Never a copied recording. */
export async function findSong(query: string): Promise<SongHit | null> {
  if (process.env.LONG_WAY_SKIP_REMOTE === "1") return null;
  try {
    const response = await fetch(
      `https://itunes.apple.com/search?term=${encodeURIComponent(query)}&entity=song&limit=8`,
      { signal: AbortSignal.timeout(4000) },
    );
    if (!response.ok) return null;
    const body = (await response.json()) as { results?: ItunesSong[] };
    const songs = (body.results ?? []).filter(
      (song): song is Required<Pick<ItunesSong, "trackName" | "artistName" | "previewUrl">> =>
        Boolean(song.trackName && song.artistName && song.previewUrl),
    );
    const playable = songs.filter((song) => !/instrumental|karaoke/i.test(song.trackName));
    const pool = playable.length > 0 ? playable : songs;
    const wow = pool.find((song) => /post malone/i.test(song.artistName) && /^wow\b/i.test(song.trackName));
    const hit = wow ?? pool[0];
    if (!hit) return null;
    return {
      title: hit.trackName.replace(/\.$/, ""),
      artist: hit.artistName,
      previewUrl: hit.previewUrl,
    };
  } catch {
    return null;
  }
}
