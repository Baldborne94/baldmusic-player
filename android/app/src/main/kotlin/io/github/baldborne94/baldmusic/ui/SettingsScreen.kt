package io.github.baldborne94.baldmusic.ui

import android.content.Intent
import android.net.Uri
import android.provider.Settings as AndroidSettings
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowRight
import androidx.compose.foundation.background
import androidx.compose.material.icons.automirrored.rounded.QueueMusic
import androidx.compose.material.icons.rounded.Album
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Dns
import androidx.compose.material.icons.rounded.Favorite
import androidx.compose.material.icons.rounded.MusicNote
import androidx.compose.material.icons.rounded.NewReleases
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material.icons.rounded.PhoneAndroid
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Shuffle
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.produceState
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.media3.common.MediaItem
import io.github.baldborne94.baldmusic.app
import io.github.baldborne94.baldmusic.core.library.LibraryNode.Kind
import io.github.baldborne94.baldmusic.core.library.AppTheme
import io.github.baldborne94.baldmusic.core.library.Crossfade
import io.github.baldborne94.baldmusic.core.library.MediaId
import io.github.baldborne94.baldmusic.core.library.ReplayGainMode
import io.github.baldborne94.baldmusic.core.library.RemoteSource
import io.github.baldborne94.baldmusic.core.subsonic.Credentials
import io.github.baldborne94.baldmusic.core.subsonic.SubsonicClient
import io.github.baldborne94.baldmusic.data.LyricsWorker
import io.github.baldborne94.baldmusic.library.LocalSource
import io.github.baldborne94.baldmusic.library.LoudnessWorker
import io.github.baldborne94.baldmusic.playback.kind
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

@Composable
fun SettingsScreen(vm: PlayerViewModel) {
    val context = LocalContext.current
    val settings = context.app.settings
    val scope = rememberCoroutineScope()
    var creds by remember { mutableStateOf(settings.credentials) }
    // Dopo un ripristino dal backup indirizzo e utente ci sono già: manca solo la password.
    var url by rememberSaveable { mutableStateOf(creds?.url ?: settings.savedServer?.first ?: "") }
    var user by rememberSaveable { mutableStateOf(creds?.user ?: settings.savedServer?.second ?: "") }
    var password by rememberSaveable { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var status by remember { mutableStateOf<String?>(null) }

    Column(
        Modifier
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        val ui = LocalUi.current
        var lyricsOnline by remember { mutableStateOf(vm.lyricsOnline) }
        ThemeSetting()
        Text("Ascolto", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
        SettingsLink("Le tue statistiche", "Quanto ascolti, i tuoi artisti e brani preferiti") { ui.push(Screen.Stats) }
        SettingsLink("Pulizia della libreria", "Doppioni e anteprime di 30 secondi da buttare") { ui.push(Screen.Cleanup) }
        SettingsLink("Salute della libreria", "Quali file hanno i tag da sistemare, cartella per cartella") { ui.push(Screen.Health) }
        SettingsLink("Riconosci i brani", "Titolo, artista, album e anno veri dal suono (AcoustID), senza toccare i file") { ui.push(Screen.Recognize) }
        val sendReport = rememberSendProblemReport()
        SettingsLink("Segnala un problema", "Manda cosa è successo (errori, versione, telefono; niente password) a chi sviluppa l'app") { sendReport() }
        if (android.os.Build.VERSION.SDK_INT >= 30) {
            SettingsLink("Brani nel cestino", "Ripesca i brani buttati negli ultimi 30 giorni") { ui.push(Screen.Trash) }
        }
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text("Testi da internet", fontWeight = FontWeight.SemiBold)
                Text("Cerca i testi sincronizzati su LRCLIB. Spento: solo quelli già scaricati.", color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodySmall)
            }
            androidx.compose.material3.Switch(
                checked = lyricsOnline,
                onCheckedChange = { lyricsOnline = it; vm.lyricsOnline = it },
                colors = androidx.compose.material3.SwitchDefaults.colors(checkedTrackColor = Accent),
            )
        }
        if (lyricsOnline) OfflineLyrics()
        ReplayGainSetting()
        CrossfadeSetting()
        var continueListening by remember { mutableStateOf(context.app.settings.continueListening) }
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text("Continua ad ascoltare", fontWeight = FontWeight.SemiBold)
                Text(
                    "Finita una raccolta, un album o una playlist, va avanti con musica simile invece di fermarsi (anche in Android Auto).",
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    style = MaterialTheme.typography.bodySmall,
                )
            }
            androidx.compose.material3.Switch(
                checked = continueListening,
                onCheckedChange = { continueListening = it; context.app.settings.continueListening = it },
                colors = androidx.compose.material3.SwitchDefaults.colors(checkedTrackColor = Accent),
            )
        }
        var coverAuto by remember { mutableStateOf(context.app.settings.coverAuto) }
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text("Schermo copertina da solo", fontWeight = FontWeight.SemiBold)
                Text(
                    "Quando parte la musica e non tocchi il telefono per 10 secondi, la copertina va a tutto schermo e lo schermo resta acceso finché suona (anche col telefono bloccato).",
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    style = MaterialTheme.typography.bodySmall,
                )
            }
            androidx.compose.material3.Switch(
                checked = coverAuto,
                onCheckedChange = { coverAuto = it; context.app.settings.coverAuto = it },
                colors = androidx.compose.material3.SwitchDefaults.colors(checkedTrackColor = Accent),
            )
        }
        // Col telefono in carica la copertina anche quando la musica parte dalle cuffie, da Auto o con l'app chiusa.
        Text(
            "Col telefono in carica: scegli «BaldMusic – copertina» come salvaschermo e «In carica» come quando avviarlo.",
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            style = MaterialTheme.typography.bodySmall,
        )
        OutlinedButton(onClick = {
            runCatching { context.startActivity(android.content.Intent(android.provider.Settings.ACTION_DREAM_SETTINGS)) }
                .recoverCatching { context.startActivity(android.content.Intent(android.provider.Settings.ACTION_DISPLAY_SETTINGS)) }
        }) { Text("Salvaschermo del telefono") }
        Spacer(Modifier.height(12.dp))
        Text("Server Navidrome", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
        val current = creds
        if (current != null) {
            Text("Collegato come ${current.user} a ${current.url}", color = MaterialTheme.colorScheme.onSurfaceVariant)
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                OutlinedButton(onClick = {
                    settings.credentials = null
                    creds = null
                    status = "Server scollegato."
                }) { Text("Scollega") }
            }
            Text("I brani arrivano dal server nella qualità originale, senza conversioni.", color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodySmall)
            ServerScanSetting()
            ServerSyncSetting()
            Text("Continua su un altro dispositivo", style = MaterialTheme.typography.titleMedium)
            Text("Salva sostituisce la coda sul server dal brano attuale in avanti (massimo 100, ordine della lista). Riprendi e Solo scaricati sostituiscono la coda locale e avviano la musica.")
            androidx.compose.material3.TextButton(enabled = !vm.transferring, onClick = { vm.transfer(false) }) { Text("Salva sul server") }
            androidx.compose.material3.TextButton(enabled = !vm.transferring, onClick = { vm.transfer(true) }) { Text("Riprendi dal server") }
            androidx.compose.material3.TextButton(enabled = !vm.transferring, onClick = { vm.downloadedQueue() }) { Text("Solo scaricati") }
            Text(if (vm.transferring) "Trasferimento…" else vm.transferMessage)

            ServerDownloadsSetting(vm)
            NasTrashSetting()
        } else {
            Text(
                "Inserisci l'indirizzo del PC: a casa va bene http://192.168.x.x:4533, fuori casa serve l'indirizzo di Tailscale (es. http://100.x.x.x:4533 o https://pc.tail1234.ts.net).",
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                style = MaterialTheme.typography.bodyMedium,
            )
            OutlinedTextField(url, { url = it }, Modifier.fillMaxWidth(), label = { Text("Indirizzo del server") }, singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri))
            OutlinedTextField(user, { user = it }, Modifier.fillMaxWidth(), label = { Text("Utente") }, singleLine = true)
            OutlinedTextField(
                password, { password = it }, Modifier.fillMaxWidth(),
                label = { Text("Password") }, singleLine = true,
                visualTransformation = PasswordVisualTransformation(),
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
            )
            Button(
                enabled = !busy && url.isNotBlank() && user.isNotBlank() && password.isNotEmpty(),
                onClick = {
                    busy = true
                    status = "Connessione…"
                    scope.launch {
                        val candidate = Credentials.create(url, user, password)
                        status = runCatching { SubsonicClient(candidate, context.app.http).ping() }.fold(
                            onSuccess = {
                                settings.credentials = candidate
                                creds = candidate
                                password = ""
                                "Collegato! La musica del server è nella home e in Android Auto."
                            },
                            onFailure = { it.message ?: "Connessione non riuscita" },
                        )
                        busy = false
                    }
                },
            ) { Text(if (busy) "Connessione…" else "Collega") }
        }
        status?.let { Text(it, color = MaterialTheme.colorScheme.primary) }

        Spacer(Modifier.height(12.dp))
        PodcastSection()

        Spacer(Modifier.height(12.dp))
        Text("Android Auto", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
        Text(
            "BaldMusic compare tra le app musicali di Android Auto. Poiché l'app non arriva dal Play Store, la prima volta serve un passaggio:\n\n" +
                "1. Apri le impostazioni di Android Auto sul telefono.\n" +
                "2. Tocca 10 volte \"Versione\" per sbloccare le impostazioni sviluppatore.\n" +
                "3. Dal menu ⋮ → Impostazioni sviluppatore, attiva \"Origini sconosciute\".\n" +
                "4. Ricollega il telefono all'auto.",
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            style = MaterialTheme.typography.bodyMedium,
        )
        OutlinedButton(onClick = {
            val intent = context.packageManager.getLaunchIntentForPackage("com.google.android.projection.gearhead")
                ?: Intent(AndroidSettings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:com.google.android.projection.gearhead"))
            runCatching { context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
        }) { Text("Apri Android Auto") }

        Spacer(Modifier.height(12.dp))
        BackupSection()

        Spacer(Modifier.height(12.dp))
        UpdateSection(vm)

        Spacer(Modifier.height(12.dp))
        Text("Informazioni", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
        Text(
            "BaldMusic è open source: github.com/Baldborne94/baldmusic-player",
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            style = MaterialTheme.typography.bodyMedium,
        )
    }
}

/** Il tema: automatico (pop di giorno, scuro di sera, come il telefono), pop o scuro. */
@Composable
private fun ThemeSetting() {
    val settings = LocalContext.current.app.settings
    val mode by settings.theme.collectAsState()
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text("Tema", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
        Text(
            "Automatico: pop (giallo, come il logo) quando il telefono è chiaro, scuro quando è scuro. " +
                "Per averlo da solo la sera: impostazioni del telefono → Schermo → Modalità scura → «Dal tramonto all'alba».",
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            style = MaterialTheme.typography.bodySmall,
        )
        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            AppTheme.Mode.entries.forEach { m ->
                FilterChip(
                    selected = mode == m,
                    onClick = { settings.setTheme(m) },
                    label = { Text(m.label) },
                    colors = FilterChipDefaults.filterChipColors(selectedContainerColor = Accent, selectedLabelColor = if (isPop) androidx.compose.ui.graphics.Color.White else androidx.compose.ui.graphics.Color.Black),
                )
            }
        }
    }
}

/** Dissolvenza tra i brani, come i DJ: Spenta, 3, 6, 9 o 12 secondi. */
@Composable
private fun CrossfadeSetting() {
    val settings = LocalContext.current.app.settings
    val seconds by settings.crossfade.collectAsState()
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text("Dissolvenza tra i brani", fontWeight = FontWeight.SemiBold)
        Text(
            "Come i DJ: negli ultimi secondi il brano che finisce si abbassa mentre il successivo parte e sale. " +
                "Mai tra due brani dello stesso album (dal vivo e colonne sonore continue restano attaccati) e solo quando un brano finisce da solo.",
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            style = MaterialTheme.typography.bodySmall,
        )
        Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.horizontalScroll(rememberScrollState())) {
            Crossfade.CHOICES.forEach { s ->
                FilterChip(
                    selected = seconds == s,
                    onClick = { settings.setCrossfade(s) },
                    label = { Text(if (s == 0) "Spenta" else "$s s") },
                    colors = FilterChipDefaults.filterChipColors(selectedContainerColor = Accent, selectedLabelColor = OnAccent),
                )
            }
        }
    }
}

/** Volume uguale tra i brani: Album, Brano o Spento, e quanti brani del telefono hanno i valori. */
@Composable
private fun ReplayGainSetting() {
    val context = LocalContext.current
    val settings = context.app.settings
    val mode by settings.replayGain.collectAsState()
    // Brani senza ReplayGain nei tag: quanti ne ha già misurati l'app, su quanti.
    val measured by produceState<Pair<Int, Int>?>(null) { value = runCatching { context.app.local.loudnessStatus() }.getOrNull() }
    var measuringNow by remember { mutableStateOf(false) }
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text("Volume uguale tra i brani", fontWeight = FontWeight.SemiBold)
        Text(
            "Abbassa i brani più forti allo stesso livello degli altri (lo stesso di Spotify), con il ReplayGain scritto nei file o, se manca, il volume misurato dall'app. " +
                "Album: ascoltando un disco restano le differenze volute, in raccolte, playlist e casuale ogni brano allo stesso livello. Brano: sempre ogni brano allo stesso livello.",
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            style = MaterialTheme.typography.bodySmall,
        )
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            listOf(ReplayGainMode.ALBUM to "Album", ReplayGainMode.TRACK to "Brano", ReplayGainMode.OFF to "Spento").forEach { (m, label) ->
                FilterChip(
                    selected = mode == m,
                    onClick = { settings.setReplayGain(m) },
                    label = { Text(label) },
                    colors = FilterChipDefaults.filterChipColors(selectedContainerColor = Accent, selectedLabelColor = OnAccent),
                )
            }
        }
        measured?.let { (done, total) ->
            Text(
                when {
                    total == 0 -> "Tutti i brani del telefono hanno il volume nei tag."
                    done == total -> "Per i $total brani senza tag il volume l'ha misurato l'app."
                    measuringNow -> "Misura in corso: $done su $total. Puoi usare il telefono intanto."
                    else -> "Volume misurato per $done brani su $total senza tag: gli altri si misurano da soli mentre il telefono è in carica."
                },
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                style = MaterialTheme.typography.bodySmall,
            )
            if (total > done && !measuringNow) {
                OutlinedButton(onClick = {
                    LoudnessWorker.schedule(context, now = true)
                    measuringNow = true
                }) { Text("Misura adesso (consuma batteria)") }
            }
        }
    }
}

/** I testi salvati per quando non c'è rete, e "Scarica adesso". */
@Composable
private fun OfflineLyrics() {
    val context = LocalContext.current
    val running by remember { LyricsWorker.running(context) }.collectAsState(initial = false)
    var saved by remember { mutableStateOf<Int?>(null) }
    LaunchedEffect(running) {
        // Mentre scarica il numero cresce: si ricontrolla ogni tanto.
        do {
            saved = withContext(Dispatchers.IO) { context.app.lyrics.savedCount() }
            if (running) delay(3_000)
        } while (running)
    }
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(
            (saved?.let { if (it == 1) "1 testo salvato" else "$it testi salvati" } ?: "Testi salvati") +
                " sul telefono: si vedono anche senza rete. Quelli dei brani che ascolti di più, dei preferiti e delle raccolte si scaricano da soli, in carica col Wi‑Fi.",
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            style = MaterialTheme.typography.bodySmall,
        )
        OutlinedButton(onClick = { LyricsWorker.now(context) }, enabled = !running) {
            Text(if (running) "Scaricamento in corso…" else "Scarica adesso")
        }
    }
}

@Composable
private fun SettingsLink(title: String, subtitle: String, onClick: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)).background(Surface1).clickable(onClick = onClick).padding(16.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f)) {
            Text(title, fontWeight = FontWeight.SemiBold)
            Text(subtitle, color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodySmall)
        }
        Icon(Icons.AutoMirrored.Rounded.KeyboardArrowRight, null, tint = TextMuted)
    }
}

/**
 * «Elimina dal NAS»: File Browser sul NAS (guida in server/README.md) sposta nel cestino del NAS
 * i file dei brani che elimini dall'app. Navidrome da solo non sa cancellare file.
 */
@Composable
private fun NasTrashSetting() {
    val context = androidx.compose.ui.platform.LocalContext.current
    val nas = context.app.nasFiles
    val ready by nas.ready.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    var url by rememberSaveable { mutableStateOf("") }
    var user by rememberSaveable { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var music by rememberSaveable { mutableStateOf(io.github.baldborne94.baldmusic.core.nas.NasTrash.Config().musicFolder) }
    var busy by remember { mutableStateOf(false) }
    var status by remember { mutableStateOf<String?>(null) }
    Text("Eliminare i brani anche dal NAS", fontWeight = FontWeight.SemiBold)
    Text(
        "Navidrome non sa cancellare i file: lo fa File Browser, un secondo programma sul NAS (guida «File Browser» in server/README.md). " +
            "Con «Elimina dal NAS» (⋮ di un brano del server, o selezionandone più d'uno) il file va in X:\\Cestino BaldMusic, mai cancellato davvero.",
        color = MaterialTheme.colorScheme.onSurfaceVariant,
        style = MaterialTheme.typography.bodySmall,
    )
    val account = remember(ready) { nas.account() }
    if (ready && account != null) {
        Text("Collegato a File Browser come ${account.user} (${account.url}), musica in ${account.config.musicFolder}", color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodySmall)
        OutlinedButton(onClick = { nas.disconnect(); status = null }) { Text("Scollega File Browser") }
    } else {
        OutlinedTextField(url, { url = it }, Modifier.fillMaxWidth(), label = { Text("Indirizzo di File Browser (es. https://nas.tailnet.ts.net:8444)") }, singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri))
        OutlinedTextField(user, { user = it }, Modifier.fillMaxWidth(), label = { Text("Utente di File Browser") }, singleLine = true)
        OutlinedTextField(
            password, { password = it }, Modifier.fillMaxWidth(),
            label = { Text("Password di File Browser") }, singleLine = true,
            visualTransformation = PasswordVisualTransformation(),
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
        )
        OutlinedTextField(music, { music = it }, Modifier.fillMaxWidth(), label = { Text("Cartella della musica in File Browser") }, singleLine = true)
        OutlinedButton(
            enabled = !busy && url.isNotBlank() && user.isNotBlank() && password.isNotEmpty() && music.isNotBlank(),
            onClick = {
                busy = true
                status = "Provo l'accesso…"
                scope.launch {
                    status = nas.connect(url, user, password, music) ?: "Collegato a File Browser ✓"
                    if (nas.ready.value) password = ""
                    busy = false
                }
            },
        ) { Text(if (busy) "Provo…" else "Collega File Browser") }
    }
    status?.let { Text(it, color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodySmall) }
}

/** «Aggiorna libreria»: Navidrome rilegge la musica del PC, poi i brani nuovi compaiono anche qui e in Auto. */
@Composable
private fun ServerScanSetting() {
    val scanner = androidx.compose.ui.platform.LocalContext.current.app.serverScan
    val state by scanner.state.collectAsStateWithLifecycle()
    Text("Aggiorna libreria del PC", fontWeight = FontWeight.SemiBold)
    Text(
        "Hai aggiunto musica sul PC? Navidrome la rilegge e i brani nuovi compaiono qui e in macchina. «Scansione completa» dopo aver sistemato i tag con Picard. " +
            "Serve l'utente amministratore di Navidrome; senza tasto Navidrome lo fa comunque da solo ogni ora.",
        color = MaterialTheme.colorScheme.onSurfaceVariant,
        style = MaterialTheme.typography.bodySmall,
    )
    Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        OutlinedButton(enabled = !state.busy, onClick = { scanner.start(full = false) }) {
            Text(if (state.busy) "Aggiorno…" else "Aggiorna libreria")
        }
        OutlinedButton(enabled = !state.busy, onClick = { scanner.start(full = true) }) { Text("Scansione completa") }
    }
    state.message?.let { Text(it, color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodySmall) }
}

/** «Mi piace» e playlist uguali sul telefono e sul PC: interruttore, com'è andata e «Allinea adesso». */
@Composable
private fun ServerSyncSetting() {
    val context = androidx.compose.ui.platform.LocalContext.current
    val sync = context.app.serverSync
    val status by sync.status.collectAsStateWithLifecycle()
    val collections by sync.collections.collectAsStateWithLifecycle()
    var on by remember { mutableStateOf(context.app.settings.syncWithServer) }
    val scope = rememberCoroutineScope()
    var busy by remember { mutableStateOf(false) }
    Row(verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) {
            Text("«Mi piace», playlist e ascolti uguali sul PC", fontWeight = FontWeight.SemiBold)
            Text(
                "Un cuore o una playlist fatti sul telefono (anche in macchina) compaiono su Navidrome e nell'app web, e viceversa; " +
                    "lo stesso brano si riconosce anche se è un file diverso. Gli ascolti si sommano: più ascoltati, mix e statistiche contano " +
                    "anche quello che senti dal PC, e il PC quello che senti sul telefono (anche in macchina senza rete). " +
                    "Le raccolte del server seguono le cartelle della musica (cartelle nuove, brani aggiunti, cartelle rinominate) come nel sito; " +
                    "quelle del telefono restano sue.",
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                style = MaterialTheme.typography.bodySmall,
            )
        }
        androidx.compose.material3.Switch(
            checked = on,
            onCheckedChange = {
                on = it
                context.app.settings.syncWithServer = it
                if (it) scope.launch { sync.syncNow() }
            },
            colors = androidx.compose.material3.SwitchDefaults.colors(checkedTrackColor = Accent),
        )
    }
    if (on) {
        status?.let { Text(it, color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodySmall) }
        collections?.let { Text(it, color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodySmall) }
        OutlinedButton(enabled = !busy, onClick = {
            busy = true
            scope.launch {
                sync.syncNow(reread = true)
                busy = false
            }
        }) { Text(if (busy) "Allineo…" else "Allinea adesso") }
    }
    // Tutto dal server: la tua musica sul telefono riparte pulita e si riprende dal NAS.
    var confirmStartOver by remember { mutableStateOf(false) }
    // Solo con l'allineamento acceso: è lui che riporta tutto dal server.
    if (on) OutlinedButton(enabled = !busy, onClick = { confirmStartOver = true }) { Text("Ricomincia dal server") }
    if (confirmStartOver) {
        androidx.compose.material3.AlertDialog(
            onDismissRequest = { confirmStartOver = false },
            title = { Text("Ricominciare dal server?") },
            text = {
                Text(
                    "Sul telefono si svuota «La tua musica»: cuori, playlist, raccolte, più ascoltati, recenti e ricerche. " +
                        "Subito dopo si riprende tutto dal server: i suoi «mi piace», le sue playlist e gli ascolti per le statistiche. " +
                        "Sul server non si toglie niente. I file, i podcast e gli scaricati restano; il backup in Download resta quello di prima.",
                )
            },
            confirmButton = {
                androidx.compose.material3.TextButton(onClick = {
                    confirmStartOver = false
                    busy = true
                    scope.launch {
                        runCatching { sync.startOver() }
                        busy = false
                    }
                }) { Text("Ricomincia") }
            },
            dismissButton = { androidx.compose.material3.TextButton(onClick = { confirmStartOver = false }) { Text("Annulla") } },
        )
    }
}

/** Album e playlist del PC salvati sul telefono: quanti, quanto spazio, «Togli tutti». */
@Composable
private fun ServerDownloadsSetting(vm: PlayerViewModel) {
    val context = androidx.compose.ui.platform.LocalContext.current
    val ui = LocalUi.current
    val store = context.app.serverDownloads
    val downloads by store.state.collectAsStateWithLifecycle()
    val present by store.present.collectAsStateWithLifecycle()
    var megabytes by remember { mutableStateOf<Long?>(null) }
    LaunchedEffect(present) { megabytes = withContext(kotlinx.coroutines.Dispatchers.IO) { store.bytes() / (1024 * 1024) } }
    var folder by remember { mutableStateOf(context.app.settings.downloadFolder) }
    // Il selettore di cartelle di Android: il permesso di scriverci resta anche dopo un riavvio.
    val pick = rememberLauncherForActivityResult(androidx.activity.result.contract.ActivityResultContracts.OpenDocumentTree()) { uri ->
        if (uri != null) {
            runCatching { context.contentResolver.takePersistableUriPermission(uri, io.github.baldborne94.baldmusic.data.DownloadFolder.FLAGS) }
            context.app.settings.downloadFolder = uri.toString()
            folder = uri.toString()
        }
    }
    Text("Scaricati dal server", fontWeight = FontWeight.SemiBold)
    Text(
        if (downloads.sets.isEmpty()) {
            "Da un album, una playlist o una raccolta del server: il tasto ⬇ accanto al play. Si ascoltano anche senza rete (Libreria → «Scaricati», anche in macchina), nella qualità originale."
        } else {
            val songs = downloads.songIds.size
            "${downloads.sets.size} tra album e playlist · ${present.count { it in downloads.songIds }} di $songs brani scaricati" + (megabytes?.let { " · $it MB" } ?: "")
        },
        color = MaterialTheme.colorScheme.onSurfaceVariant,
        style = MaterialTheme.typography.bodySmall,
    )
    // Dove vanno: una cartella scelta (brani normali del telefono, una sottocartella per album o
    // raccolta; dentro Music diventano anche raccolte del telefono) o, senza, dentro l'app.
    Text(
        folder?.let { "Cartella: ${io.github.baldborne94.baldmusic.data.DownloadFolder.labelOf(android.net.Uri.parse(it))} · una sottocartella per album o raccolta. Sono brani normali del telefono e restano se disinstalli l'app; se la cartella è proprio Music, ogni album o raccolta scaricata diventa anche una raccolta del telefono." }
            ?: "Cartella: dentro l'app (spariscono se la disinstalli). Scegli una cartella, per esempio Music, per averli come brani normali del telefono.",
        color = MaterialTheme.colorScheme.onSurfaceVariant,
        style = MaterialTheme.typography.bodySmall,
    )
    Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        OutlinedButton(onClick = { runCatching { pick.launch(null) } }) { Text(if (folder == null) "Scegli cartella" else "Cambia cartella") }
        if (folder != null) {
            OutlinedButton(onClick = { context.app.settings.downloadFolder = null; folder = null }) { Text("Dentro l'app") }
        }
    }
    if (downloads.sets.isNotEmpty()) {
        OutlinedButton(onClick = {
            vm.removeDownloads(downloads.sets.map { it.container }.toSet(), "Togliere tutti gli scaricati dal telefono?", ui.trashFiles)
        }) { Text("Togli tutti dal telefono") }
    }
}
