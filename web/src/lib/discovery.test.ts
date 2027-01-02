import { expect, it } from "vitest";
import { discover } from "./discovery";
import styles from "../discovery/styles.json";

const song = (artist: string, playCount: number, title = "Test") => ({ artist, playCount, title, id: title });

it("pesa sia il totale sia il brano più ascoltato, ignorando gli artisti già ascoltati", () => {
  const results = discover([
    song("Korn", 6), song("Korn", 6, "Secondo"), song("Rammstein", 9, "Sonne"),
    song("RAMMSTEIN", 1), song("EIS-BRECHER", 1), song("Slipknot", 2),
  ]);
  expect(results.map(r => r.genre)).toEqual(["Industrial metal", "Nu metal", "Metalcore"]);
  expect(results[2].source.artist).toBe("Slipknot");
  expect(results[0].artist).toBe("Oomph!");
  expect(results[0].source.title).toBe("Sonne");
});

it("usa anche il genere e salta chi non ha ascolti", () => {
  expect(discover([{ ...song("Altro", 1), genre: "Hip-Hop" }])[0].genre).toBe("Hip hop");
  expect(discover([song("Korn", 0), song("", 4), song("Altro", 1)])).toEqual([]);
});

it("evita consigli ripetuti o esauriti", () => {
  const all = styles.flatMap(style => style.picks.map(([artist]) => song(artist, 1)));
  expect(discover(all)).toEqual([]);
  const suggestions = discover(styles.flatMap(s => s.seeds.map(a => song(a, 2))));
  expect(new Set(suggestions.map(r => r.artist)).size).toBe(suggestions.length);
  expect(suggestions.length).toBe(styles.length);
});
