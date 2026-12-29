import { inspectNas } from "../lib/nas";
import { useEffect, useState } from "react";
import { Icon } from "../components/Icon";
import { syncCollections, updateLibrary, useLibrary } from "../lib/library";
import { player, usePlayer } from "../lib/player";
import { CROSSFADE_CHOICES } from "../lib/crossfade";
import type { ReplayGainMode } from "../lib/replaygain";
import { href } from "../lib/router";
import { CollectionsHint, scanText } from "./Library";
import { saveCredentials, useClient } from "../lib/session";
import { setTheme, THEME_MODES, useTheme } from "../lib/theme";

const RG_MODES: [ReplayGainMode, string][] = [
  ["album", "Album"],
  ["track", "Brano"],
  ["off", "Spento"],
];

function NasCheck({ client }: { client: NonNullable<ReturnType<typeof useClient>> }) {
  const [result, setResult] = useState<string[]>([]);
  const [pending, setPending] = useState<AbortController | null>(null);
  useEffect(() => () => pending?.abort(), [pending]);
  async function check() {
    const controller = new AbortController();
    setPending(controller);
    setResult([]);
    try {
      setResult(await inspectNas(client, controller.signal));
    } catch {
      if (!controller.signal.aborted) setResult(["Diagnostica incompleta. Verifica accesso, rete e permessi."]);
    } finally { setPending(null); }
  }
  return <div>
    <p>Controlla il catalogo e la ripresa chiedendo il primo byte di un brano casuale. Nessuna riproduzione o scansione avviata.</p>
    <button className="btn" disabled={!!pending} onClick={check}>{pending ? "Controllo…" : "Diagnostica NAS"}</button>
    <div role="status">{result.map(line => <p key={line}>{line}</p>)}</div>
  </div>;
}

export function Settings() {
  const client = useClient();
  const { replayGain: rg, crossfade, autoplay } = usePlayer();
  const lib = useLibrary();
  const theme = useTheme();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function transfer(load: boolean) {
    setBusy(true);
    try {
      await player.transfer(load);
      setMessage(load ? "Coda ricevuta." : "Coda salvata sul server.");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Trasferimento non riuscito.");
    } finally { setBusy(false); }
  }
  const [status, setStatus] = useState<string | null>(null);
  if (!client) return null;
  const { url, user } = client.creds;

  const test = async () => {
    setStatus("Verifica…");
    try {
      await client.ping();
      setStatus("Server raggiungibile ✓");
    } catch (e) {
      setStatus(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <section className="page settings">
      <header className="page-head">
        <h1>Impostazioni</h1>
      </header>
      <div className="panel">
        <h2>Continua su un altro dispositivo</h2>
        <p>Salva sostituisce la coda sul server dal brano attuale in avanti (massimo 100). Riprendi sostituisce la coda locale e avvia la musica.</p>
        <div className="actions">
          <button className="btn" disabled={busy} onClick={() => transfer(false)}>Salva sul server</button>
          <button className="btn" disabled={busy} onClick={() => transfer(true)}>Riprendi dal server</button>
        </div>
        <p role="status">{busy ? "Trasferimento…" : message}</p>
      </div>
      <div className="panel">
        <h2>Server</h2>
        <p>
          <strong>{user}</strong> su <code>{url}</code>
        </p>
        <div className="actions">
          <button className="btn" onClick={test}>
            Verifica connessione
          </button>
          <a className="btn" href={url} target="_blank" rel="noreferrer">
            Apri Navidrome
          </a>
          <button
            className="btn btn--danger"
            onClick={() => {
              player.clear();
              saveCredentials(null);
            }}
          >
            <Icon name="close" size={18} /> Esci
          </button>
        </div>
        {status && <p className="muted">{status}</p>}
        <NasCheck key={JSON.stringify([url,user])} client={client} />
      </div>
      <div className="panel">
        <h2>Tema</h2>
        <p className="muted">
          Automatico: pop (giallo, come il logo) quando il computer è in tema chiaro, scuro quando è in tema scuro. Pop o Scuro: sempre quello.
        </p>
        <div className="chips">
          {THEME_MODES.map(([mode, label]) => (
            <button key={mode} className={`chip ${theme === mode ? "is-on" : ""}`} onClick={() => setTheme(mode)}>
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="panel">
        <h2>Volume uguale tra i brani</h2>
        <p className="muted">
          Abbassa i brani più forti allo stesso livello degli altri (lo stesso di Spotify), con i valori di ReplayGain che Navidrome legge dai file. Album: ascoltando un
          disco restano le differenze volute, in raccolte, playlist e casuale ogni brano allo stesso livello. Brano: sempre ogni brano allo
          stesso livello. I brani senza questi valori suonano
          com'è; si scrivono con Picard (plugin ReplayGain 2.0) o rsgain.
        </p>
        <div className="chips">
          {RG_MODES.map(([mode, label]) => (
            <button key={mode} className={`chip ${rg === mode ? "is-on" : ""}`} onClick={() => player.setReplayGain(mode)}>
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="panel">
        <h2>Dissolvenza tra i brani</h2>
        <p className="muted">
          Come i DJ: negli ultimi secondi il brano che finisce si abbassa mentre il successivo parte e sale. Mai tra due brani dello stesso
          album (dal vivo e colonne sonore continue restano attaccati) e solo quando un brano finisce da solo.
        </p>
        <div className="chips">
          {CROSSFADE_CHOICES.map((sec) => (
            <button key={sec} className={`chip ${crossfade === sec ? "is-on" : ""}`} onClick={() => player.setCrossfade(sec)}>
              {sec === 0 ? "Spenta" : `${sec} s`}
            </button>
          ))}
        </div>
      </div>
      <div className="panel">
        <h2>Continua ad ascoltare</h2>
        <p className="muted">
          Finita la coda (una raccolta, un album, una playlist) la musica non si ferma: arrivano brani col mood e lo stile dell'ultimo, prima
          dalla stessa raccolta e da quelle con gli stessi artisti, poi per genere, energia e decennio. Mai quelli già sentiti o saltati in
          questo ascolto.
        </p>
        <div className="chips">
          {([true, false] as const).map((on) => (
            <button key={String(on)} className={`chip ${autoplay === on ? "is-on" : ""}`} onClick={() => player.setAutoplay(on)}>
              {on ? "Attivo" : "Spento"}
            </button>
          ))}
        </div>
      </div>
      <div className="panel">
        <h2>Aggiorna libreria</h2>
        <p className="muted">
          Hai copiato musica nuova nella cartella di Navidrome? Navidrome la rilegge da solo ogni ora; da qui lo fa subito, poi raccolte,
          preferiti e playlist si allineano. «Scansione completa» rilegge anche i file già letti: serve dopo aver sistemato i tag con
          Picard. Serve l'utente amministratore di Navidrome. Lo stesso dal tasto ⟳ accanto a «La tua libreria».
        </p>
        {scanText(lib.scan) && <p className={lib.scan.state === "error" ? "error" : "muted"}>{scanText(lib.scan)}</p>}
        <div className="actions">
          <button className="btn btn--primary" disabled={lib.scan.state === "scanning" || lib.scan.state === "syncing"} onClick={() => void updateLibrary(false)}>
            <Icon name="refresh" size={18} /> Aggiorna libreria
          </button>
          <button className="btn" disabled={lib.scan.state === "scanning" || lib.scan.state === "syncing"} onClick={() => void updateLibrary(true)}>
            Scansione completa
          </button>
        </div>
      </div>
      <div className="panel">
        <h2>Raccolte dalle cartelle</h2>
        <p className="muted">
          Come sul telefono: ogni cartella dentro quella della musica di Navidrome è una raccolta. I brani nuovi della cartella entrano da
          soli a ogni apertura; quelli tolti a mano non tornano; una raccolta eliminata non si ricrea. I file non si toccano mai.
        </p>
        {lib.collections.state === "ready" ? <p className="muted">Raccolte allineate alle cartelle ✓</p> : <CollectionsHint status={lib.collections} />}
        <div className="actions">
          <button className="btn" disabled={lib.collections.state === "syncing"} onClick={() => void syncCollections()}>
            Aggiorna ora
          </button>
          <a className="btn" href={href({ name: "cleanup" })}>
            <Icon name="trash" size={18} /> Pulizia della libreria
          </a>
          <a className="btn" href={href({ name: "trash" })}>
            <Icon name="restore" size={18} /> Brani nel cestino
          </a>
        </div>
      </div>
      <div className="panel">
        <h2>Gesti sullo schermo</h2>
        <p>Tocca la copertina nella barra del lettore per ingrandirla. Sulla copertina grande scorri a sinistra per avanzare, a destra per tornare indietro o verso il basso per chiudere il lettore.</p>
      </div>
      <div className="panel">
        <h2>Scorciatoie da tastiera</h2>
        <ul className="keys">
          <li><kbd>Spazio</kbd> riproduci / pausa</li>
          <li><kbd>Shift</kbd> + <kbd>→</kbd> / <kbd>←</kbd> brano successivo / precedente</li>
          <li><kbd>→</kbd> / <kbd>←</kbd> avanti / indietro di 10 secondi</li>
          <li><kbd>S</kbd> casuale · <kbd>R</kbd> ripeti</li>
          <li><kbd>F</kbd> "In riproduzione" a schermo intero</li>
          <li><kbd>/</kbd> cerca</li>
        </ul>
      </div>
      <div className="panel">
        <h2>Informazioni</h2>
        <p className="muted">
          BaldMusic è open source. Codice e guida all'installazione su{" "}
          <a href="https://github.com/Baldborne94/baldmusic-player" target="_blank" rel="noreferrer">
            GitHub
          </a>
          .
        </p>
      </div>
    </section>
  );
}
