import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "../components/Icon";
import { ErrorState, Loading } from "../components/States";
import { albumYear } from "../lib/albums";
import { formatDuration } from "../lib/format";
import { useLibrary } from "../lib/library";
import { player, usePlayerSelect } from "../lib/player";
import { href, type Route } from "../lib/router";
import { getClient } from "../lib/session";
import { aisleAt, aisleSpot, entrance, findItems, layoutShop, look, pick, shopSections, slotSpot, step, type Pose, type ShopItem, type ShopLayout } from "../lib/shop";
import type { Album, Artist, Song, SubsonicClient } from "../lib/subsonic";
import { current } from "../lib/queue";
import { useTheme } from "../lib/theme";
import { useLoad } from "../lib/useLoad";
import { ShopScene } from "../shop/scene";

// Il Negozio: la libreria come un negozio di dischi in cui si cammina (richiesta dell'utente).
// Le regole stanno in lib/shop.ts, il disegno in shop/scene.ts; qui ci sono i comandi (tastiera,
// mouse), il giro dei fotogrammi e quello che si legge sopra il 3D.

const MOUSE = 0.0022;
const TURN = 1.9;
/** Un movimento del mouse più grande di così, in un colpo solo e senza cattura, è un salto del puntatore: non si guarda. */
const JUMP = 300;
/** Quanti dischi di un artista si aprono al massimo per elencarne i brani. */
const ARTIST_ALBUMS = 40;

/** Tutti gli album del server, a pagine (Navidrome ne dà al massimo 500 per volta). */
async function allAlbums(c: SubsonicClient): Promise<Album[]> {
  const out: Album[] = [];
  for (;;) {
    const page = await c.albumList("alphabeticalByArtist", 500, out.length);
    out.push(...page);
    if (page.length < 500) return out;
  }
}

/** I brani di un disco del negozio: di un album, di una raccolta o playlist, o di tutti i dischi di un artista. */
async function songsOf(c: SubsonicClient, item: ShopItem): Promise<Song[]> {
  if (item.kind === "album") return (await c.album(item.id)).song ?? [];
  if (item.kind === "artist") {
    const albums = [...((await c.artist(item.id)).album ?? [])].sort((a, b) => albumYear(a) - albumYear(b)).slice(0, ARTIST_ALBUMS);
    return (await Promise.all(albums.map((a) => c.album(a.id)))).flatMap((a) => a.song ?? []);
  }
  return (await c.playlist(item.id)).entry ?? [];
}

const pageOf = (item: ShopItem): Route => (item.kind === "album" ? { name: "album", id: item.id } : item.kind === "artist" ? { name: "artist", id: item.id } : { name: "playlist", id: item.id });
const KIND = { album: "Album", artist: "Artista", collection: "Raccolta", playlist: "Playlist" } as const;

export default function Shop() {
  const lib = useLibrary();
  const catalog = useLoad(async () => {
    const c = getClient()!;
    const [albums, artists] = await Promise.all([allAlbums(c), c.artists()]);
    return { albums, artists } as { albums: Album[]; artists: Artist[] };
  }, []);
  // Gli scaffali si montano una volta, entrando: la libreria che si aggiorna mentre sei dentro
  // (le raccolte che si allineano, un «mi piace») non deve rifare il negozio sotto i piedi.
  const [layout, setLayout] = useState<ShopLayout | null>(null);
  useEffect(() => {
    if (lib.collections.state === "syncing" || lib.collections.state === "idle") return;
    if (!layout && catalog.data && lib.loaded) setLayout(layoutShop(shopSections({ playlists: lib.playlists, artists: catalog.data.artists, albums: catalog.data.albums })));
  }, [layout, catalog.data, lib.loaded, lib.playlists, lib.collections.state]);

  if (catalog.error) return <ShopFrame><ErrorState message={catalog.error} onRetry={catalog.reload} /></ShopFrame>;
  if (!layout) return <ShopFrame><Loading /></ShopFrame>;
  if (layout.slots.length === 0) return <ShopFrame><p className="muted pad">Il negozio è vuoto: sul server non ci sono ancora album, artisti o raccolte.</p></ShopFrame>;
  return <Store layout={layout} />;
}

function ShopFrame({ children }: { children: React.ReactNode }) {
  return (
    <div className="shop shop--message">
      <a className="shop__exit" href="#/"><Icon name="close" size={18} /> Esci dal negozio</a>
      {children}
    </div>
  );
}

function Store({ layout }: { layout: ShopLayout }) {
  // Il tema lo mette lib/theme.ts su <html>: qui basta ridisegnare quando cambia.
  useTheme();
  const pop = document.documentElement.dataset.theme === "pop";
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<ShopScene | null>(null);
  const pose = useRef<Pose>(entrance(layout));
  const keys = useRef(new Set<string>());
  const inspecting = useRef(false);
  const hoverRef = useRef(-1);
  const aisleRef = useRef(0);
  const request = useRef(0);
  // Il clic sul CD suona il disco, o lo ferma se sta già suonando (aggiornato a ogni disegno, più sotto).
  const playRef = useRef(() => {});
  const lockRef = useRef(() => {});
  /** La cattura del mouse è stata chiesta e il browser non ha ancora risposto. */
  const requesting = useRef(false);

  const [hover, setHover] = useState(-1);
  const [aisle, setAisle] = useState(0);
  const [held, setHeld] = useState<{ slot: number; item: ShopItem } | null>(null);
  const [songs, setSongs] = useState<Song[] | "error" | null>(null);
  const [locked, setLocked] = useState(false);
  const [entered, setEntered] = useState(false);
  const [noWebGl, setNoWebGl] = useState(false);
  // «Cerca nel negozio»: scrivi un nome e ti ritrovi davanti a quel disco.
  const searchRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const found = useMemo(() => findItems(layout, query), [layout, query]);

  const playingThis = usePlayerSelect((s) => !!held && s.playing && s.from?.id === held.item.key);
  const currentId = usePlayerSelect((s) => (held && s.from?.id === held.item.key ? (current(s.queue)?.id ?? null) : null));

  // La scena e il giro dei fotogrammi.
  useEffect(() => {
    const canvas = canvasRef.current!;
    let scene: ShopScene;
    try {
      scene = new ShopScene(canvas, layout, (id, size) => getClient()?.coverUrl(id, size), pop);
    } catch {
      setNoWebGl(true);
      return;
    }
    sceneRef.current = scene;
    const resize = () => scene.resize(canvas.clientWidth, canvas.clientHeight);
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);

    let last = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const k = keys.current;
      let moving = false;
      if (!inspecting.current) {
        const forward = (k.has("KeyW") || k.has("ArrowUp") ? 1 : 0) - (k.has("KeyS") || k.has("ArrowDown") ? 1 : 0);
        const strafe = (k.has("KeyD") ? 1 : 0) - (k.has("KeyA") ? 1 : 0);
        const turn = (k.has("ArrowLeft") ? 1 : 0) - (k.has("ArrowRight") ? 1 : 0);
        let p = pose.current;
        if (turn) p = look(p, turn * TURN * dt, 0);
        const before = p;
        p = step(layout, p, forward, strafe, dt, k.has("ShiftLeft") || k.has("ShiftRight"));
        moving = p.x !== before.x || p.z !== before.z;
        pose.current = p;
        const looking = pick(layout, p);
        if (looking !== hoverRef.current) {
          hoverRef.current = looking;
          scene.setHover(looking);
          setHover(looking);
        }
        const at = aisleAt(layout, p.x);
        if (at >= 0 && at !== aisleRef.current) {
          aisleRef.current = at;
          setAisle(at);
        }
      }
      scene.render(pose.current, dt, moving);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      scene.dispose();
      sceneRef.current = null;
    };
  }, [layout, pop]);

  useEffect(() => {
    sceneRef.current?.setSpinning(playingThis);
  }, [playingThis]);

  const take = useCallback(
    (slot: number) => {
      if (slot < 0 || inspecting.current) return;
      const item = layout.items[layout.slots[slot].item];
      inspecting.current = true;
      hoverRef.current = -1;
      setHover(-1);
      setHeld({ slot, item });
      setSongs(null);
      sceneRef.current?.take(slot, pose.current);
      if (document.pointerLockElement) document.exitPointerLock();
      const mine = ++request.current;
      songsOf(getClient()!, item).then(
        (list) => mine === request.current && setSongs(list),
        () => mine === request.current && setSongs("error"),
      );
    },
    [layout],
  );

  const putBack = useCallback((lockAgain = false) => {
    if (!inspecting.current) return;
    inspecting.current = false;
    request.current++;
    setHeld(null);
    sceneRef.current?.release();
    // Si torna a guardarsi intorno col mouse, se il browser lo lascia fare senza un altro clic.
    if (lockAgain) lockRef.current();
  }, []);

  const play = useCallback(
    (index = 0, shuffle = false) => {
      if (!held || !Array.isArray(songs) || songs.length === 0) return;
      player.play(songs, shuffle ? Math.floor(Math.random() * songs.length) : index, shuffle, { label: held.item.title, id: held.item.key }, !shuffle);
    },
    [held, songs],
  );

  // Tastiera: WASD e frecce per muoversi, E o Invio per prendere, Esc per rimettere a posto.
  useEffect(() => {
    const MOVE = new Set(["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "ShiftLeft", "ShiftRight"]);
    const down = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName) || e.ctrlKey || e.metaKey || e.altKey) return;
      if (MOVE.has(e.code)) {
        keys.current.add(e.code);
        setEntered(true);
        if (e.code.startsWith("Arrow")) e.preventDefault();
      } else if (e.code === "KeyE" || e.code === "Enter") {
        // Invio su un tasto (un brano, «Riproduci») fa quello che fa il tasto.
        if (t.tagName === "BUTTON" || t.tagName === "A") return;
        e.preventDefault();
        take(hoverRef.current);
      } else if (e.code === "Escape") {
        putBack();
      } else if (e.key === "/") {
        // Come nel resto del sito: «/» porta alla ricerca (qui quella del negozio), liberando il mouse.
        e.preventDefault();
        if (document.pointerLockElement) document.exitPointerLock();
        searchRef.current?.focus();
      } else if (e.code === "Space" && t.tagName !== "BUTTON") {
        e.preventDefault();
        player.toggle();
      }
    };
    const up = (e: KeyboardEvent) => keys.current.delete(e.code);
    const clear = () => keys.current.clear();
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", clear);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", clear);
    };
  }, [take, putBack]);

  /** Cattura il mouse sul negozio (serve un clic o un tasto appena premuto: il browser lo chiede). */
  const lockMouse = useCallback(() => {
    // Finché il browser non risponde, i movimenti del mouse non contano ([requesting]).
    requesting.current = true;
    window.setTimeout(() => (requesting.current = false), 600);
    try {
      void Promise.resolve(canvasRef.current?.requestPointerLock()).catch(() => {});
    } catch {
      // Niente cattura: la visuale segue comunque il mouse finché resta sopra il negozio.
    }
  }, []);

  // Mouse: la visuale lo segue sempre, senza tenere premuto (richiesta dell'utente). Col puntatore
  // catturato (un clic, o dopo aver scelto una corsia) non ha limiti; senza, finché sta sul negozio.
  useEffect(() => {
    const canvas = canvasRef.current!;
    let captured = document.pointerLockElement === canvas;
    const move = (e: MouseEvent) => {
      // Quando il mouse viene catturato (o liberato) il browser manda un movimento finto, grande
      // quanto il salto del puntatore, a volte prima ancora di dire che la cattura è riuscita:
      // quello non conta, altrimenti la visuale scatta via dal disco che stavi guardando.
      const now = document.pointerLockElement === canvas;
      if (now !== captured) {
        captured = now;
        return;
      }
      if (requesting.current || inspecting.current) return;
      if (!captured && (e.target !== canvas || Math.abs(e.movementX) + Math.abs(e.movementY) > JUMP)) return;
      pose.current = look(pose.current, -e.movementX * MOUSE, -e.movementY * MOUSE);
    };
    const click = (e: MouseEvent) => {
      const scene = sceneRef.current;
      if (!scene) return;
      if (inspecting.current) {
        // In mano: il CD suona, un clic fuori dalla custodia la rimette a posto.
        const hit = scene.heldHit(e.clientX, e.clientY, canvas.getBoundingClientRect());
        if (hit === "disc") playRef.current();
        else if (hit === null) putBack(true);
        return;
      }
      setEntered(true);
      if (document.pointerLockElement === canvas) take(hoverRef.current);
      else lockMouse();
    };
    const lock = () => {
      requesting.current = false;
      setLocked(document.pointerLockElement === canvas);
    };
    canvas.addEventListener("click", click);
    document.addEventListener("mousemove", move);
    document.addEventListener("pointerlockchange", lock);
    document.addEventListener("pointerlockerror", lock);
    return () => {
      canvas.removeEventListener("click", click);
      document.removeEventListener("mousemove", move);
      document.removeEventListener("pointerlockchange", lock);
      document.removeEventListener("pointerlockerror", lock);
      if (document.pointerLockElement === canvas) document.exitPointerLock();
    };
  }, [take, putBack, lockMouse]);

  lockRef.current = lockMouse;
  playRef.current = () => (playingThis ? player.pause() : currentId ? player.resume() : play());

  const goTo = (index: number) => {
    if (inspecting.current) putBack();
    pose.current = aisleSpot(layout, index);
    setEntered(true);
    canvasRef.current?.focus();
    // Arrivati allo scaffale il mouse è già quello del negozio: niente altro clic.
    lockMouse();
  };

  const goToSlot = (slot: number) => {
    if (inspecting.current) putBack();
    pose.current = slotSpot(layout, slot);
    setQuery("");
    setEntered(true);
    searchRef.current?.blur();
    lockMouse();
  };

  const looking = hover >= 0 ? layout.items[layout.slots[hover].item] : null;

  return (
    <div className={`shop ${held ? "shop--inspect" : ""}`}>
      <canvas ref={canvasRef} className="shop__canvas" tabIndex={0} aria-label="Il negozio di dischi in 3D" />
      {noWebGl && <p className="shop__nogl">Questo browser non riesce a disegnare il negozio in 3D (WebGL non disponibile).</p>}

      <div className="shop__top">
        <a className="shop__exit" href="#/"><Icon name="close" size={18} /> Esci dal negozio</a>
        <div className="shop__search">
          <Icon name="search" size={16} />
          <input
            ref={searchRef}
            type="search"
            value={query}
            placeholder="Cerca nel negozio"
            aria-label="Cerca nel negozio"
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && found.length > 0) goToSlot(found[0]);
              else if (e.key === "Escape") {
                setQuery("");
                e.currentTarget.blur();
              }
            }}
          />
          {query.trim() !== "" && (
            <ul className="shop__found">
              {found.length === 0 && <li className="muted">Nel negozio non c'è</li>}
              {found.map((slot) => (
                <li key={slot}>
                  <button onClick={() => goToSlot(slot)}>
                    <strong>{layout.items[slot].title}</strong>
                    <span>{layout.items[slot].subtitle} · {layout.aisles[layout.slots[slot].aisle].label}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <nav className="shop__aisles" aria-label="Corsie">
          {layout.aisles.map((a) => (
            <button key={a.index} className={`shop__aisle ${a.index === aisle ? "is-active" : ""}`} onClick={() => goTo(a.index)}>
              {a.label}
            </button>
          ))}
        </nav>
      </div>

      {!held && <div className="shop__aim" aria-hidden="true" />}
      {!held && looking && (
        <div className="shop__label" role="status">
          <strong>{looking.title}</strong>
          <span>{looking.subtitle}</span>
          <em>{locked ? "Clic" : "E"} per prenderlo</em>
        </div>
      )}

      {!held && !entered && (
        <div className="shop__intro">
          <h1>Il negozio</h1>
          <p>Muovi il mouse per guardarti intorno (un clic lo tiene sul negozio). Cammina con <kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> o con le frecce, <kbd>Maiusc</kbd> per correre.</p>
          <p>Guarda un disco e clicca (o premi <kbd>E</kbd>) per prenderlo; <kbd>Esc</kbd> libera il mouse.</p>
        </div>
      )}
      {!held && entered && !locked && <div className="shop__hint">Muovi il mouse per guardarti intorno · un clic lo tiene sul negozio, Esc lo libera</div>}
      {!held && entered && locked && <div className="shop__hint">Esc libera il mouse per la ricerca e le corsie in alto</div>}

      {held && (
        <aside className="shop__panel" aria-label={held.item.title}>
          <div className="shop__kind">{KIND[held.item.kind]}</div>
          <h2>{held.item.title}</h2>
          <p className="muted">{held.item.subtitle}</p>
          <div className="shop__actions">
            <button className="shop__play" onClick={() => playRef.current()} disabled={!Array.isArray(songs) || songs.length === 0}>
              <Icon name={playingThis ? "pause" : "play"} size={20} /> {playingThis ? "Pausa" : "Riproduci"}
            </button>
            <button className="shop__ghost" onClick={() => play(0, true)} disabled={!Array.isArray(songs) || songs.length === 0}>
              <Icon name="shuffle" size={18} /> Casuale
            </button>
            <a className="shop__ghost" href={href(pageOf(held.item))}>Apri la pagina</a>
          </div>
          {songs === null && <Loading />}
          {songs === "error" && <p className="muted">Non sono riuscito a leggere i brani: il server non risponde.</p>}
          {Array.isArray(songs) && songs.length === 0 && <p className="muted">Qui dentro non ci sono brani.</p>}
          {Array.isArray(songs) && songs.length > 0 && (
            <ol className="shop__tracks">
              {songs.map((s, i) => (
                <li key={`${s.id}-${i}`}>
                  <button className={s.id === currentId ? "is-current" : ""} onClick={() => play(i)}>
                    <span className="shop__n">{i + 1}</span>
                    <span className="shop__t">
                      {s.title}
                      {held.item.kind !== "album" && s.artist ? <small>{s.artist}</small> : null}
                    </span>
                    <span className="shop__d">{formatDuration(s.duration)}</span>
                  </button>
                </li>
              ))}
            </ol>
          )}
          <button className="shop__back" onClick={() => putBack(true)}>Rimetti a posto <kbd>Esc</kbd></button>
        </aside>
      )}
    </div>
  );
}
