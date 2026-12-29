# Il server sul PC di casa

BaldMusic legge la musica da **[Navidrome](https://www.navidrome.org)**, un server musicale open source. Gira sul PC di casa e "trasmette" i brani a telefono, tablet, browser e auto. La musica resta sul PC: niente cloud, niente abbonamenti.

```
 PC di casa                                   ovunque
┌──────────────────────┐                ┌──────────────────────────┐
│ cartella Musica      │                │ app Android ── Android Auto
│        │             │   Tailscale    │ app web (PC, tablet)      │
│   Navidrome :4533 ───┼── rete privata ┼─▶                         │
└──────────────────────┘                └──────────────────────────┘
```

Servono tre passi, da fare una volta sola.

## 1. Copia la musica sul PC

Se oggi la musica è solo sul telefono, collega il telefono al PC col cavo USB e copia la cartella `Music` (o dove tieni i file) in una cartella del PC, ad esempio `C:\Users\<tuo-utente>\Music`.

I tag (titolo, artista, album, anno) e le copertine vengono letti **dai file**: l'app mostra quello che c'è scritto dentro. Se i brani di un album compaiono come tanti album separati, o un brano del 2005 finisce negli "Anni 70", il problema è nei tag, non nell'app. Vedi [Sistemare i tag una volta per tutte](#sistemare-i-tag-una-volta-per-tutte): bastano dieci minuti e vale per telefono, PC e auto.

## 2. Installa Navidrome

### Windows (consigliato)

1. Scarica l'installer `.msi` per Windows dall'ultima [release di Navidrome](https://github.com/navidrome/navidrome/releases/latest) (`navidrome_..._windows_amd64_installer.msi`).
2. Avvialo. Quando lo chiede, indica la cartella della musica e lascia la porta `4533`. Navidrome viene installato come servizio, quindi parte da solo all'accensione del PC.
3. Apri <http://localhost:4533> e crea l'utente amministratore. **Sono le credenziali che userai in BaldMusic.**
4. Attendi la prima scansione: la libreria si riempie da sola.

Per cambiare la cartella in seguito, modifica `MusicFolder` nel file `navidrome.toml` (c'è un esempio in [`navidrome.toml`](navidrome.toml)), poi riavvia il servizio "Navidrome" da *Servizi* di Windows.

> **Il PC deve restare acceso** (o almeno non andare in sospensione) quando vuoi ascoltare da fuori. In *Impostazioni → Sistema → Alimentazione* imposta la sospensione su "Mai" quando è collegato alla corrente.

### Linux, NAS o Docker

Usa [`docker-compose.yml`](docker-compose.yml): cambia il percorso della musica e lancia `docker compose up -d`.

### Raccolte dalle cartelle anche sul PC

Sul telefono ogni cartella dentro `Music` è una **raccolta**; l'app web fa lo stesso con le cartelle della musica di Navidrome (le raccolte diventano playlist di Navidrome, quindi le vedi anche sugli altri dispositivi collegati al server). Per farlo deve sapere dove stanno i file, e Navidrome lo dice solo se glielo permetti, una volta:

1. Apri BaldMusic nel browser e collegati, così Navidrome registra il lettore.
2. In Navidrome (<http://localhost:4533>): menu in alto a destra → **Players** (in italiano *Lettori*).
3. Apri la riga con client **baldmusic**, spunta **Report Real Path** (*Mostra percorso reale*) e salva.
4. Ricarica BaldMusic: le raccolte compaiono in Home e in Libreria, e da lì funzionano anche *Pulizia* e *Brani nel cestino*.

I brani nuovi di una cartella entrano da soli nella sua raccolta a ogni apertura; quelli tolti a mano non tornano e una raccolta eliminata non si ricrea (si ricrea a mano dalla Libreria).

## Sistemare i tag una volta per tutte

Molti file scaricati da internet hanno il campo **album** uguale al titolo della canzone e un **anno** a caso. Il risultato è una libreria piena di "album" da un brano solo, con la copertina giusta ma il nome sbagliato, e decenni che non tornano. BaldMusic raccoglie questi brani sotto l'artista in *Singoli e brani sparsi*, ma il modo giusto per avere album completi, in ordine e con l'anno corretto è correggere i file.

Lo fa in automatico **[MusicBrainz Picard](https://picard.musicbrainz.org/)**, gratuito e open source: riconosce ogni brano **dall'audio** (impronta acustica), non dal nome del file, e scrive nei tag artista, album, numero di traccia, anno e copertina presi dal database MusicBrainz.

1. Installa Picard e aprilo. In *Opzioni → Opzioni → Copertine* spunta **Incorpora le copertine nei tag**.
2. Trascina nella finestra la cartella della musica (la stessa di Navidrome).
3. In alto premi **Raggruppa** (Cluster), poi **Scansiona** (Scan): Picard ascolta i file e li abbina agli album giusti. Con molte canzoni ci vuole qualche minuto.
4. Sulla destra compaiono gli album ricostruiti. Quelli **dorati** sono completi; apri a campione un paio di quelli con il punto rosso o arancione per controllare che l'abbinamento sia giusto (succede con i remix o le versioni live).
5. Seleziona tutto e premi **Salva**. Picard riscrive i tag dentro ai file: la musica non si sposta e non si perde nulla.
6. In Navidrome: in alto a destra, l'icona *Attività* (la linea a zig-zag) → **Scansione completa** (oppure il tasto ⟳ accanto a «La tua libreria» nell'app web, o aspetta la scansione automatica). Gli album si ricompongono da soli, su tutti i dispositivi.

Tre accorgimenti che evitano i casi più comuni:

- **Niente raccolte né singoli.** In *Opzioni → Metadati → Pubblicazioni preferite* lascia solo *Album* tra i preferiti e metti *Raccolta*, *Singolo*, *Dal vivo* e *Remix* tra gli scoraggiati. Senza, un brano scaricato da solo finisce nel primo "Greatest Hits" che lo contiene.
- **Mai *Cerca* su tutto.** *Cerca* abbina per titolo, non per audio, e con titoli generici sbaglia artista. Usalo solo dopo *Analizza*, sui file rimasti, con *Opzioni → Avanzate → Corrispondenze → Similarità minima per la ricerca dei file* almeno al 90%.
- **Lo stesso album due volte.** Se in Navidrome un disco compare sdoppiato (due *Mezmerize* con la stessa copertina), Picard ha abbinato brani diversi a edizioni diverse. Aggiungi `GroupAlbumReleases = true` nella sezione `[Scanner]` di `navidrome.toml` (vedi l'esempio) e riavvia il servizio: le edizioni si fondono in una scheda sola.

Se un brano resta non riconosciuto (cover amatoriali, registrazioni proprie), selezionalo e digita tu album e anno nel pannello in basso: anche quello si salva nel file.

### La musica scaricata sul telefono

I file scaricati direttamente sul telefono hanno i tag del programma da cui vengono: spesso l'album cambia da un brano all'altro dello stesso disco, manca l'artista dell'album e l'anno è il 1970 (la "data zero" dei computer). BaldMusic li mostra lo stesso, ma senza album completi né decenni giusti. Per sistemarli:

1. Collega il telefono al PC col cavo e copia la cartella della musica (di solito `Music` o `Download`) sul PC.
2. Passala in Picard come sopra e salva.
3. Ricopia i file sul telefono al posto dei vecchi (o cancella i vecchi e copia i nuovi).

Al riavvio BaldMusic rilegge solo i file cambiati e la libreria si riordina. Per vedere come l'app legge un brano: menu ⋮ → **Informazioni sul brano**. Per i doppioni tra cartelle e le anteprime di 30 secondi c'è **Pulizia della libreria** (Impostazioni o icona in Libreria): sul telefono i file vanno nel cestino di Android, sul PC nel Cestino di Windows, e in entrambi i casi si ripristinano da *Brani nel cestino*.

### Controllare i brani: rovinati, tagliati, di qualità bassa

[`controlla-brani.cmd`](controlla-brani.cmd) guarda ogni brano di una cartella (chiede quale; Invio = `E:\BalbMusic`) e scrive sul Desktop `baldmusic-controllo.txt`, diviso in tre gruppi:

- **Da riscaricare**: file rovinati (errori di lettura: salti, scricchiolii), tagliati (si fermano prima della fine), vuoti, o che non sono musica (una pagina web salvata col nome del brano).
- **Qualità bassa**: mp3 sotto 128 kbps, altri formati sotto 96 kbps, campionati sotto 32 kHz.
- **Da controllare**: anteprime di 25–35 s, brani molto corti, pochi errori di lettura, estensione sbagliata.

Si apre col doppio clic e **non cambia, sposta o cancella niente**. Per ascoltare ogni brano fino in fondo usa **ffmpeg** (lo cerca, e se manca propone di installarlo con `winget`); senza ffmpeg fa solo un controllo veloce con quello che sa Windows (durata e qualità). Con qualche migliaio di brani ci vuole una mezz'ora.

## 3. Raggiungilo da fuori casa con Tailscale

A casa, sulla stessa Wi-Fi, il server risponde su `http://<IP-del-PC>:4533` (es. `http://192.168.1.20:4533`). Fuori casa usiamo **[Tailscale](https://tailscale.com)**: una rete privata gratuita tra i tuoi dispositivi. Non si aprono porte sul router e nessun altro può vedere il server.

1. Crea un account su <https://tailscale.com> (gratis per uso personale).
2. Installa Tailscale **sul PC** e **sul telefono** (Play Store), e sul tablet se lo usi. Accedi con lo stesso account.
3. Nella [console di Tailscale](https://login.tailscale.com/admin/dns) attiva **MagicDNS** e **HTTPS Certificates**.
4. Sul PC apri il *Prompt dei comandi* ed esegui:

   ```
   tailscale serve --bg 4533
   ```

   Il comando stampa un indirizzo del tipo **`https://nome-pc.tail1234.ts.net`**: è l'indirizzo del tuo server, valido ovunque.

Quale indirizzo usare:

| Dove | App Android | App web (browser) |
|------|-------------|-------------------|
| Sul PC dove gira Navidrome | — | `http://localhost:4533` |
| Ovunque, con Tailscale attivo | `https://nome-pc.tail1234.ts.net` | `https://nome-pc.tail1234.ts.net` |
| Solo a casa, senza Tailscale | `http://192.168.x.x:4533` | — (il browser blocca l'http da una pagina https, tranne `localhost`) |

In auto il telefono usa i dati mobili: lascia Tailscale attivo in background (*Impostazioni → VPN → sempre attiva*) e la musica arriva anche lì.

### In alternativa: Tailscale Funnel

`tailscale funnel --bg 4533` rende il server raggiungibile da **internet**, senza Tailscale sui dispositivi. È comodo, ma il server diventa pubblico, protetto solo dalla password di Navidrome. Usa una password robusta. Se non ti serve, preferisci `serve`.

## Sul NAS UGREEN (NASync DXP2800)

Il NAS resta acceso sempre e consuma poco: Navidrome si sposta lì dal PC, e il PC può stare spento. Le app non cambiano. Telefono e sito si collegano al nuovo indirizzo, e i tuoi «mi piace», le playlist, gli ascolti e gli album scaricati passano da soli ai brani del NAS. L'app riconosce lo stesso brano per artista, titolo e durata, anche se sul NAS ha un altro ID.

Il DXP2800 ha **UGOS Pro**, con Docker nell'App Center. Navidrome e Tailscale girano lì dentro (Tailscale non è tra le app di UGOS, ma in Docker funziona). I nomi dei menu possono cambiare un po' con gli aggiornamenti di UGOS.

### 1. Dischi e cartelle

1. Metti i due dischi e, nella configurazione iniziale, crea il volume in **RAID 1**: i dischi sono uno la copia dell'altro, e se se ne rompe uno la musica resta. **Il RAID non è un backup** (vedi il punto 6).
2. In **File** crea due cartelle condivise:
   - `Musica`, per i brani;
   - `docker`, per i dati di Navidrome e Tailscale.

   Dentro `docker` crea le cartelle `navidrome` e `tailscale/config`.
3. Guarda il percorso vero delle due cartelle: in **File**, tasto destro sulla cartella → **Proprietà** (di solito `/volume1/Musica` e `/volume1/docker`).

### 2. Copia la musica

Dal PC, in Esplora file, scrivi nella barra `\\<IP-del-NAS>` (oppure `\\<nome-del-NAS>`) ed entra con l'utente del NAS. Poi copia in `Musica` le cartelle della musica **così come sono**: le prime cartelle diventano le raccolte, sul sito come sul telefono. Se hai già passato i file da Picard, copia quelli.

### 3. Navidrome e Tailscale in Docker

1. Nella [console di Tailscale](https://login.tailscale.com/admin/settings/keys) → **Generate auth key**. Lascia *Reusable* spento e copia la chiave (`tskey-auth-…`). È una password: tienila per te.
2. Sul NAS: **App Center** → installa **Docker**.
3. Copia [`tailscale-serve.json`](tailscale-serve.json) in `docker/tailscale/config/serve.json`, dal PC come al punto 2.
4. **Docker** → **Progetto** → **Crea**: nome `baldmusic`, e incolla [`docker-compose.nas.yml`](docker-compose.nas.yml). Prima di confermare, nel testo:
   - sostituisci `/volume1/Musica` e `/volume1/docker` con i percorsi del punto 1;
   - metti la chiave al posto di `metti-qui-la-chiave-di-tailscale`.
5. Avvia il progetto. Dopo un minuto apri `http://<IP-del-NAS>:4533`, crea l'utente amministratore e aspetta la prima scansione. Usa lo stesso nome utente del PC, così è tutto più semplice.
6. Nella console di Tailscale compare il dispositivo **nas**. Il suo indirizzo è **`https://nas.tail1234.ts.net`** (il tuo ha un altro numero): è il nuovo indirizzo del server, valido ovunque.

Per aggiornare Navidrome: **Docker** → **Progetto** → `baldmusic` → aggiorna, o ricrea il progetto con le immagini nuove. I dati restano in `docker/navidrome`.

### 4. Passa dal PC al NAS (in quest'ordine)

1. **Prima di spegnere il PC**, sul telefono: Impostazioni → Server → **Allinea adesso**. Così il telefono porta con sé cuori, playlist e ascolti fatti dal sito sul PC.
2. Sul telefono: Impostazioni → Server → **Scollega**, poi collega `https://nas.tail1234.ts.net` con l'utente del NAS. Al primo allineamento (o con **Allinea adesso**) l'app ritrova sul NAS i brani che avevi dal PC:
   - mette i cuori e crea le playlist sul NAS;
   - manda gli ascolti;
   - sposta su quei brani gli album scaricati, senza riscaricarli.

   I brani che sul NAS non ci sono restano come sono.
3. Nel sito: **Impostazioni** → **Esci** ed entra con `https://nas.tail1234.ts.net`. Le raccolte si rifanno dalle cartelle del NAS. Quelle che avevi eliminato sul PC tornano: eliminale di nuovo, una volta sola. Poi in Navidrome sul NAS attiva **Report Real Path** nel lettore *baldmusic*, come in [Raccolte dalle cartelle anche sul PC](#raccolte-dalle-cartelle-anche-sul-pc).
4. Quando tutto funziona, sul PC:
   - ferma Navidrome (servizio **Navidrome** in *Servizi* di Windows → *Disabilitato*, oppure disinstallalo);
   - esegui `tailscale serve reset`.

   La cartella della musica sul PC puoi tenerla come copia.

### 5. Musica nuova

Copia le cartelle nuove in `Musica` sul NAS. Navidrome le legge entro un'ora, oppure subito col tasto ⟳ accanto a «La tua libreria» nel sito. Le raccolte nuove compaiono da sole.

### 6. Backup

Il RAID 1 protegge da un disco rotto, non da una cancellazione sbagliata o da un guasto del NAS. Con un disco USB esterno, l'app di backup di UGOS può copiare `Musica` e `docker` ogni settimana.

### 7. Eliminare i brani dal telefono (File Browser)

Navidrome non sa cancellare i file: nessuna app che passa da lui può toglierli dal NAS. Per «Elimina dal NAS» nell'app del telefono serve **File Browser**, un secondo programma in Docker che vede la cartella condivisa. L'app non cancella mai davvero: sposta il file in **`Cestino BaldMusic`**, accanto alla cartella della musica, con le stesse sottocartelle. Navidrome non lo vede più, e per recuperarlo basta rimetterlo a posto da Esplora file (`X:\Cestino BaldMusic\…` → `X:\Musica\…`).

Serve che la musica stia in una **sottocartella** della cartella condivisa (es. `Baldmusic\Musica`), così il cestino sta fuori da quella che legge Navidrome.

1. In **File**, dentro la cartella dei dati di Docker, crea `filebrowser/database` e `filebrowser/config`.
2. **Docker** → **Progetto** → **Crea**: nome `filebrowser`, e incolla [`docker-compose.filebrowser.yml`](docker-compose.filebrowser.yml). Prima di confermare sostituisci `/volume1/Baldmusic` (la cartella condivisa che contiene `Musica`) e `/volume1/Docker` coi percorsi veri (tasto destro → **Proprietà**). Avvia.
3. **Password del primo avvio**: Docker → **Contenitore** → `filebrowser` → **Registro** (log). C'è una riga con la password creata a caso per l'utente `admin`.
4. **Tailscale**: in `serve.json` (nella cartella di configurazione di Tailscale) aggiungi la porta **8444** verso File Browser, accanto a quelle che ci sono già. Per esempio, con Navidrome sulla 8443:

   ```json
   {
     "TCP": { "443": { "HTTPS": true }, "8443": { "HTTPS": true }, "8444": { "HTTPS": true } },
     "Web": {
       "${TS_CERT_DOMAIN}:443":  { "Handlers": { "/": { "Proxy": "http://127.0.0.1:8899" } } },
       "${TS_CERT_DOMAIN}:8443": { "Handlers": { "/": { "Proxy": "http://127.0.0.1:4533" } } },
       "${TS_CERT_DOMAIN}:8444": { "Handlers": { "/": { "Proxy": "http://127.0.0.1:8090" } } }
     }
   }
   ```

   Lascia le righe che avevi già (qui la 443 è un esempio). Poi riavvia il contenitore di Tailscale.
5. Dal PC (con Tailscale) apri `https://<nome-del-nas>.<la-tua-rete>.ts.net:8444` ed entra con `admin` e la password del registro. In **Impostazioni** → **Profilo** cambiala con una tua.
6. Sul telefono: **Impostazioni** → **Server Navidrome** → **Eliminare i brani anche dal NAS**. Inserisci l'indirizzo con `:8444`, l'utente, la password e la cartella della musica come la vede File Browser (`/Musica`), poi **Collega File Browser**. La password resta sul telefono cifrata e non va nel backup.

Da lì in poi, su un brano del server: ⋮ → **Elimina dal NAS**, oppure tieni premuto, selezionane altri e tocca il cestino rosso. Il file va in `Cestino BaldMusic` ed esce da raccolte, playlist e «mi piace», sul telefono e nel sito. Navidrome rilegge la musica subito se sei l'amministratore, altrimenti entro un'ora. Il cestino non si svuota da solo: quando sei sicuro, svuotalo da Esplora file.

### 8. Fuori casa i brani ci mettono a partire

Fuori casa il telefono raggiunge il NAS con Tailscale. Se i due non riescono a parlarsi **direttamente**, i dati passano da un server di Tailscale nel mezzo (un *relay*, «DERP»): funziona, ma è lento, e ogni brano ci mette secondi a partire.

**Come capirlo.** Fuori casa, mentre il telefono suona un brano del NAS: sul NAS **Docker** → **Contenitore** → `tailscale` → **Terminale**, e scrivi `tailscale status`. Nella riga del telefono:
- `direct 1.2.3.4:41641` → collegamento diretto: la lentezza è altrove (rete del telefono);
- `relay "mil"` (o un'altra città) → passa dal relay: segui i due passi qui sotto.

`tailscale netcheck`, nello stesso terminale, dice com'è la rete di casa: con `PortMapping:` vuoto il router non apre porte da solo.

**Come rimediare.**
1. Fissa la porta di Tailscale sul NAS. Nel progetto Docker, sotto `environment:` del contenitore `tailscale`, aggiungi:

   ```yaml
   TS_TAILSCALED_EXTRA_ARGS: "--port=41641"
   ```

   e ricrea il progetto (il file del repository [`docker-compose.nas.yml`](docker-compose.nas.yml) ce l'ha già). Senza, Tailscale sceglie una porta a caso a ogni avvio.
2. Sul **router di casa** apri la porta **UDP 41641** verso il NAS (`192.168.1.13`, meglio con l'indirizzo fisso dato dal router). La voce si chiama *Port forwarding*, *Virtual server* o *NAT*. In alternativa attiva *UPnP* sul router: Tailscale apre la porta da solo.

Poi rifai `tailscale status` col telefono fuori casa: la riga deve dire `direct`. Se il tuo operatore di casa usa la *CGNAT* (indirizzo pubblico condiviso, frequente con certe fibre e FWA) la porta non si può aprire: chiedi all'operatore un indirizzo IP pubblico, spesso è gratis.

Dall'app il resoconto di **Segnala un problema** dice quanto si è aspettato: nel registro del lettore «coda nuova … (pronta in 0,4 s)» è il tempo dell'app, «atteso il server 3,2 s per «X»» quello della rete.

## Problemi comuni

| Sintomo | Causa probabile |
|---------|-----------------|
| "Server non raggiungibile" | PC (o NAS) spento o in sospensione, oppure Tailscale spento sul telefono |
| Sul NAS il dispositivo «nas» non compare in Tailscale | Chiave scaduta o già usata: creane un'altra, mettila nel progetto Docker e riavvialo; guarda i registri del contenitore `tailscale` in **Docker** → **Contenitori** |
| Fuori casa ogni brano ci mette secondi a partire | Tailscale passa da un relay invece che diretto: [Fuori casa i brani ci mettono a partire](#8-fuori-casa-i-brani-ci-mettono-a-partire) |
| "Wrong username or password" | Credenziali diverse da quelle create su <http://localhost:4533> |
| La libreria è vuota | Cartella sbagliata in `MusicFolder`, oppure la scansione non è ancora finita |
| Tanti album da un brano solo, decenni sbagliati | Tag dei file: segui [Sistemare i tag una volta per tutte](#sistemare-i-tag-una-volta-per-tutte) |
| Brani che durano 30 secondi esatti | Sono anteprime, non la canzone intera: chi li ha scaricati ha preso solo il pezzo di prova. **Pulizia della libreria** li trova e li butta nel cestino; vanno riscaricati (Picard di solito non riesce ad abbinarli) |
| Sul PC non ci sono le raccolte | Manca *Report Real Path* nel lettore *baldmusic* di Navidrome: vedi [Raccolte dalle cartelle anche sul PC](#raccolte-dalle-cartelle-anche-sul-pc) |
| L'app web non si collega ma quella Android sì | L'app web vuole l'indirizzo `https://…ts.net` (o `http://localhost:4533` sul PC stesso), non `http://192.168…` |
| Chrome chiede di "accedere ad altre app e servizi su questo dispositivo" | È la richiesta per raggiungere Navidrome su `localhost`: rispondi *Consenti* |

## Verificare la migrazione senza modificare Navidrome

In Impostazioni web → Server → Diagnostica NAS, controllare scansione, playlist visibili e preferiti. HTTP 206 indica una risposta parziale sul brano campione. Confermare la ripresa anche a metà brano. Il test richiede un byte e annulla la lettura del corpo.

Con Node 24, dalla radice del progetto, usare copie SQLite coerenti create con il backup online SQLite. Non copiare il solo file di un database attivo con WAL. Conservare le copie fuori dal repository.

```powershell
node server/verifica-nas.mjs PC.db - utente
node server/verifica-nas.mjs PC.db NAS.db utente
node --test server/verifica-nas.test.mjs
```

Il primo comando produce un inventario. Il secondo confronta lo stesso account, le playlist di proprietà per nome e sequenza, i preferiti dei brani, i conteggi e le date dell’ultimo ascolto come memorizzate. Include i brani marcati mancanti. Confronta ID MusicBrainz univoci, poi artista, titolo e durata arrotondata al secondo. Nomi duplicati e conflitti richiedono controllo manuale. I totali del catalogo sono globali.

Codice 1 per errori di lettura o account, 2 per differenze lato sorgente o sorgente vuota. Le aggiunte sul NAS sono riportate separatamente. Un esito 0 non garantisce identità dei file, cronologia evento per evento o ripristinabilità. Verificare anche backup indipendente e ripristino isolato prima di dismettere il PC.
