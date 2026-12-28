package io.github.baldborne94.baldmusic.data

import android.util.Log
import io.github.baldborne94.baldmusic.BaldMusicApp
import io.github.baldborne94.baldmusic.core.library.ArtistNames
import io.github.baldborne94.baldmusic.core.library.LocalCatalog
import io.github.baldborne94.baldmusic.core.library.ServerSync
import io.github.baldborne94.baldmusic.core.library.SyncState
import io.github.baldborne94.baldmusic.core.library.gone
import io.github.baldborne94.baldmusic.core.library.moved
import io.github.baldborne94.baldmusic.core.subsonic.ServerCollections
import io.github.baldborne94.baldmusic.core.subsonic.ServerCollectionsSync
import io.github.baldborne94.baldmusic.core.subsonic.Song
import io.github.baldborne94.baldmusic.core.subsonic.SubsonicClient
import io.github.baldborne94.baldmusic.core.subsonic.md5Hex
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.FlowPreview
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.debounce
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.drop
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.json.Json
import java.io.File
import java.util.UUID

/**
 * Tiene «mi piace» e playlist uguali sul telefono e su Navidrome (le regole in [ServerSync]):
 * all'avvio, 20 s dopo ogni cambio di cuori o playlist sul telefono e ogni mezz'ora (per quelli
 * fatti dal PC). Senza rete o senza server non fa niente e riprova al giro dopo. Lo stato
 * dell'ultimo allineamento sta in un file per server e utente.
 */
class ServerSyncer(private val app: BaldMusicApp) {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val json = Json { ignoreUnknownKeys = true }
    private val mutex = Mutex()

    /** Tutti i brani del server, letti al massimo ogni mezz'ora (per riconoscere i brani). */
    private var songs: Triple<String, Long, List<Song>>? = null

    private val _status = MutableStateFlow<String?>(null)
    /** Com'è andato l'ultimo allineamento, per le Impostazioni. */
    val status: StateFlow<String?> = _status.asStateFlow()

    @OptIn(FlowPreview::class)
    fun start() {
        scope.launch {
            app.userData.state
                .map { lib -> lib.liked.map { it.id } to lib.playlists.filterNot { it.isCollection }.map { it.id to it.name to it.tracks.map { t -> t.id } } }
                .distinctUntilChanged()
                .drop(1)
                .debounce(CHANGE_WAIT_MS)
                .collect { syncNow() }
        }
        scope.launch {
            delay(START_WAIT_MS)
            while (true) {
                syncNow()
                delay(EVERY_MS)
            }
        }
    }

    /**
     * «Ricomincia dal NAS» (scelta dell'utente: «che prenda dal NAS d'ora in poi e rifaccia
     * l'ambiente pulito»): la tua musica sul telefono si svuota (cuori, playlist, raccolte,
     * ascolti, recenti, ricerche; i file e i podcast non si toccano) e si dimentica l'ultimo
     * allineamento. Così il giro subito dopo è come il primo: unisce soltanto, non toglie niente
     * sul server, e riporta sul telefono «mi piace», playlist e ascolti del server.
     */
    suspend fun startOver() {
        mutex.withLock {
            val creds = app.settings.credentials ?: return
            stateFile(creds.url, creds.user).delete()
            songs = null
            app.userData.replaceAll(io.github.baldborne94.baldmusic.core.library.UserLibrary())
        }
        app.settings.touch()
        syncNow()
    }

    /**
     * Allinea adesso (anche dal tasto nelle Impostazioni); un allineamento alla volta.
     * [reread]: rilegge subito tutti i brani del server (dopo «Aggiorna libreria»: file nuovi sul NAS).
     */
    suspend fun syncNow(reread: Boolean = false): Unit = mutex.withLock {
        if (!app.settings.syncWithServer) return
        val creds = app.settings.credentials ?: return
        val client = app.subsonic() ?: return
        if (reread) songs = null
        runCatching {
            var before = app.userData.value
            val starred = client.starred().song.map { it.id }.toSet()
            val lists = client.playlists()
                .filter { (it.owner == null || it.owner == creds.user) && !it.isAppData && !it.isPcCollection }
                .map { pl -> ServerSync.ServerList(pl.id, pl.name, client.playlist(pl.id).entry.map { it.id }) }
            val now = System.currentTimeMillis()
            val server = "${creds.url}|${creds.user}"
            val known = songs?.takeIf { it.first == server && now - it.second < EVERY_MS }?.third
            val needed = starred + lists.flatMap { it.songs }
            // Brani del server riletti adesso: anche gli ascolti (servono i playCount di adesso).
            val file = stateFile(creds.url, creds.user)
            val previous = if (file.exists()) json.decodeFromString(SyncState.serializer(), file.readText()) else SyncState()
            fun checkpoint(value: SyncState) {
                val tmp = File(file.parentFile, file.name + ".tmp")
                tmp.writeText(json.encodeToString(SyncState.serializer(), value))
                java.nio.file.Files.move(tmp.toPath(), file.toPath(), java.nio.file.StandardCopyOption.ATOMIC_MOVE,
                    java.nio.file.StandardCopyOption.REPLACE_EXISTING)
            }
            val fresh = previous.pending.isNotEmpty() || known == null || !known.map { it.id }.toSet().containsAll(needed)
            val all = if (!fresh) known!! else client.allSongs().also { songs = Triple(server, now, it) }
            // Le raccolte del NAS seguono le cartelle anche senza aprire il sito (come il web).
            if (fresh) syncCollections(client, creds.url, creds.user, all)
            val phone = app.local.allTracks().map(LocalCatalog::ref)
            val counts = if (fresh) all.associate { it.id to (it.playCount ?: 0) } else emptyMap()
            val state = previous.reconcilePlays(counts)
            val match = ServerSync.Matcher(all, phone)
            // Cambio di server (dal PC al NAS): i brani del server di prima passano allo stesso
            // brano sul nuovo, anche quelli scaricati (i file si rinominano, non si riscaricano).
            var moved = false
            // Musica cancellata dal telefono: cuori, playlist e ascolti di quei file passano allo
            // stesso brano del server (prima toccandoli non partiva niente). Solo col permesso della
            // musica: senza, il telefono sembrerebbe vuoto e passerebbe tutto al server.
            if (app.local.hasPermission()) {
                val gone = match.gone(before, phone.mapTo(HashSet()) { it.id })
                if (gone.isNotEmpty()) {
                    app.userData.mergeTracks(gone)
                    before = app.userData.value
                }
            }
            if (fresh) {
                val moves = match.moved(before)
                if (moves.isNotEmpty()) {
                    app.userData.mergeTracks(moves)
                    before = app.userData.value
                    moved = true
                }
                app.serverDownloads.moveTo(match, lists.associate { ArtistNames.key(it.name) to it.id })
            }
            val plan = ServerSync.plan(before, starred, lists, state, match, { UUID.randomUUID().toString().take(8) }, now)
            // Statistiche unite: gli ascolti del telefono al server, quelli fatti dal PC sul telefono.
            // Su un server nuovo gli ascolti fatti col server di prima non ci sono: si mandano tutti.
            val plays = if (fresh) ServerSync.planPlays(before, all, state.pushed ?: emptyMap<String, Int>().takeIf { moved }, match) else null
            if (plays != null) {
                state.sendPlays(plays, counts, ::checkpoint, client::scrobbleAll)
            }

            client.star(plan.star, true)
            client.star(plan.unstar, false)
            var saved = plan.state.copy(pushed = plays?.pushed ?: state.pushed)
            for (w in plan.writes) when (w) {
                is ServerSync.Write.Create -> saved = saved.created(w.phoneId, client.createPlaylist(w.name, w.songs).id, w.name, w.songs)
                is ServerSync.Write.Replace -> client.replacePlaylist(w.serverId, w.name, w.songs)
                is ServerSync.Write.Delete -> client.deletePlaylist(w.serverId)
            }
            // Nel frattempo hai cambiato cuori o playlist: lo stato resta quello di prima e si rifà al giro dopo.
            val next = plays?.let { plan.library.copy(otherPlays = it.others) } ?: plan.library
            if (next != before && !app.userData.applySync(before, next)) return@runCatching
            checkpoint(saved)
            val changes = plan.star.size + plan.unstar.size + plan.writes.size + (if (plan.library != before) 1 else 0)
            _status.value = if (changes == 0) "Allineati ✓" else "Allineati ✓ (cambiati ${plan.star.size + plan.unstar.size} «mi piace» e ${plan.writes.size} playlist sul server)"
        }.onFailure {
            Log.w(TAG, "Allineamento col server non riuscito", it)
            _status.value = "Non allineati: ${it.message ?: "server non raggiungibile"}"
        }
    }

    private val _collections = MutableStateFlow<String?>(null)
    /** Com'è andato l'ultimo allineamento delle raccolte del server, per le Impostazioni. */
    val collections: StateFlow<String?> = _collections.asStateFlow()

    /**
     * Le raccolte del server allineate alle cartelle della musica ([ServerCollectionsSync], le
     * stesse regole del sito). Un errore qui non ferma l'allineamento di cuori e playlist.
     */
    private suspend fun syncCollections(client: SubsonicClient, url: String, user: String, all: List<Song>) {
        val file = File(app.filesDir, "raccolte-${md5Hex("$url|$user").take(12)}.json")
        runCatching {
            val saved = runCatching { json.decodeFromString(ServerCollections.State.serializer(), file.readText()) }.getOrNull()
            val result = ServerCollectionsSync(client, user).run(all, saved)
            result.state?.let { file.writeText(json.encodeToString(ServerCollections.State.serializer(), it)) }
            _collections.value = when {
                result.noRealPath -> "Raccolte non allineate: in Navidrome (Players) attiva «Report Real Path» per il lettore del telefono"
                result.changed -> "Raccolte allineate ✓ (${listOfNotNull(
                    result.created.takeIf { it > 0 }?.let { "$it nuove" },
                    result.added.takeIf { it > 0 }?.let { "$it brani aggiunti" },
                    result.followed.takeIf { it > 0 }?.let { "$it cartelle rinominate" },
                ).joinToString(", ")})"
                else -> "Raccolte allineate ✓"
            }
            // Raccolte nuove o cambiate: le pagine si rileggono (anche in Android Auto).
            if (result.changed) app.settings.touch()
        }.onFailure {
            Log.w(TAG, "Allineamento delle raccolte non riuscito", it)
            _collections.value = "Raccolte non allineate: ${it.message ?: "server non raggiungibile"}"
        }
    }

    private fun stateFile(url: String, user: String) = File(app.filesDir, "allineamento-${md5Hex("$url|$user").take(12)}.json")

    private companion object {
        const val TAG = "ServerSyncer"
        const val CHANGE_WAIT_MS = 20_000L
        const val START_WAIT_MS = 15_000L
        const val EVERY_MS = 30 * 60_000L
    }
}
