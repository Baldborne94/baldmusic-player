// Volume uguale tra i brani (ReplayGain), con le stesse regole del telefono
// (Loudness.kt): si abbassa e basta, mai oltre il picco, senza tag il brano suona
// com'è. Niente effetti né equalizzatore: cambia solo il volume.

/** Album (predefinito: ascoltando un disco restano le differenze volute), Brano, Spento. */
export type ReplayGainMode = "album" | "track" | "off";

/** OpenSubsonic (Navidrome): il ReplayGain letto dai tag del file, in dB e picchi lineari. */
export interface ReplayGain {
  trackGain?: number;
  albumGain?: number;
  trackPeak?: number;
  albumPeak?: number;
}

/**
 * Quanto più forte del riferimento di ReplayGain (−18 LUFS) finisce ogni brano: +4 dB = −14 LUFS,
 * il livello di Spotify e YouTube, come sul telefono (`Loudness.PREAMP_DB`). Con −18 i brani di
 * oggi scendevano di 9–10 dB e sembravano bassi. Si abbassa comunque e basta, mai oltre il picco.
 */
export const PREAMP_DB = 4;

/**
 * Volume da 0 a 1 per un brano con la modalità scelta. Il guadagno dell'album vale solo
 * ascoltando un disco ([fromAlbum]); in raccolte, playlist, mix e casuale ogni brano al suo
 * livello, come sul telefono (`Loudness.volume`).
 */
export function replayGainVolume(rg: ReplayGain | undefined, mode: ReplayGainMode, fromAlbum = true): number {
  if (!rg || mode === "off") return 1;
  const album = Number.isFinite(rg.albumGain);
  const track = Number.isFinite(rg.trackGain);
  if (!album && !track) return 1;
  const useAlbum = album && (!track || (mode === "album" && fromAlbum));
  const gain = useAlbum ? rg.albumGain! : rg.trackGain!;
  const validPeak = (n?: number) => n !== undefined && Number.isFinite(n) && n > 0 ? n : undefined;
  const peak = useAlbum ? validPeak(rg.albumPeak) ?? validPeak(rg.trackPeak)
    : validPeak(rg.trackPeak) ?? validPeak(rg.albumPeak);
  let v = Math.pow(10, (gain + PREAMP_DB) / 20);
  if (peak && peak > 0) v = Math.min(v, 1 / peak);
  return Math.max(0, Math.min(1, v));
}

const KEY = "baldmusic.replaygain";

export function storedReplayGainMode(): ReplayGainMode {
  try {
    const v = localStorage.getItem(KEY);
    return v === "track" || v === "off" ? v : "album";
  } catch {
    return "album";
  }
}

export function storeReplayGainMode(mode: ReplayGainMode): void {
  try {
    localStorage.setItem(KEY, mode);
  } catch {
    // ignorato: si torna ad "album" alla prossima apertura
  }
}
