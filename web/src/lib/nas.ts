import type { SubsonicClient } from "./subsonic";

export async function inspectNas(client: SubsonicClient, signal: AbortSignal) {
  const [scan, lists, liked, sample] = await Promise.all([
    client.scanStatus(), client.playlists(), client.starred(), client.randomSongs(1),
  ]);
  let range = "nessun brano disponibile";
  if (sample[0]) {
    signal.throwIfAborted();
    const timeout = new AbortController();
    const timer = setTimeout(() => timeout.abort(), 10000);
    const cancel = () => timeout.abort();

    signal.addEventListener("abort", cancel);
    try {
      const response = await fetch(client.streamUrl(sample[0].id), {
        headers: { Range: "bytes=0-0" }, signal: timeout.signal, cache: "no-store", redirect: "error",
      });
      await response.body?.cancel();
      range = response.status === 206 ? "supportata sul campione (HTTP 206)"
        : response.status === 200 ? "richiesta ignorata (HTTP 200), possibile ripartenza da zero"
        : "non verificata (HTTP " + response.status + ")";
    } catch {
      range = "non verificata, controlla rete e permessi";
    } finally {
      clearTimeout(timer);
      signal.removeEventListener("abort", cancel);
    }
  }
  signal.throwIfAborted();
  return [
    "Catalogo: " + scan.count + " brani · " + lists.length + " playlist visibili · " + liked.song.length + " brani preferiti",
    scan.scanning ? "Scansione in corso" : "Ultima scansione: " + (scan.lastScan || "dato non disponibile"),
    "Ripresa HTTP Range: " + range,
  ];
}
