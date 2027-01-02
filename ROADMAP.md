# Piano di lavoro

L'obiettivo: **un player fatto bene** per telefono (anche in **Android Auto**), tablet e PC, che
riconosca gli artisti, metta i brani nell'ordine giusto e renda piacevole ascoltare la propria musica.

Si procede a piccoli passi: **una fase alla volta, una PR per voce**, ognuna con i suoi test e
provata sul telefono prima di passare alla successiva. Le voci si spuntano qui quando la PR entra in `main`.

## Da scoprire · 2 gennaio 2027

- [x] [PR #104](https://github.com/Baldborne94/baldmusic-player/pull/104) integrata in `a666889`. Nelle statistiche, suggerimenti da ascolti e brani più frequenti, con motivo, genere, titolo di partenza e ricerca. Catalogo condiviso di 17 generi. Il web considera anche il tag del genere e permette di aggiornare i conteggi dal server.
- [x] [Web](https://github.com/Baldborne94/baldmusic-player/actions/runs/53289982229) pubblicato su Pages. Sulla PR superati 295 test unitari e 39 prove Chromium. Quattro asset pubblici identici alla build locale. Ripetute con successo su Pages due prove Chromium con Navidrome simulato via HTTPS, per paginazione, aggiornamento, ricerca e cronologia vuota a 390 px.
- [x] [Android](https://github.com/Baldborne94/baldmusic-player/actions/runs/53289982199). Test core superati, inclusi ordinamento, esclusione e lettura del catalogo. APK 0.1.198 (198) pubblicato e firma verificata dalla CI. Download di 3.321.674 byte coerente con version.json, archivio integro, certificato corrispondente e catalogo incluso.
- [ ] Galaxy. Installare l’aggiornamento, aprire Statistiche → Da scoprire, controllare motivazione e altri consigli, aprire la ricerca e tornare alle statistiche. Dispositivo non disponibile durante il collaudo.

## Collaudo finale · 29 dicembre 2026

Verifiche locali su `main` a `71d706e`, distribuzione della fase 7 a `4ea2b81`. Questo riepilogo aggiorna le checklist storiche.

- [x] Android. Build release riuscita, 620 test core superati senza esclusioni. APK GitHub 0.1.196 (196) di 3.303.190 byte coerente con il manifest di aggiornamento. Firma valida e impronta invariata. Versione 0.1.196 (196) confermata via ADB sul Galaxy A53.
- [x] Android → NAS. Avvio da una raccolta, sessione Media3 in riproduzione, pausa a 6.447 ms con buffer a 74.501 ms. «Salva sul server» confermato dall’app e dal database NAS, coda prima vuota e poi salvata a 6.447 ms. Nessuna valutazione acustica.
- [x] Web. Build riuscita, 289 test e 35 prove Chromium superati. Pages risponde 200, i quattro asset coincidono per SHA-256. Superate anche due prove pubbliche con tastiera, testo al 200% e movimento ridotto nei due temi, con API simulate.
- [x] NAS. Cinque test del verificatore superati. Copia SQLite integra, nessuna riga persa rispetto a fine fase 6.3 per playlist, contenuti, annotazioni e ascolti. Confermati 85 playlist, 23 preferiti, 1.709 ascolti, 3.473 brani disponibili a catalogo e 95 segnalati mancanti. Confronto di 3.478 file con il backup senza differenze per percorso, dimensione e data, senza hash audio.
- [x] **NAS autenticato**. Il 29/12/2026 via HTTPS Navidrome ha restituito 85 playlist e 3.473 brani, scansione inattiva, ultimo `lastScan` 18/12/2026 09:42:51 UTC. Su un MP3 originale entrambi gli intervalli 0–1023 e 65536–66559 hanno restituito HTTP 206 e 1.024 byte ciascuno in 93 e 12 ms. Tempi di trasferimento, non di primo audio. Coda vuota e invariata tra le due letture.
- [x] **Test di sincronizzazione simulati**. Rieseguiti 42 test del player web e 13 del client Android, inclusi ordine, duplicati, posizione e coda assente. Sono sottoinsiemi delle suite precedenti.
- [x] **Trasferimento manuale Android → NAS → web → NAS → Android**. Chrome isolato con build locale, richieste inoltrate da Playwright alle API reali dopo un timeout della connessione diretta. Stream HTTP 206, ripresa a 6.447 ms, pausa e salvataggio a 11.474 ms. Impronta della sequenza di 19 brani invariata sul NAS. Galaxy A53 con «Coda ricevuta» e stesso brano in riproduzione a 11.474 ms, pausa finale a 13.749 ms. La coda condivisa resta al punto salvato dal web.
- [x] **Firefox su Pages ↔ Galaxy A53 tramite NAS, 29/12/2026**. Android salva a 13.749 ms. Dopo un primo errore di connessione, l’utente conferma in Firefox ripresa a 0:13–0:14 e audio regolare. Primo salvataggio web non riscontrato. Al secondo tentativo il NAS registra 49.719 ms, con impronta invariata dei 19 brani. Android mostra «Coda ricevuta», riparte a 49.719 ms e va in pausa a 53.241 ms.
- [ ] Verificare la ripetibilità a freddo e il tempo al primo audio. Se ricapita l’errore, distinguere accesso al NAS da Firefox e conferma del salvataggio. Provare i casi limite della fase 4.
- [x] **Galaxy A53 offline, 29/12/2026**. Wi-Fi e dati disattivati, nessuna rete predefinita. «Solo scaricati» conserva la coda senza download. Da una raccolta già caricata (7/7 scaricati) riprodotti due brani con cambio traccia. Ripristinate entrambe le connessioni.
- [x] **Interruzione Android**. Il cambio al brano precaricato funziona senza rete. Salto oltre il buffer da 76 a 195 secondi, attesa a 195.174 ms, ripresa automatica dopo la riconnessione, pausa a 205.849 ms.
- [x] **Firefox Playwright isolato**. Build locale con server simulato. Raccolta già caricata visibile offline, errore esplicito sulla coda e aggiornamento riuscito online. Superati anche 86 test web di libreria e player.
- [x] Blocco a 0:00 dopo la prima richiesta interrotta riprodotto e corretto localmente nella fase 7.1.
- [ ] **Dispositivi**. Completare avvio offline a freddo, modalità aereo e riavvio, pausa durante l’attesa, Bluetooth, Android Auto, ReplayGain e continuità MP3/AAC/FLAC. Provare TalkBack, lettore desktop e tablet fisico. Resta anche il confronto dell’ordinamento web con i casi di prova Kotlin.
- [ ] **Migrazione**. Il ripristino isolato della fase 6.2 è riuscito. Restano riproduzione dai client sul ripristino e decisioni sui brani assenti della fase 6.3. Lasciare le quattro tracce nel Cestino. Mantenere Navidrome PC attivo e automatico, senza scansioni forzate.

## Fase 7.1 · recupero dello stream web · 29 dicembre 2026

PR [#103](https://github.com/Baldborne94/baldmusic-player/pull/103) unita a `main` (`64d9b4c`). Superati 292 test unitari, 37 prove Chromium e 2 prove mirate Firefox.

- [x] [Distribuzione Pages riuscita](https://github.com/Baldborne94/baldmusic-player/actions/runs/52548994979). HTTP 200 e quattro asset identici per SHA-256 alla build provata sul NAS. Entrambe le regressioni Firefox superate anche su Pages usando dati simulati.
- [x] Il player conserva la richiesta di riproduzione anche se Firefox fallisce prima di ricevere i metadati. Riprova dopo 1, 2,5 e 5 secondi. Pausa e cambio brano annullano l’attesa. Esauriti i tentativi, Riproduci ricarica la sorgente anche quando il browser non segnala la pausa.
- [x] Test di regressione con Firefox isolato, NAS simulato e WAV silenzioso. Prima della modifica una sola richiesta. Dopo la modifica il tempo avanza sia al recupero automatico sia al riavvio manuale dopo quattro richieste fallite. Da `web` in PowerShell eseguire `$env:PW_FIREFOX='1'; npm run e2e -- recupero` con Firefox Playwright installato.
- [x] Firefox 155 isolato, build locale di rilascio, coda e MP3 reali dal NAS (HTTP 206). Interruzioni indotte nel solo ambiente di prova. Dopo un errore la seconda richiesta riparte a 49,719 s. Dopo quattro errori, Riproduci riesce alla quinta richiesta dalla stessa posizione.
- [x] Interruzione durante la riproduzione tramite relay locale. Ripresa automatica da 51,282 s e avanzamento fino a 57,595 s. Coda NAS di 19 brani invariata per ordine e posizione salvata. Totale 1.709 ascolti. Il test esclude le scritture, quindi resta da verificare la registrazione di un ascolto completo durante una riconnessione.

## Consolidamento · fase 1 · 28 dicembre 2026

Revisione `b9d29e9`. Il rapporto tecnico locale distingue prove locali, pubblicazione e controlli sui dispositivi. Le fasi numerate più sotto descrivono lo sviluppo originario.

- [x] Verificare build e test web, distribuzione pubblica, accessibilità del NAS e integrità del database PC.
- [x] Compilare la release Android e verificare il modulo core con JDK 21 e SDK 36.
- [ ] **Prima di qualsiasi dismissione** verificare backup di musica e dati, ripristinare in ambiente isolato e confrontare raccolte, preferiti, conteggi e date per account. Tenere attivo Navidrome sul PC.
- [ ] **Uscita dalla fase** documentare differenze residue, versioni installate e prova di ripristino. La fase 2 locale può essere collaudata indipendentemente.

## Consolidamento · fase 2 · 28 dicembre 2026

Pubblicazione verificata il 29 dicembre 2026. [PR #97](https://github.com/Baldborne94/baldmusic-player/pull/97) integrata in `main` al commit `54c8517`. Entrambi i flussi GitHub Actions sono riusciti sulla PR e dopo il merge.

- [x] [Web](https://baldborne94.github.io/baldmusic-player/) raggiungibile. Le impronte SHA-256 dei quattro asset pubblicati coincidono con la build locale.
- [x] [Android 0.1.190](https://github.com/Baldborne94/baldmusic-player/releases/tag/apk-latest) verificato al rilascio. Manifesto e APK concordano su versione e dimensione (3.303.190 byte). Firma valida con lo stesso certificato della 0.1.188. Installazione su hardware ancora da provare.

1. **Android** salva lo stato con sostituzione atomica prima e dopo ciascun blocco di 50 ascolti. Alla ripresa confronta i conteggi del NAS con quelli precedenti. Gli ascolti oltre il limite per brano restano in coda. Testati blocco interrotto, risposta persa e 51 ascolti dello stesso brano. Il confronto dei totali può essere ambiguo con ascolti simultanei da altri dispositivi o conteggi ritardati.
2. **Cache web** separata per server e utente, durata 15 minuti, massimo 1,5 milioni di caratteri per voce. Mostra il riepilogo durante la verifica e segnala dati obsoleti. Al cambio utente annulla le richieste e rimuove la cache precedente.
3. **Richieste** condivise per le playlist all'avvio. Rilettura dopo modifiche alle raccolte. Preferiti e playlist vengono comunque verificati sul server.
4. **Sincronizzazione** riusa il catalogo con scansione conclusa, data e conteggio coincidenti. Se cambiano o mancano, rilegge tutte le pagine e applica alle raccolte solo le differenze. L'aggiornamento manuale forza la lettura. Non è un download differenziale dei singoli file.
5. **Diagnostica** timeout di 20 secondi sulle richieste JSON, messaggi distinti per dispositivo offline, errore HTTP, risposta non valida e problemi di rete. Nessuna ripetizione automatica delle scritture.
6. **Misure locali** su dieci riaperture con 3.473 brani simulati, esclusa la prima inizializzazione. Prima 12 richieste, dopo 3 con cache valida (−75%) oppure 10 senza data di scansione. Mediane indicative 13,6 / 12,3 / 13,2 ms. Il simulatore non include latenza di rete, rendering o primo audio. JS principale gzip da 113,75 a 114,75 kB.

Build Android release e web riuscite. Superati 616 test core, 272 web e 31 Playwright. Il negozio 3D attende la fine della sincronizzazione prima di disporre le raccolte sugli scaffali.

- [ ] Verificare su NAS reale disponibilità di `lastScan`, spazio cache, tempi di avvio e primo audio a freddo e a caldo. Provare Firefox con rete interrotta.
- [ ] Provare allineamenti ripetuti e concorrenti su telefono, tablet e Android Auto dopo cambio rete, risposta persa e riavvio. Verificare backup e migrazione prima di dismettere il PC.

## Consolidamento · fase 3 · 29 dicembre 2026

Pubblicata con [PR #98](https://github.com/Baldborne94/baldmusic-player/pull/98), commit `624ac1b`. GitHub Actions completate sulla PR e su main. Superati 619 test Android core, 282 web e 31 Playwright con server simulato.

- [x] Verificati i quattro asset di GitHub Pages tramite SHA-256 e il riferimento al nuovo script nella pagina pubblica.
- [x] Verificato APK 0.1.192 (3.303.190 byte), versione e dimensione coerenti con il manifesto, firma valida e stesso certificato della 0.1.190.
- [x] In Chrome locale il player ha avviato, messo in pausa e ripreso flussi silenziosi MP3, AAC e FLAC. La prova verifica decodifica e comandi senza valutare la resa sonora.

- **Android**. Media3 ritenta le letture HTTP interrotte per connessione, timeout e risposte 408, 500, 502, 503 e 504. Attese di 0,5, 1, 2 e 4 secondi. Nessun nuovo tentativo per 401, 403, 404, 416 e 429. I test core verificano la strategia di attesa.
- **Web**. In caso di errore di rete del lettore, fino a tre tentativi dopo 1, 2,5 e 5 secondi, riprendendo dalla posizione nota. Pausa, cambio brano e svuotamento della coda annullano il recupero. Un precaricamento fallito viene scartato.
- **Livelli audio**. Web e Android ignorano guadagni non finiti e usano il picco ReplayGain alternativo quando manca quello principale. Rimangono invariati il riferimento, la modalità disattivata e i file originali.
- **Dissolvenza web**. Il volume agisce subito su entrambi i brani. Il silenzio resta impostato alla riapertura. La ricerca nel brano termina la sovrapposizione e i secondi della traccia uscente non vengono attribuiti a quella entrante.

### Collaudo da completare

- [ ] Su rete reale interrompere lo stream durante un brano, ripristinare la rete e verificare posizione, coda e conteggio. Ripetere mettendo in pausa durante l'attesa.
- [ ] Su Firefox, telefono e Android Auto ascoltare MP3, AAC e FLAC con e senza ReplayGain. Controllare i passaggi tra tracce consecutive di un album dal vivo, i picchi e il volume durante le dissolvenze.
- [ ] Provare con cuffie Bluetooth, cambio Wi-Fi/rete mobile e timer di spegnimento. Registrare eventuali pause e differenze di livello sulla versione distribuita.

## Consolidamento · fase 4 · 29 dicembre 2026

Pubblicata con [PR #99](https://github.com/Baldborne94/baldmusic-player/pull/99), commit `c2d983f`. GitHub Actions riuscite sulla PR e dopo il merge su main.

- [x] [GitHub Pages](https://baldborne94.github.io/baldmusic-player/) risponde con HTTP 200. I quattro file pubblicati coincidono con la build locale per SHA-256. HTML aggiornato.
- [x] [APK 0.1.194](https://github.com/Baldborne94/baldmusic-player/releases/tag/apk-latest) verificato al rilascio. Manifesto e pacchetto concordano su versione e dimensione (3.303.186 byte). Firma valida, stesso certificato della 0.1.192.

- In Impostazioni usare **Salva sul server** sul dispositivo di partenza e **Riprendi dal server** sul secondo, con lo stesso account Navidrome. Il salvataggio sostituisce la coda condivisa dell’account. La ripresa sostituisce quella locale e avvia la musica. Mettere in pausa il primo dispositivo se necessario.
- Web e Android usano savePlayQueue e getPlayQueue. Trasferiscono il brano corrente, la posizione in millisecondi e i successivi in ordine di lista, fino a 100 brani del server in totale. Sono esclusi file locali, podcast e impostazioni del lettore.
- Android **Solo scaricati** ricostruisce la coda restante dai download disponibili e conserva la posizione se il brano attuale è scaricato. Se la selezione è vuota lascia la coda invariata. La scansione interna esclude i file audio vuoti.
- Web offline mostra l’ultimo riepilogo di playlist e preferiti dell’account anche oltre i 15 minuti. La riproduzione web richiede ancora la rete.
- Build web e Android release riuscite. Superati 620 test core, 285 web e 31 Playwright al primo tentativo nel collaudo finale. Nelle prove precedenti si erano verificati errori intermittenti di caricamento su localhost.
- Sul sito pubblicato due sessioni Chrome isolate con Navidrome simulato e WAV silenzioso con HTTP Range hanno mantenuto ordine, duplicati e posizione. Senza Range la prova locale è ripartita da zero. Con server simulato disconnesso e browser segnalato offline, il sito ha mostrato playlist e preferiti sintetici dalla cache di un’ora prima.
- Il NAS reale ha risposto via HTTPS richiedendo autenticazione. Nessuna modifica alla coda personale. Servizio Navidrome del PC verificato attivo e automatico.

### Collaudo da completare

- [ ] Completare le prove reali con duplicati intenzionali, un solo brano, cambio account, coda assente e rete interrotta. HTTP Range e ripresa bidirezionale verificati nel collaudo finale.
- [ ] Provare Android in modalità aereo con download misti, memoria esterna e riavvio. Verificare su Firefox il riepilogo offline e il successivo aggiornamento online.
- [x] Navidrome PC mantenuto attivo. Confronto e ripristino documentati nelle fasi 6.1–6.3, con residui nel collaudo finale.

## Consolidamento · fase 5 · 29 dicembre 2026

Pubblicata con [PR #100](https://github.com/Baldborne94/baldmusic-player/pull/100), commit `1652d48`. GitHub Actions riuscite sulla PR e su main. Android e NAS invariati.

- Toccando la copertina nella barra si apre il lettore a schermo intero. Fino a 1180 px Testo e Coda aprono direttamente la vista scelta. Oltre questa larghezza resta disponibile il pannello laterale del PC.
- Sulla copertina grande scorrere a sinistra per avanzare, a destra per il comando Precedente, verso il basso per chiudere. I gesti brevi o diagonali vengono ignorati. Istruzioni in Impostazioni.
- Comandi del lettore più grandi, riproduzione diretta dalla coda, chiusura con Esc e annullamento del trascinamento della posizione se il tocco viene interrotto.
- Build web riuscita. Superati 285 test unitari e 33 Playwright al primo tentativo. Chrome con server simulato, due nuove prove touch e sette dimensioni da 375 a 1280 px di larghezza. I test dei gesti simulano la riproduzione.
- [x] Pages risponde HTTP 200. SHA-256 dei quattro asset uguali alla build locale. Entrambe le prove tablet superate sul sito pubblico con simulatore HTTPS. Chrome bloccava il simulatore HTTP per contenuto misto.
- [ ] Provare su tablet fisico in Safari e Chrome, con rotazione, schermo diviso, testo sincronizzato, coda e audio dal NAS. Tenere attivo Navidrome sul PC.

## Consolidamento · fase 6 · 29 dicembre 2026

Pubblicata con [PR #101](https://github.com/Baldborne94/baldmusic-player/pull/101), commit 52a4059. GitHub Actions riuscite sulla PR e su main. Android invariato alla 0.1.194.

- Diagnostica NAS nelle impostazioni web. Stato scansione, playlist, preferiti e verifica HTTP Range su un brano campione.
- Confronto SQLite in sola lettura per account, inclusi brani mancanti, ambiguità, ordine e duplicati delle playlist, preferiti, conteggi e ultima data. Istruzioni in server/README.md.
- Build web riuscita, 289 test unitari web, 33 Playwright e 5 test del confronto superati. Inventario PC verificato. Il servizio Windows è attivo ma la radice della libreria non risulta accessibile e il database segnala tutti i brani mancanti.
- [ ] Controllare radice e accessi PC senza forzare scansioni. Per gli scarti e il ripristino vedere la fase 6.1.
- [x] Confronto in sola lettura per lo stesso account, con copia temporanea NAS di database e WAL, verifica dei byte e controllo integrità SQLite riusciti. Migrazione incompleta per disponibilità dei brani, playlist e ascolti. Conservare i preferiti e le aggiunte del NAS.
- [x] Pages HTTP 200, SHA-256 dei quattro asset uguali alla build locale. Diagnostica collaudata su Pages con server simulato per HTTP 206, 200 e 403.
- [ ] Verificare anche il pulsante Diagnostica NAS nei client. API autenticate e ripresa bidirezionale provate nel collaudo finale. Tenere attivo il servizio PC.

## Consolidamento · fase 6.1 · 29 dicembre 2026

Intervento sui dati, senza nuova release. Backup privato fuori dal repository. Il servizio Windows resta attivo.

- [x] Database SQLite autonomi PC e NAS prima del recupero, nuova copia NAS dopo. Verificati DB e WAL del NAS, integrità SQLite e riapertura di copie isolate. Esportate le playlist PC in ordine.
- [x] Copia della cartella Musica, inclusi file nascosti. Confronto Robocopy senza differenze e impronte SHA-256 calcolate sulla copia. Tutti i brani attivi del NAS trovati per percorso e dimensione.
- [x] Recupero via API autenticata dei soli ascolti univoci a conteggio zero con data originale e di una playlist completa in una lista separata. Controllo sul database successivo senza perdite di eventi, variazioni dei preferiti o modifiche alle playlist originali.
- [ ] Verificare i casi non univoci nei rapporti privati, senza rieseguire il piano né sommare alla cieca gli ascolti. Conservare i brani marcati mancanti finché non sono chiariti.
- [ ] Provare il ripristino completo del servizio in un ambiente separato e la riproduzione dai client prima di qualsiasi dismissione.

## Consolidamento · fase 6.2 · 29 dicembre 2026

- [x] Nuovo backup NAS prima della riconciliazione. DB e WAL ricontrollati byte per byte, copia SQLite autonoma con controllo di integrità riuscito.
- [x] Avviata una seconda istanza portatile della versione NAS 0.65.0 con checksum verificato, indirizzo di loopback e cartella dati dedicata. Ripristinati database della fase 6.1 e copertine. Verificate le impronte della copia della musica e decodificati campioni MP3, FLAC e M4A. Il database del servizio Windows non è stato sostituito.
- [x] Analizzate le corrispondenze residue per percorso, tag, durata e dimensione. Risolti duplicati con contenuti identici verificati via SHA-256. Escluse le sequenze già presenti o incomplete. Rapporti e piano privati fuori da Git.
- [x] Prova autenticata su copia isolata con lettura di un flusso audio e inserimento di sette eventi storici. Date recenti preservate. Istanza temporanea chiusa, servizio PC attivo.
- [x] Recuperati sul NAS sette eventi con data originale e due playlist separate da 30 e 7 brani. Verificati ordine, integrità SQLite e conservazione di eventi, voci delle playlist e preferiti precedenti.
- [x] Analizzate le 44 playlist residue nella fase 6.3. Tenere attivo il servizio PC.

## Consolidamento · fase 6.3 · 29 dicembre 2026

- [x] Risolti dieci riferimenti tramite cartella, metadati, durata e dimensione. Esportate 44 sequenze M3U8 locali con i brani disponibili. Di queste 35 coincidono con sequenze NAS al netto delle assenze e tre sono già contenute in liste più lunghe nello stesso ordine.
- [x] Aggiunte quattro playlist separate senza anteprime, per 215 voci in ordine. Due ulteriori sequenze distinte con brani completi cestinati restano solo nel backup. Nessun ripristino dal Cestino alla libreria.
- [x] Backup SQLite prima e dopo, integrità verificata. Conservati eventi, preferiti, playlist e riferimenti originali.
- [ ] Valutare nuove copie autorizzate dei brani desiderati. Non attribuire l’ascolto residuo a una versione diversa. Conservare il servizio PC.

## Consolidamento · fase 7 · 29 dicembre 2026

Pubblicata con [PR #102](https://github.com/Baldborne94/baldmusic-player/pull/102), commit `4ea2b81`. GitHub Actions web e Android riuscite sulla PR e dopo il merge su main.

- [x] [GitHub Pages](https://baldborne94.github.io/baldmusic-player/) HTTP 200. I quattro asset coincidono per SHA-256 con la build locale. Entrambe le prove di accessibilità ripetute con successo in Chrome sul sito pubblico con dati simulati HTTPS.
- [x] [Android 0.1.196](https://github.com/Baldborne94/baldmusic-player/releases/tag/apk-latest) verificato al rilascio. Manifesto e APK concordano su versione e dimensione (3.303.190 byte). Firma valida, stesso certificato della 0.1.194.

- Android espone a TalkBack scheda selezionata, stati di ripetizione, casuale e caricamento, posizione e durata. La barra di avanzamento occupa 48 dp e la navigazione inferiore può crescere con il testo. Maggiore contrasto per i testi sincronizzati.
- Web con focus visibile, ritorno al pulsante di apertura dopo Esc, righe sincronizzate utilizzabili da tastiera, annunci del brano e valori leggibili degli slider. Testi ridimensionabili e movimento ridotto nel lettore.
- Build web e Android release riuscite con 620 test core, 289 unitari web e 35 Playwright superati. Due nuove prove Chrome a 768 × 900 con testo al 200% nei temi pop e scuro verificano anche il contrasto minimo 4,5:1 sulla riga inattiva campione. Il primo ciclo ha rilevato un problema di ritorno del focus, corretto e verificato.
- [ ] Verificare sul telefono TalkBack, caratteri grandi, orientamento orizzontale e contrasto con copertine diverse. Provare un lettore di schermo desktop e la navigazione su tablet.

## Come si usa BaldMusic oggi

- **Il NAS ospita la libreria condivisa**. Android mantiene anche file locali e download offline.
- **Sul PC i file sono passati da Picard**: i tag sono buoni e completi (artista dell'album, numeri di
  traccia e disco, anno originale, tipo di uscita, ID MusicBrainz, ReplayGain se calcolato).
  Il lavoro vero è **leggerli tutti** e usarli bene.
- **Sul telefono no**: i file sono scaricati lì, divisi in cartelle per playlist, con tag poveri (album
  diverso da brano a brano, anno 1970, niente ReplayGain). Lì contano le cartelle, la pulizia e il volume
  misurato dall'app.
- **ReplayGain sì**: volume uniforme tra un brano e l'altro, letto dai tag. Non è un effetto: il suono
  resta quello del file, cambia solo il volume, di una quantità fissa per brano o per album.

Quindi, dispositivo per dispositivo:

| Dispositivo | App | Da dove legge la musica |
|-------------|-----|-------------------------|
| Telefono, Android Auto e tablet Android | App Android | MediaStore, download e Navidrome. Verificare il server scelto su ogni dispositivo |
| PC e tablet via browser | App web | Navidrome sul NAS via HTTPS e Tailscale |
| PC Windows | Navidrome locale | Istanza precedente attiva per confronto |

> **Principio**: sul telefono la musica si organizza in **cartelle** (Music/Disney Italia, Music/Movie
> Soundtracks…) e l'app segue quelle. Le cartelle diventano **raccolte** modificabili e vengono per
> prime ovunque (Home, Libreria, Cerca, Android Auto). Album, artisti e decenni dai tag restano come
> secondo modo di sfogliare, e migliorano quanto più i tag sono buoni.
>
> Ogni volta che carichi musica nuova si guarda insieme come è disposta nelle cartelle (uno screenshot
> della cartella Music basta) e si sistema l'app perché la mostri nel modo migliore.

## Dove siamo

Fatto e in uso: app Android nativa con Android Auto, app web stile Spotify, server Navidrome
raggiungibile con Tailscale; raccolte dalle cartelle su telefono e PC; tag di Picard letti per intero
(artisti, album, dischi, tipo di uscita, anno originale); volume uguale (ReplayGain o misurato);
dissolvenza tra i brani; pulizia e cestino; coda che riparte da dov'era; tablet con libreria affiancata;
aggiornamenti dall'app con le novità. I punti ancora aperti:

| Area | Oggi | Cosa manca |
|------|------|------------|
| **Tag sul telefono** | L'app li legge tutti; "Salute della libreria" dice quali file sistemare e "Riconosci i brani" li riconosce dal suono (AcoustID) | Scrivere i tag riconosciuti dentro i file, per averli anche sul PC (oggi valgono solo nell'app) |
| **Android Auto** | Raccolte, lettere, voce, cuore/casuale/ripeti | Prova completa in macchina e col Desktop Head Unit (fase 4) |
| **Senza pause tra i brani** | ExoPlayer è gapless; sul PC il brano dopo si carica in anticipo | Da sentire a orecchio sul telefono con album dal vivo (fase 3) |
| **Telefono e PC** | Sincronizzazione implementata | Verificare i dati migrati e la ripresa dopo interruzioni |

## Fase 0 — Fondamenta

Prima di toccare artisti e ordinamenti, la logica deve diventare testabile.

- [x] **Pulizia**: tolti `maxBitRate` e il paragrafo sulla conversione da `server/README.md`; lo streaming chiede a Navidrome `format=raw`, cioè sempre il file originale.
- [x] **Catalogo locale in `:core`**: raggruppamento e ordinamento della musica del telefono stanno in `LocalCatalog` (puro, testato); `LocalSource` legge solo MediaStore.
- [x] **Test delle regole attuali** (`LocalCatalogTest`): album e singoli, dischi e tracce, artisti, recenti, decenni, cartelle, ricerca, radio, mix. Hanno già trovato un difetto: un brano in una raccolta finisce tra i "singoli" del suo artista (lo sistema la fase 1).

## Fase 1 — Leggere i tag di Picard e riconoscere gli artisti

Il principio resta quello di `CLAUDE.md`: **la cura vera sono i tag**. Con i file già passati da Picard,
l'app deve solo leggerli tutti, non inventare euristiche.

- [x] **Lettore di tag sul telefono** (`TagScanner`, con gli estrattori di Media3 già inclusi): alla prima apertura si leggono i tag completi di ogni file (MP3, FLAC, M4A, Ogg/Opus) e si salvano in un indice; poi si rileggono solo i file nuovi o modificati. Campi: artista dell'album, artisti uno per uno, tipo di uscita, anno originale, ID MusicBrainz, titolo del disco, ReplayGain (salvato, si userà in fase 3).
- [x] **Artisti riconosciuti per ID**: se c'è l'ID MusicBrainz dell'artista, quello decide chi è chi (due artisti omonimi restano due, lo stesso artista scritto in modi diversi resta uno). Senza ID: nome normalizzato (maiuscole, spazi, accenti).
- [x] **Artista dell'album**: un album appartiene al suo artista dell'album; i brani con ospiti restano dentro l'album e compaiono anche nella pagina dell'ospite, sotto "Compare in".
- [x] **Artisti multipli**: dai tag multi-valore di Picard (`ARTISTS`, anche in ID3 v2.3 dove sono uniti da "/": si separano solo se tornano col numero di ID); nei tag senza Picard si separa solo su separatori non ambigui (`;`, `/`, ` feat. `, ` ft. `) e sugli ospiti nel titolo ("(feat. X)"). "Simon & Garfunkel" e "AC/DC" restano interi.
- [x] **Album = gruppo di pubblicazione MusicBrainz** (le edizioni diverse dello stesso disco si fondono), oppure artista dell'album + titolo: lo stesso album in due cartelle è una scheda, "Greatest Hits" di due artisti sono due schede.
- [x] **Tipo di uscita**: un singolo resta tra i singoli anche con il lato B, sul telefono e da Navidrome. EP, live e raccolte dello stesso artista divisi in discografia: fase 2.
- [x] **Dischi di artisti vari**: album con il flag compilation, artista dell'album "Various Artists" o (senza tag) più artisti nello stesso disco stanno tra gli album con "Artisti vari"; i loro artisti li ritrovano in "Compare in".
- [x] **Navidrome (PC)**: `releaseTypes` e `originalReleaseDate` di OpenSubsonic nell'app web e nel telefono (singoli fuori dagli album, anno originale in discografia). Gli artisti multipli li gestisce già Navidrome. Restano per le fasi successive `sortName` (fase 2) e `replayGain` (fase 3).

- [x] **Raccolte dalle cartelle**: ogni cartella in cui hai organizzato la musica sul telefono è una raccolta modificabile (aggiungi, togli, rinomina, elimina), che si aggiorna da sola quando arrivano file nuovi.

- [x] **Eliminare dal telefono**: un brano o una raccolta intera finiscono nel cestino di Android (recuperabili per 30 giorni), con doppia conferma; spariscono da raccolte, preferiti e playlist.

- [x] **Pulizia della libreria**: doppioni tra le cartelle (si tiene una copia, le raccolte non perdono il brano) e anteprime di 30 secondi, da buttare nel cestino.

- [x] **Raccolte che seguono le cartelle**: rinominando o spostando una cartella sul telefono la raccolta resta la stessa (nome, ordine, cuori e ascolti), anche se Android dà ai file ID nuovi.
- [x] **Raccolte più comode**: riordinare trascinando, ordinare per titolo o artista, selezione multipla (aggiungi, togli, elimina), copertina a mosaico.

- [x] **Brani nel cestino**: ripescare i brani buttati (entro 30 giorni) e rimetterli al loro posto nelle raccolte.

## Fase 2 — L'ordine giusto

- [x] **Brani di un album**: disco → traccia dai tag; senza il tag, il numero nel nome del file ("03 - Titolo.mp3", "1-03 Titolo", `FileNames`), mai quello che fa parte del titolo o dell'artista.
- [x] **Album su più dischi**: intestazione "Disco 1", "Disco 2" col titolo del disco se c'è, sul telefono, nel web e in Auto.
- [x] **Ordine alfabetico come una persona** (`ArtistNames.sortKey`): nomi di ordinamento di Picard, accenti con la loro lettera, articoli ignorati ("The", "Il", "La", "Lo", "L'", "I", "Gli", "Le"); intestazioni A–Z negli elenchi, anche in Auto; sul telefono lettere a lato per saltare a una lettera (`LetterIndex`, `LetterRail`).
- [x] **Discografia**: Album, EP, Singoli, Raccolte, Live, Compare in; ognuna dal più recente. L'**anno originale** è già usato (fase 1) per album, decenni e ordine.
- [ ] **Web allineato**: stesse regole nell'app web dove Navidrome non ordina già lui, verificate con la stessa libreria di prova in JSON (casi difficili: feat., raccolte, accenti, articoli, dischi multipli, album omonimi) usata dai test Kotlin.

## Fase 3 — Ascoltare bene

- [x] **ReplayGain**: impostazione *Album* (predefinita: dentro un disco le differenze volute restano), *Brano* (per mix e casuale) o *Spento*. Sul telefono dai tag letti in fase 1, nel web dal campo `replayGain` di Navidrome. Senza tag il brano suona com'è. Si abbassa e basta, mai oltre il picco: niente distorsione.
- [x] **Volume misurato sul telefono**: per i file senza ReplayGain l'app misura il volume da sola (EBU R128), una volta per file, in sottofondo mentre il telefono è in carica.
- [x] **Coda salvata per intero**: riaccendendo l'auto (o dalla notifica dopo un riavvio) riparte la stessa coda, dallo stesso punto, con casuale e ripeti.
- [x] **Dissolvenza tra i brani** (chiesta dall'utente al posto delle pause): Spenta/3/6/9/12 s, mai dentro lo stesso album, sul telefono, in Auto e sul PC.
- [ ] **Senza pause tra i brani** (gapless) negli album dal vivo e nei concept: verificare con MP3, AAC e FLAC. Sul telefono ExoPlayer lo fa già; sul PC il brano dopo si carica in anticipo (pausa da ~25 a ~5 ms in prova, molto di più in rete). Resta da sentire a orecchio sul telefono.

## Fase 4 — Android Auto fatto bene

- [x] **Comandi vocali per le raccolte**: "Ok Google, metti (la raccolta) Movie Soundtracks su BaldMusic".
- [ ] Prova completa con il **Desktop Head Unit** (l'emulatore di Android Auto) e in macchina: guida per installarlo sul PC, `android/tools/avvia-dhu.cmd` e checklist (avvio a freddo, ripresa, voce, cuore, timer, senza rete, notte, manopola, librerie grandi) pronte in `COLLAUDO.md`; resta da farla.
- [x] Elenchi lunghi: Auto mostra pochi elementi per volta; artisti e album raggruppati per lettera, "Più ascoltati" e "Ascoltati di recente" in cima.
- [x] Tasti **casuale** e **ripeti** accanto al cuore.
- [x] **Timer di spegnimento dall'auto**: un tasto nella barra, un tocco per passo (15, 30, 60 minuti, fine brano, spento).
- [x] **Continua ad ascoltare**: finita una raccolta o un album la musica va avanti con brani simili invece di fermarsi (si spegne nelle Impostazioni).
- [x] Discografia divisa per tipo (fase 2) anche in Auto.

## Fase 5 — Tablet e PC

- [x] **Tablet Android**: da 600dp di larghezza le schede stanno in una barra a sinistra; da 900dp (tablet in orizzontale) la coda resta fissa a destra mentre suona qualcosa. "In riproduzione" ha i comandi in una colonna centrale. Si adatta da solo anche a schermo diviso.
- [x] **Tablet in orizzontale**: nella Libreria l'elenco resta a sinistra e quello che apri compare accanto; il pannello di destra mostra la coda o il testo del brano.
- [x] **Raccolte anche sul PC**: le cartelle della musica di Navidrome diventano raccolte (playlist di Navidrome) come sul telefono, prima di tutto in Home e in Libreria. Serve «Mostra percorso reale» nel lettore *baldmusic* di Navidrome.
- [x] **Pulizia anche sul PC**: anteprime e doppioni come sul telefono; il browser non tocca i file, quindi l'app prepara uno script che li sposta nel Cestino di Windows, e le raccolte passano prima alla copia tenuta.
- [x] **Web come il telefono**, dopo le raccolte: riordinare e ordinare le playlist, selezione di più brani, informazioni sul brano.
- [x] **App web sul PC**: elenchi lunghi veloci anche con migliaia di brani; trascinare uno o più brani su una raccolta, una playlist o "Brani che ti piacciono" nella barra laterale.
- [x] **Brani nel cestino anche sul PC**: l'app ricorda i file che ha mandato nel Cestino di Windows e prepara uno script che li rimette al loro posto; tornano nella loro raccolta al posto della copia tenuta.
- [x] **App web sul tablet**. Comandi touch, gesti e lettore a schermo intero pubblicati nella fase 5 di consolidamento.

## Fase 6 — Supporto NAS

Le spunte indicano funzionalità integrate nel codice. La verifica della migrazione reale è nella fase di consolidamento.

- [x] **Guida per il NAS** in `server/README.md`: Navidrome sul NAS (Docker), Tailscale, spostare la musica.
- [x] **Preferiti e playlist uguali ovunque**: quelli del telefono finiscono anche su Navidrome; i brani presenti sia sul telefono sia sul server sono riconosciuti come uno (ID MusicBrainz del brano, o artista + titolo + durata).
- [x] **Scaricare per l'offline**: album e playlist del NAS salvati sul telefono, per la macchina e i posti senza rete. Si scarica il file originale.
- [x] **Statistiche unite** con gli ascolti dal web (scrobble di Navidrome).

## Fase 7 — Rifinitura

- [x] **Riconoscere i brani dal suono**: per i file mai passati da Picard l'app calcola l'impronta acustica (Chromaprint, come fpcalc) e chiede ad AcoustID titolo, artista, album, anno e traccia veri da MusicBrainz; le proposte si controllano cartella per cartella e valgono solo applicate, senza toccare i file.
- [x] **Copertine vere per i brani riconosciuti**: dopo «Applica» album e brani mostrano la copertina del disco da Cover Art Archive (senza rete, o se l'archivio non ce l'ha, quella del file).
- [x] **I tuoi mix anche in Android Auto**: «Riscopri» (brani che ti piacevano e non senti da due mesi), «Per la macchina» (i tuoi preferiti di sempre), mix casuale, degli artisti più ascoltati e dei decenni, uguali in Home e in Auto; cambiano ogni giorno.
- [x] **Salute della libreria**: cartella per cartella, i file con tag da sistemare (album diverso per ogni brano, senza album, unico brano del disco, numero di traccia mancante o doppio, anno mancante o 1970) e perché un brano è tra gli sparsi; quanti non sono mai passati da Picard. I **brani di 30 secondi** li trova la Pulizia.
- [x] **Backup della tua musica**: preferiti, playlist, raccolte e ascolti in un file (a mano, o in automatico in Download/BaldMusic, che resta dopo la disinstallazione); su un telefono nuovo i brani si ritrovano per cartella, titolo e durata.
- [x] **Prestazioni con librerie grandi** (provate con 20.000 brani): artisti da 5,6 s a 0,2 s la prima volta, elenchi riaperti subito, cuore di ogni riga senza scorrere i preferiti; il telefono rilegge la musica solo quando Android dice che i file sono cambiati, non ogni 30 secondi. Resta da sentirla sul telefono vero (`C-11`).
- [x] **Testi anche senza rete**: in carica col Wi‑Fi l'app scarica in anticipo i testi dei brani più ascoltati, dei preferiti, delle raccolte e poi di tutto il telefono.
- [x] **Note di versione e aggiornamenti dall'app**: ogni APK pubblica in `apk-latest` anche `version.json` con le novità (i titoli delle PR unite); l'app avvisa in Home, scarica e installa sopra con la conferma di Android, e dopo l'aggiornamento mostra cosa c'è di nuovo.
- [x] Rifiniture di accessibilità pubblicate. Verifiche su hardware ancora aperte nel consolidamento 7.
- [x] **Segnala un problema**: l'app salva le chiusure improvvise e annota i brani che non partono; dalle Impostazioni (o dal riquadro in Home dopo una chiusura) si manda un resoconto senza password, per correggere quello che si trova provando l'app.

## Cosa non faremo

Scelte già prese (vedi `CLAUDE.md`): niente equalizzatore, effetti, velocità o bitrate ridotto
(il ReplayGain è ammesso: solo volume, dai tag); niente backend nostro dove Navidrome basta;
niente app WebView per Android (Auto non le vede).
