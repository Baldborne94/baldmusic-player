import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { Icon } from "./components/Icon";
import { Login } from "./components/Login";
import { FullPlayer, QueueList, RightPanel } from "./components/Panels";
import { PlayerBar, type Panel } from "./components/PlayerBar";
import { openLibrary, useLibrary } from "./lib/library";
import { getPlayerState, player, usePlayer } from "./lib/player";
import { current } from "./lib/queue";
import { href, navigate, useRoute, type Route } from "./lib/router";
import { useClient } from "./lib/session";
import { Home } from "./views/Home";
import { LibraryPage, SidebarLibrary } from "./views/Library";
import { AlbumPage, ArtistPage, DecadePage, GenrePage, LikedPage, PlaylistPage, Stats } from "./views/Pages";
import { CleanupPage } from "./views/Cleanup";
import { TrashPage } from "./views/Trash";
import { Search } from "./views/Search";
import { Settings } from "./views/Settings";
import { Loading } from "./components/States";

// Il Negozio in 3D porta con sé three.js: si scarica solo quando lo apri.
const Shop = lazy(() => import("./views/Shop"));

function View({ route }: { route: Route }) {
  switch (route.name) {
    case "home":
      return <Home />;
    case "search":
      return <Search query={route.query} />;
    case "library":
      return <LibraryPage initial={null} />;
    case "albums":
      return <LibraryPage initial="albums" />;
    case "artists":
      return <LibraryPage initial="artists" />;
    case "playlists":
      return <LibraryPage initial="playlists" />;
    case "collections":
      return <LibraryPage initial="collections" />;
    case "cleanup":
      return <CleanupPage />;
    case "trash":
      return <TrashPage />;
    case "album":
      return <AlbumPage id={route.id} />;
    case "artist":
      return <ArtistPage id={route.id} />;
    case "playlist":
      return <PlaylistPage id={route.id} />;
    case "liked":
      return <LikedPage />;
    case "genre":
      return <GenrePage id={route.id} />;
    case "decade":
      return <DecadePage id={route.id} />;
    case "stats":
      return <Stats />;
    case "queue":
      return (
        <div className="page">
          <h1>Coda</h1>
          <QueueList />
        </div>
      );
    case "settings":
      return <Settings />;
    case "shop":
      return (
        <Suspense fallback={<Loading />}>
          <Shop />
        </Suspense>
      );
  }
}

function useShortcuts(openFull: () => void, enabled: boolean) {
  useEffect(() => {
    // Nel Negozio i tasti servono per camminare (S, frecce…): le scorciatoie le gestisce lui.
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName) || e.ctrlKey || e.metaKey || e.altKey) return;
      const s = getPlayerState();
      if (e.key === " " && t.closest("button")) return;
      if (e.key === " ") {
        e.preventDefault();
        player.toggle();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        if (e.shiftKey) player.next();
        else player.seek(s.position + 10);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        if (e.shiftKey) player.prev();
        else player.seek(s.position - 10);
      } else if (e.key === "/") {
        e.preventDefault();
        navigate({ name: "search", query: "" });
      } else if (e.key.toLowerCase() === "f") {
        openFull();
      } else if (e.key.toLowerCase() === "s") {
        player.toggleShuffle();
      } else if (e.key.toLowerCase() === "r") {
        player.cycleRepeat();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openFull, enabled]);
}

const PANEL_KEY = "baldmusic.panel";

export function App() {
  const client = useClient();
  const route = useRoute();
  const { queue } = usePlayer();
  const [compact, setCompact] = useState(() => window.matchMedia("(max-width: 1180px)").matches);
  useEffect(() => {
    const query = window.matchMedia("(max-width: 1180px)");
    const update = () => setCompact(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  const [full, setFull] = useState<Panel>(null);
  const [panel, setPanelState] = useState<Panel>(() => {
    try {
      return (localStorage.getItem(PANEL_KEY) as Panel) || "now";
    } catch {
      return "now";
    }
  });
  const setPanel = (p: Panel) => {
    setPanelState(p);
    try {
      localStorage.setItem(PANEL_KEY, p ?? "");
    } catch {
      // ignorato
    }
  };
  const openFull = useCallback(() => setFull("now"), []);
  const closeFull = useCallback(() => setFull(null), []);
  useShortcuts(openFull, route.name !== "shop");

  useEffect(() => {
    if (!client) return;
    void openLibrary();
  }, [client]);

  // Ogni cambio pagina riparte dall'alto, come in un'app nativa.
  useEffect(() => {
    document.querySelector(".main")?.scrollTo(0, 0);
  }, [route.name, "id" in route ? route.id : null]);

  const library = useLibrary();
  const song = current(queue);
  useEffect(() => {
    document.title = song ? `${song.title} · ${song.artist ?? ""}` : "BaldMusic";
  }, [song]);

  if (!client) return <Login />;

  const at = (name: Route["name"]) => route.name === name || (name === "library" && ["library", "albums", "artists", "playlists", "collections"].includes(route.name));
  const showPanel = !!song && panel !== null && !compact;

  return (
    <div className={`app ${showPanel ? "app--panel" : ""}`}>
      <nav className="side" aria-label="Navigazione">
        <div className="side__box">
          <a className="brand" href="#/">
            <img src="./logo.svg" alt="" width={28} height={28} /> BaldMusic
          </a>
          <a className={`side__link ${at("home") ? "is-active" : ""}`} href="#/">
            <Icon name="home" /> Home
          </a>
          <a className={`side__link ${at("search") ? "is-active" : ""}`} href={href({ name: "search", query: "" })}>
            <Icon name="search" /> Cerca
          </a>
          <a className={`side__link side__link--shop ${at("shop") ? "is-active" : ""}`} href={href({ name: "shop" })}>
            <Icon name="album" /> Negozio
          </a>
        </div>
        <div className="side__box side__box--grow">
          <SidebarLibrary route={route} />
        </div>
      </nav>

      <main className="main">
        {library.stale && <p className="muted pad" role="status">
          {library.collections.state === "syncing" ? "Verifica della libreria in corso…" :
            "Libreria non aggiornata. Controlla la rete e riprova dalle Impostazioni."}
        </p>}
        <div className="topbar">
          <button className="round-btn" onClick={() => history.back()} aria-label="Indietro"><Icon name="back" size={20} /></button>
          <button className="round-btn" onClick={() => history.forward()} aria-label="Avanti"><Icon name="back" size={20} className="flip" /></button>
          <span className="topbar__space" />
          <a className="round-btn" href={href({ name: "stats" })} title="Le tue statistiche"><Icon name="chart" size={20} /></a>
          <a className="round-btn" href={href({ name: "settings" })} title="Impostazioni"><Icon name="settings" size={20} /></a>
        </div>
        <View route={route} />
      </main>

      {showPanel && <RightPanel panel={panel!} onClose={() => setPanel(null)} />}

      <PlayerBar panel={compact ? null : panel} setPanel={compact ? setFull : setPanel} onExpand={openFull} />

      <nav className="tabs" aria-label="Sezioni">
        <a className={`tabs__link ${at("home") ? "is-active" : ""}`} href="#/"><Icon name="home" /><span>Home</span></a>
        <a className={`tabs__link ${at("search") ? "is-active" : ""}`} href={href({ name: "search", query: "" })}><Icon name="search" /><span>Cerca</span></a>
        <a className={`tabs__link ${at("library") ? "is-active" : ""}`} href={href({ name: "library" })}><Icon name="library" /><span>La tua libreria</span></a>
      </nav>

      {full && <FullPlayer compact={compact} initial={full} onClose={closeFull} />}
    </div>
  );
}
