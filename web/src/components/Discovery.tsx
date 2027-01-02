import { useRef, useState } from "react";
import { discover } from "../lib/discovery";
import { libraryIndex } from "../lib/library";
import { catalog } from "../lib/libraryCache";
import { href } from "../lib/router";
import { getClient } from "../lib/session";
import { useLoad } from "../lib/useLoad";

export function Discovery() {
  const [offset, setOffset] = useState(0);
  const refresh = useRef(false);
  const { data, loading, error, reload } = useLoad(async () => {
    const client = getClient()!;
    const songs = refresh.current ? await client.allSongs() : libraryIndex()?.songs ?? await catalog(client, true);
    return discover(songs);
  }, []);
  return (
    <section className="shelf" aria-labelledby="discovery-title">
      <header className="shelf__head">
        <h2 id="discovery-title">Da scoprire</h2>
        {data && data.length > 3 && (
          <button className="shelf__more" onClick={() => setOffset(offset + 3 >= data.length ? 0 : offset + 3)}>Altri consigli</button>
        )}
      </header>
      {data && !loading && !error && (
        <button className="shelf__more" onClick={() => {
          refresh.current = true;
          setOffset(0);
          reload();
        }}>Aggiorna dagli ascolti sul server</button>
      )}
      {loading ? <p className="muted">Cerco affinità tra i tuoi ascolti…</p>
        : error ? <button className="btn" onClick={reload}>Riprova a caricare i consigli</button>
        : !data?.length ? <p className="muted">Ancora nessuna affinità trovata. I consigli si basano sui brani ascoltati e sui loro artisti.</p>
        : <div className="discoveries">
          {data.slice(offset, offset + 3).map(({ artist, track, genre, source }) => (
            <article key={artist}>
              <span>{genre}</span>
              <h3>{artist}</h3>
              <p>Inizia da «{track}»</p>
              <p className="muted">Perché ascolti «{source.title}» di {source.artist}</p>
              <a href={href({ name: "search", query: artist })} aria-label={`Cerca ${artist} nella libreria`}>Cerca nella libreria →</a>
            </article>
          ))}
        </div>}
    </section>
  );
}
