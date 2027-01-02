import styles from "../discovery/styles.json";
import type { Song } from "./subsonic";

const key = (s: string) => s.normalize("NFKD").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

export interface Suggestion {
  artist: string;
  track: string;
  genre: string;
  source: Song;
}

// Il brano preferito pesa una seconda volta, anche per gli artisti con pochi titoli.
export function discover(songs: Song[]): Suggestion[] {
  const artists = new Map<string, { plays: number; top: Song }>();
  for (const song of songs) {
    const id = key(song.artist ?? "");
    const plays = song.playCount ?? 0;
    if (!id || plays <= 0) continue;
    const prev = artists.get(id);
    artists.set(id, {
      plays: (prev?.plays ?? 0) + plays,
      top: prev && (prev.top.playCount ?? 0) >= plays ? prev.top : song,
    });
  }
  const ranked = [...artists].map(([id, { plays, top }]) => ({ id, top, score: plays + (top.playCount ?? 0) }))
    .sort((a, b) => b.score - a.score);
  const known = new Set(artists.keys());
  const used = new Set<string>();
  const result: Suggestion[] = [];
  for (const { id, top } of ranked) {
    for (const { genre, seeds, picks } of styles) {
      if (used.has(genre)) continue;
      const matches = [...seeds, ...picks.map(([name]) => name)].some(name => key(name) === id);
      if (!matches && key(top.genre ?? "") !== key(genre)) continue;
      const pick = picks.find(([name]) => !known.has(key(name)));
      if (!pick) continue;
      known.add(key(pick[0]));
      used.add(genre);
      result.push({ artist: pick[0], track: pick[1], genre, source: top });
      break;
    }
  }
  return result;
}
