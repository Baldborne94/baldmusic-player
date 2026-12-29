import { afterEach, expect, it, vi } from "vitest";
import { inspectNas } from "./nas";
import { SubsonicClient } from "./subsonic";
import { CREDS } from "../test/env";

afterEach(() => { vi.unstubAllGlobals(); });
function server() {
  const c = new SubsonicClient(CREDS);
  return Object.assign(c, {
    scanStatus: async () => ({ count: 10, scanning: true }),
    playlists: async () => [],
    starred: async () => ({ song: [] }),
    randomSongs: async () => [{ id: "sample" }],
  });
}
it.each([[206,"supportata"],[200,"ignorata"],[403,"non verificata"]] as const)("risposta HTTP %i", async (status, message) => {
  const fetcher = vi.fn().mockResolvedValue(new Response(null, { status }));
  vi.stubGlobal("fetch", fetcher);
  const report = await inspectNas(server(), new AbortController().signal);
  expect(report[1]).toContain("in corso");
  expect(report[2]).toContain(message);
  expect(fetcher.mock.calls[0][1].headers.Range).toBe("bytes=0-0");
  expect(JSON.stringify(report)).not.toContain("sample");
});
it("non apre stream dopo annullamento", async () => {
  const fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  await expect(inspectNas(server(), AbortSignal.abort())).rejects.toThrow();
  expect(fetcher).not.toHaveBeenCalled();
});
