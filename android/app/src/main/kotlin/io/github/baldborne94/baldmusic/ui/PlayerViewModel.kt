package io.github.baldborne94.baldmusic.ui

import android.app.Application
import android.content.ComponentName
import android.os.Bundle
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import androidx.media3.common.MediaItem
import androidx.media3.common.Player
import androidx.media3.session.LibraryResult
import androidx.media3.session.MediaBrowser
import androidx.media3.session.SessionToken
import io.github.baldborne94.baldmusic.BaldMusicApp
import io.github.baldborne94.baldmusic.app
import io.github.baldborne94.baldmusic.core.library.LocalCatalog
import io.github.baldborne94.baldmusic.core.library.MediaId
import io.github.baldborne94.baldmusic.core.library.RemoteSource
import io.github.baldborne94.baldmusic.core.library.UserLibrary
import io.github.baldborne94.baldmusic.core.podcast.PodcastSource
import io.github.baldborne94.baldmusic.playback.EXTRA_SHUFFLE
import io.github.baldborne94.baldmusic.playback.PlaybackService
import io.github.baldborne94.baldmusic.playback.toTrackRef
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.guava.await
import io.github.baldborne94.baldmusic.core.library.CoverScreen
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch

/**
 * L'interfaccia parla col servizio di riproduzione esattamente come Android Auto:
 * con un MediaBrowser. Quello che si vede sul telefono è lo stesso albero che si
 * vede in macchina.
 */
class PlayerViewModel(application: Application) : AndroidViewModel(application) {

    private val app = application.app

    var browser by mutableStateOf<MediaBrowser?>(null)
        private set

    var current by mutableStateOf<MediaItem?>(null)
        private set
    var isPlaying by mutableStateOf(false)
        private set
    var buffering by mutableStateOf(false)
        private set
    var shuffle by mutableStateOf(false)
        private set
    var repeat by mutableIntStateOf(Player.REPEAT_MODE_OFF)
        private set
    var position by mutableLongStateOf(0L)
        private set
    var duration by mutableLongStateOf(0L)
        private set
    var queue by mutableStateOf<List<MediaItem>>(emptyList())
        private set
    var queueIndex by mutableIntStateOf(-1)
        private set
    var error by mutableStateOf<String?>(null)
        private set

    /** Da dove arriva quello che suona ("Brani che ti piacciono", il nome dell'album…). */
    var playingFrom by mutableStateOf<String?>(null)
        private set

    /** Il contenitore della coda in corso, per il tasto play/pausa delle pagine. */
    var playingContainer by mutableStateOf<String?>(null)
        private set

    /** Cresce a ogni cambio di libreria (server, permessi): le schermate si ricaricano. */
    var libraryVersion by mutableIntStateOf(0)
        private set

    val library: StateFlow<UserLibrary> = app.userData.state
    /** Le cartelle del telefono, per «Raccolte che hai eliminato». */
    val phoneFolders: StateFlow<List<io.github.baldborne94.baldmusic.core.library.FolderCollection>> = app.phoneFolders
    val sleepTimer: StateFlow<Long?> = app.sleepTimer
    var lyricsOnline: Boolean
        get() = app.settings.lyricsOnline
        set(value) {
            app.settings.lyricsOnline = value
        }

    /** Schermo copertina da solo: armato quando parte la musica ([CoverScreen.arms]), si apre una volta. */
    var coverArmed = false
    /** Il testo è aperto in «In riproduzione»: lo schermo copertina non si apre da solo. */
    var reading = false
    private var newQueue = false

    private val listener = object : Player.Listener {
        override fun onMediaItemTransition(mediaItem: MediaItem?, reason: Int) {
            if (reason == Player.MEDIA_ITEM_TRANSITION_REASON_PLAYLIST_CHANGED) newQueue = true
        }

        // La coda si rilegge solo quando cambia: play, pausa e buffering non la toccano.
        override fun onEvents(player: Player, events: Player.Events) = sync(player, queueChanged = events.contains(Player.EVENT_TIMELINE_CHANGED))
    }

    /** Lo schermo copertina aperto a mano: quello automatico non serve più per questa partenza. */
    fun openCover(context: android.content.Context) {
        coverArmed = false
        CoverActivity.open(context)
    }

    init {
        viewModelScope.launch {
            val token = SessionToken(application, ComponentName(application, PlaybackService::class.java))
            val b = MediaBrowser.Builder(application, token)
                // Quello che il servizio non riesce a suonare (un brano che non c'è più, una ricerca
                // senza risultati) si dice subito, ovunque tu sia nell'app.
                .setListener(object : MediaBrowser.Listener {
                    @OptIn(androidx.media3.common.util.UnstableApi::class)
                    override fun onError(controller: androidx.media3.session.MediaController, sessionError: androidx.media3.session.SessionError) {
                        android.widget.Toast.makeText(application, sessionError.message, android.widget.Toast.LENGTH_LONG).show()
                    }
                })
                .buildAsync().await()
            b.addListener(listener)
            browser = b
            sync(b)
        }
        viewModelScope.launch {
            while (true) {
                browser?.let { if (it.isPlaying) position = it.currentPosition }
                delay(250)
            }
        }
        viewModelScope.launch {
            app.settings.changes.collect { libraryVersion = it }
        }
        // C'è una versione nuova dell'app? (al massimo ogni qualche ora)
        checkUpdates()
    }

    val updater get() = app.updater

    /** Album e playlist del PC salvati sul telefono. */
    val serverDownloads get() = app.serverDownloads

    fun download(container: String) {
        viewModelScope.launch { runCatching { app.serverDownloads.add(container) } }
    }

    fun removeDownload(container: String) {
        viewModelScope.launch { runCatching { app.serverDownloads.remove(container) } }
    }

    /**
     * Togli dal telefono album e playlist scaricati ([containers]). I file nella cartella scelta sono
     * brani del telefono: vanno nel cestino di Android ([trashFiles], conferma dell'app e finestra di
     * sistema; scelta dell'utente), e solo se li butti davvero si tolgono. Senza file nella cartella
     * (o senza cestino, prima di Android 11) si tolgono e basta.
     */
    fun removeDownloads(
        containers: Set<String>,
        title: String,
        trashFiles: ((List<android.net.Uri>, String, String?, () -> Unit) -> Unit)?,
    ) {
        viewModelScope.launch {
            val files = runCatching { app.serverDownloads.trashable(containers) }.getOrDefault(emptyList())
            if (files.isEmpty() || trashFiles == null) {
                containers.forEach { runCatching { app.serverDownloads.remove(it) } }
                return@launch
            }
            trashFiles(files.map { it.media }, title, "Sul server restano tutti: cuori, playlist e ascolti tornano ai brani del server.") {
                viewModelScope.launch { runCatching { app.serverDownloads.removeAfterTrash(containers, files) } }
            }
        }
    }

    fun checkUpdates(force: Boolean = false) {
        app.updater.scope.launch { app.updater.check(force) }
    }

    fun installUpdate(info: io.github.baldborne94.baldmusic.core.update.ReleaseInfo) {
        app.updater.scope.launch { app.updater.install(info) }
    }

    private fun sync(p: Player, queueChanged: Boolean = true) {
        current = p.currentMediaItem
        val wasPlaying = isPlaying
        isPlaying = p.isPlaying
        if (CoverScreen.arms(wasPlaying, isPlaying, newQueue)) coverArmed = true
        if (isPlaying) newQueue = false
        buffering = p.playbackState == Player.STATE_BUFFERING
        shuffle = p.shuffleModeEnabled
        repeat = p.repeatMode
        position = p.currentPosition
        duration = p.duration.coerceAtLeast(0)
        if (queueChanged || queue.size != p.mediaItemCount) queue = (0 until p.mediaItemCount).map { p.getMediaItemAt(it) }
        queueIndex = p.currentMediaItemIndex
        error = p.playerError?.let { "Impossibile riprodurre: ${it.errorCodeName}" }
        if (current == null) playingContainer = null
    }

    override fun onCleared() {
        browser?.run {
            removeListener(listener)
            release()
        }
    }

    // --- libreria --------------------------------------------------------

    suspend fun children(mediaId: String): Result<List<MediaItem>> {
        val b = browser ?: return Result.failure(IllegalStateException("Servizio non pronto"))
        val r = b.getChildren(mediaId, 0, Int.MAX_VALUE, null).await()
        return if (r.resultCode == LibraryResult.RESULT_SUCCESS) Result.success(r.value.orEmpty())
        // Il server può essere spento; il telefono no: lì un errore è un problema dell'app.
        else Result.failure(IllegalStateException(
            if (mediaId.startsWith("${RemoteSource.KEY}/") || mediaId == RemoteSource.KEY) "Impossibile caricare. Il server è acceso? Tailscale è attivo?"
            else "Impossibile caricare questa sezione.",
        ))
    }

    suspend fun item(mediaId: String): MediaItem? {
        val b = browser ?: return null
        val r = b.getItem(mediaId).await()
        return if (r.resultCode == LibraryResult.RESULT_SUCCESS) r.value else null
    }

    suspend fun search(query: String): List<MediaItem> {
        val b = browser ?: return emptyList()
        b.search(query, null).await()
        val r = b.getSearchResult(query, 0, 200, null).await()
        return if (r.resultCode == LibraryResult.RESULT_SUCCESS) r.value.orEmpty() else emptyList()
    }

    // --- riproduzione ----------------------------------------------------

    /** Un brano: il servizio ricostruisce da solo l'album o la playlist da cui viene. */
    var transferMessage by mutableStateOf("")
        private set
    var transferring by mutableStateOf(false)
        private set

    private fun serverId(item: MediaItem) = MediaId.parse(item.mediaId)
        ?.takeIf { it.source == RemoteSource.KEY && it.isTrack }?.id

    private fun replaceQueue(b: MediaBrowser, ids: List<String>, position: Long) {
        val request = MediaItem.RequestMetadata.Builder()
            .setExtras(android.os.Bundle().apply { putBoolean("exactQueue", true) }).build()
        playingContainer = null
        playingFrom = null
        b.shuffleModeEnabled = false
        b.setMediaItems(ids.map {
            MediaItem.Builder().setMediaId(MediaId.track(RemoteSource.KEY, it, null).toString())
                .setRequestMetadata(request).build()
        }, 0, position)
        b.prepare()
        b.play()
    }

    fun downloadedQueue() {
        val b = browser ?: return
        val remaining = queue.drop(queueIndex.coerceAtLeast(0))
        val ids = remaining.mapNotNull(::serverId).filter { serverDownloads.fileOf(it) != null }
        if (ids.isEmpty()) {
            transferMessage = "Nessun download nella coda restante."
            return
        }
        replaceQueue(b, ids, if (serverId(remaining.first()) == ids.first()) b.currentPosition else 0L)
        transferMessage = "Brani scaricati in coda: " + ids.size
    }

    fun transfer(load: Boolean) {
        if (transferring) return
        val b = browser ?: return
        val client = app.subsonic() ?: return
        val source = app.remoteSource() ?: return
        transferring = true
        viewModelScope.launch {
            try {
                transferMessage = if (load) {
                    val q = client.sharedQueue()
                    if (q == null) "Nessuna coda disponibile."
                    else if (source !== app.remoteSource() || b !== browser) "Sessione cambiata."
                    else {
                        source.rememberShared(q.entry)
                        replaceQueue(b, q.entry.map { it.id }, q.position)
                        "Coda ricevuta."
                    }
                } else {
                    val ids = queue.drop(queueIndex.coerceAtLeast(0)).take(100).map(::serverId)
                    if (ids.isEmpty() || ids.contains(null)) "Scegli una coda di soli brani del server."
                    else {
                        client.saveQueue(ids.filterNotNull(), b.currentPosition)
                        "Coda salvata sul server."
                    }
                }
            } catch (e: kotlinx.coroutines.CancellationException) {
                throw e
            } catch (_: Exception) {
                transferMessage = "Trasferimento non riuscito. Verifica rete e supporto del server."
            } finally {
                transferring = false
            }
        }
    }

    fun play(item: MediaItem, from: String? = null) {
        val b = browser ?: return
        playingFrom = from ?: item.mediaMetadata.albumTitle?.toString()
        playingContainer = io.github.baldborne94.baldmusic.core.library.MediaId.parse(item.mediaId)?.parent?.toString()
        b.shuffleModeEnabled = false
        // Con titolo e copertina: il mini player li mostra subito, con la rotellina, mentre il
        // servizio prepara la coda (fuori casa, col server dietro Tailscale, può volerci un po').
        b.setMediaItem(MediaItem.Builder().setMediaId(item.mediaId).setMediaMetadata(item.mediaMetadata).build())
        b.prepare()
        b.play()
    }

    /**
     * Una richiesta a voce arrivata all'app («Ok Google, metti … su BaldMusic»): il servizio la
     * tratta come quelle che arrivano dall'auto (niente ID, solo le parole da cercare).
     */
    fun playFromSearch(query: String, title: String? = null, artist: String? = null) {
        viewModelScope.launch {
            // Aperta adesso dall'Assistente: il collegamento al servizio può non esserci ancora.
            val b = browser ?: androidx.compose.runtime.snapshotFlow { browser }.filterNotNull().first()
            playingFrom = query.ifBlank { null }
            playingContainer = null
            // Titolo e artista, se l'Assistente li ha capiti, viaggiano con la richiesta (come da Android Auto).
            val extras = Bundle().apply {
                title?.let { putString(android.provider.MediaStore.EXTRA_MEDIA_TITLE, it) }
                artist?.let { putString(android.provider.MediaStore.EXTRA_MEDIA_ARTIST, it) }
            }
            val request = MediaItem.RequestMetadata.Builder().setSearchQuery(query).setExtras(extras).build()
            b.setMediaItem(MediaItem.Builder().setRequestMetadata(request).build())
            b.prepare()
            b.play()
        }
    }

    /** Un contenitore intero (album, artista, playlist), in ordine o in casuale. */
    fun playAll(containerId: String, shuffled: Boolean, from: String? = null) {
        val b = browser ?: return
        playingFrom = from
        playingContainer = containerId
        val request = MediaItem.RequestMetadata.Builder()
            .setExtras(Bundle().apply { putBoolean(EXTRA_SHUFFLE, shuffled) })
            .build()
        b.shuffleModeEnabled = shuffled
        b.setMediaItem(MediaItem.Builder().setMediaId(containerId).setRequestMetadata(request).build())
        b.prepare()
        b.play()
    }

    /** Il tasto play di una pagina: se quella pagina sta già suonando, è pausa/riprendi. */
    fun playOrToggle(containerId: String, from: String?) {
        if (playingContainer == containerId && current != null) toggle() else playAll(containerId, shuffled = shuffle, from = from)
    }

    fun playNext(item: MediaItem) {
        val b = browser ?: return
        if (b.mediaItemCount == 0) return play(item)
        b.addMediaItem(b.currentMediaItemIndex + 1, MediaItem.Builder().setMediaId(item.mediaId).build())
    }

    fun enqueue(item: MediaItem) {
        val b = browser ?: return
        if (b.mediaItemCount == 0) return play(item)
        b.addMediaItem(MediaItem.Builder().setMediaId(item.mediaId).build())
    }

    fun toggle() {
        val b = browser ?: return
        if (b.isPlaying) b.pause() else {
            if (b.playbackState == Player.STATE_IDLE) b.prepare()
            if (b.playbackState == Player.STATE_ENDED) b.seekToDefaultPosition(0)
            b.play()
        }
    }

    fun next() = browser?.seekToNext()
    fun previous() = browser?.seekToPrevious()

    fun seekTo(ms: Long) {
        browser?.seekTo(ms)
        position = ms
    }

    /** Nelle puntate: indietro di 15 s o avanti di 30 s, con la stessa regola della notifica e di Auto. */
    fun skipBack() = browser?.sendCustomCommand(androidx.media3.session.SessionCommand(PlaybackService.CMD_BACK, Bundle.EMPTY), Bundle.EMPTY)
    fun skipForward() = browser?.sendCustomCommand(androidx.media3.session.SessionCommand(PlaybackService.CMD_FORWARD, Bundle.EMPTY), Bundle.EMPTY)

    fun skipTo(index: Int) {
        browser?.run {
            seekToDefaultPosition(index)
            play()
        }
    }

    fun removeAt(index: Int) = browser?.removeMediaItem(index)
    fun move(from: Int, to: Int) = browser?.moveMediaItem(from, to)

    fun toggleShuffle() {
        browser?.let { it.shuffleModeEnabled = !it.shuffleModeEnabled }
    }

    fun cycleRepeat() {
        browser?.let {
            it.repeatMode = when (it.repeatMode) {
                Player.REPEAT_MODE_OFF -> Player.REPEAT_MODE_ALL
                Player.REPEAT_MODE_ALL -> Player.REPEAT_MODE_ONE
                else -> Player.REPEAT_MODE_OFF
            }
        }
    }

    /**
     * La ✕ del mini player: la musica si ferma e la coda si svuota, così il mini player e la
     * notifica spariscono. Prima la pausa, che salva dove eri (anche in una puntata): la coda
     * salvata resta per la ripresa (in macchina o dalla notifica).
     */
    fun close() = browser?.run {
        pause()
        stop()
        clearMediaItems()
    }

    fun clearUpcoming() = browser?.run {
        val from = currentMediaItemIndex + 1
        if (from < mediaItemCount) removeMediaItems(from, mediaItemCount)
    }

    // --- la tua musica ---------------------------------------------------

    fun isLiked(lib: UserLibrary, item: MediaItem?) = item != null && lib.isLiked(item.mediaId)
    fun toggleLike(item: MediaItem) = app.userData.toggleLike(item.toTrackRef())
    fun restoreCollection(folder: io.github.baldborne94.baldmusic.core.library.FolderCollection) = app.userData.restoreFolder(folder)
    fun createPlaylist(name: String, first: List<MediaItem> = emptyList()) = app.userData.createPlaylist(name, first.map { it.toTrackRef() })
    fun addToPlaylist(playlistId: String, items: List<MediaItem>) = app.userData.addToPlaylist(playlistId, items.map { it.toTrackRef() })
    fun removeFromPlaylist(playlistId: String, item: MediaItem) = removeFromPlaylist(playlistId, listOf(item))

    /**
     * Toglie brani da una tua playlist o raccolta del telefono ([playlistId] = il suo ID) o da una
     * raccolta del NAS ([playlistId] = `remote/playlist/…`, [isServerCollection]): lì cambia solo la
     * raccolta su Navidrome, i file restano sul NAS e i brani tolti non rientrano da soli.
     */
    fun removeFromPlaylist(playlistId: String, items: List<MediaItem>) {
        val server = serverPlaylist(playlistId)
        if (server == null) {
            app.userData.removeFromPlaylist(playlistId, items.map { it.mediaId })
            return
        }
        val songs = items.mapNotNullTo(HashSet()) { MediaId.parse(it.mediaId)?.takeIf { m -> m.source == RemoteSource.KEY && m.isTrack }?.id }
        viewModelScope.launch {
            runCatching { app.remoteSource()?.removeFromPlaylist(server, songs) }
                .onSuccess {
                    // La pagina e «Raccolte» si rileggono dal server.
                    app.tree.invalidate()
                    app.settings.touch()
                }
                .onFailure {
                    android.widget.Toast.makeText(getApplication(), "Non sono riuscito a toglierli: ${it.message ?: "server non raggiungibile"}", android.widget.Toast.LENGTH_LONG).show()
                }
        }
    }

    /** Una raccolta del NAS (le cartelle della musica sul server): i suoi brani si possono togliere. */
    fun isServerCollection(mediaId: String): Boolean =
        serverPlaylist(mediaId) != null && app.remoteSource()?.lastCollections?.any { it.mediaId == mediaId } == true

    private fun serverPlaylist(mediaId: String): String? =
        MediaId.parse(mediaId)?.takeIf { it.source == RemoteSource.KEY && it.kind == RemoteSource.PLAYLIST && it.parent == null }?.id
    fun reorderPlaylist(playlistId: String, items: List<MediaItem>) = app.userData.reorderPlaylist(playlistId, items.map { it.mediaId })
    fun sortPlaylist(playlistId: String, byArtist: Boolean) = app.userData.sortPlaylist(playlistId, byArtist)
    fun renamePlaylist(playlistId: String, name: String) = app.userData.renamePlaylist(playlistId, name)
    fun deletePlaylist(playlistId: String) = app.userData.deletePlaylist(playlistId)

    /** Raccolta eliminata insieme ai suoi file: se la cartella si riempie di nuovo, torna. */
    fun deleteCollectionWithFiles(playlistId: String) = app.userData.deletePlaylist(playlistId, ignoreFolder = false)

    /**
     * Brani ripescati dal cestino: si rilegge la libreria e ognuno torna al suo posto
     * nella raccolta della sua cartella, al posto della copia che lo aveva sostituito.
     */
    fun restoreTrashed(ids: Set<Long>) {
        viewModelScope.launch {
            app.local.invalidate()
            app.tree.invalidate()
            val all = app.local.allTracks()
            app.userData.restoreInto(all.filter { it.id in ids }, all)
            app.settings.touch()
        }
    }

    /** Doppioni buttati: preferiti, playlist e raccolte passano alla copia tenuta. */
    fun mergeDuplicates(groups: List<io.github.baldborne94.baldmusic.core.library.DuplicateGroup>) {
        val keep = groups.flatMap { g -> g.others.map { LocalCatalog.ref(it).id to LocalCatalog.ref(g.keep) } }.toMap()
        app.userData.mergeTracks(keep)
    }

    /** File Browser impostato: «Elimina dal NAS» per i brani del server. */
    val nasReady: StateFlow<Boolean> get() = app.nasFiles.ready

    /** Il brano è del server (si può eliminare dal NAS). */
    fun isServerTrack(item: MediaItem): Boolean = app.nasFiles.serverSong(item.mediaId) != null

    /**
     * «Elimina dal NAS»: i file dei brani del server tra [items] vanno nel cestino del NAS (mai
     * cancellati davvero), escono dalla coda, da raccolte, playlist e «mi piace».
     */
    fun trashOnNas(items: List<MediaItem>) {
        val songs = items.mapNotNull { app.nasFiles.serverSong(it.mediaId) }
        if (songs.isEmpty()) return
        viewModelScope.launch {
            val outcome = app.nasFiles.trash(songs)
            val gone = outcome.moved.mapTo(HashSet()) { MediaId.track(RemoteSource.KEY, it, null).toString() }
            queue.indices.reversed().filter { UserLibrary.baseId(queue[it].mediaId) in gone }.forEach { removeAt(it) }
            android.widget.Toast.makeText(getApplication(), outcome.message, android.widget.Toast.LENGTH_LONG).show()
        }
    }

    /** Dopo che i file sono finiti nel cestino: via dalla coda, dalla tua musica e dalla libreria. */
    fun forgetTrashed(items: List<MediaItem>) {
        val gone = items.mapTo(HashSet()) { UserLibrary.baseId(it.mediaId) }
        queue.indices.reversed().filter { UserLibrary.baseId(queue[it].mediaId) in gone }.forEach { removeAt(it) }
        // Prima si svuotano le cache (brani del telefono e elenchi già aperti), poi si
        // avvisa chi ricarica: altrimenti una pagina può rileggere l'elenco vecchio, col
        // brano buttato ancora dentro, e toccarlo farebbe partire quello dopo.
        app.local.invalidate()
        app.tree.invalidate()
        app.userData.forgetTracks(gone)
        app.settings.touch()
    }
    fun addSearch(query: String) = app.userData.addSearch(query)
    fun clearSearches() = app.userData.clearSearches()

    /** Timer di spegnimento: minuti, 0 = a fine brano, null = spento. */
    fun setSleepTimer(minutes: Int?) {
        app.sleepTimer.value = when (minutes) {
            null -> null
            0 -> BaldMusicApp.SLEEP_END_OF_TRACK
            else -> System.currentTimeMillis() + minutes * 60_000L
        }
    }

    /** Il testo del brano; le puntate dei podcast non ne hanno (e non si chiede a LRCLIB). */
    suspend fun lyricsFor(item: MediaItem) = if (item.mediaId.startsWith("${PodcastSource.KEY}/")) null else app.lyrics.get(
        item.mediaMetadata.artist?.toString(),
        item.mediaMetadata.title?.toString().orEmpty(),
        item.mediaMetadata.albumTitle?.toString(),
        item.mediaMetadata.durationMs ?: duration.takeIf { it > 0 },
        online = app.settings.lyricsOnline,
    )

    /** Radio da un brano del telefono: lui e poi musica simile. */
    fun startRadio(item: MediaItem) {
        val id = io.github.baldborne94.baldmusic.core.library.MediaId.parse(item.mediaId) ?: return
        if (id.source != io.github.baldborne94.baldmusic.core.library.LocalCatalog.KEY || id.id == null) return
        playAll("${id.source}/${io.github.baldborne94.baldmusic.core.library.LocalCatalog.RADIO}/${id.id}", shuffled = false, from = "Radio: ${item.title()}")
    }

    fun canStartRadio(item: MediaItem) =
        io.github.baldborne94.baldmusic.core.library.MediaId.parse(item.mediaId)?.source == io.github.baldborne94.baldmusic.core.library.LocalCatalog.KEY
}
