package io.github.baldborne94.baldmusic.core.library

import io.github.baldborne94.baldmusic.core.library.LibraryNode.Kind
import io.github.baldborne94.baldmusic.core.subsonic.Album
import io.github.baldborne94.baldmusic.core.subsonic.Artist
import io.github.baldborne94.baldmusic.core.subsonic.Playlist
import io.github.baldborne94.baldmusic.core.subsonic.Song
import io.github.baldborne94.baldmusic.core.subsonic.SubsonicClient
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.withTimeoutOrNull

/**
 * La libreria sul server Navidrome. [offline]: album e playlist scaricati sul telefono, che si
 * sfogliano e suonano anche senza rete; [fileOf]: il file sul telefono di un brano, se c'è.
 */
class RemoteSource(
    private val client: SubsonicClient,
    private val offline: () -> ServerDownloads = { ServerDownloads() },
    private val fileOf: (songId: String) -> String? = { null },
    /**
     * Dove ricordare l'ultimo elenco delle raccolte anche ad app chiusa: senza rete (Tailscale
     * spento) le raccolte restano in «Raccolte» invece di una pagina vuota.
     */
    private val savedCollections: SavedCollections = SavedCollections.NONE,
    /** Quanto aspettare il server per un album o una playlist scaricati prima di aprirli dal telefono. */
    private val offlineWaitMs: Long = OFFLINE_WAIT_MS,
    /**
     * Il server risponde di nuovo dopo essere sembrato spento: le pagine vanno rilette, così
     * l'avviso «Il NAS non risponde» sparisce da solo. Prima restava finché qualcos'altro non
     * faceva rileggere la libreria (resoconto dell'utente: «come mai appare sempre?»): bastava
     * un NAS lento ad aprire l'app (dischi che si svegliano, Tailscale che si ricollega) perché
     * le raccolte arrivassero dopo i 5 s, a pagina già disegnata con l'avviso.
     */
    private val onBack: () -> Unit = {},
) : MusicSource {

    /** L'ultimo elenco delle raccolte del server, salvato sul telefono (per server e utente). */
    interface SavedCollections {
        fun load(): List<Playlist>?
        fun save(list: List<Playlist>)

        companion object {
            val NONE = object : SavedCollections {
                override fun load(): List<Playlist>? = null
                override fun save(list: List<Playlist>) {}
            }
        }
    }

    override val key = KEY
    override val title = "Server"

    /** Il mix casuale cambia a ogni richiesta: si tiene l'ultimo per ricostruire la coda. */
    @Volatile private var shared = emptyMap<String, Song>()
    fun rememberShared(songs: List<Song>) { shared = songs.associateBy { it.id } }

    @Volatile private var lastRandom: List<Song> = emptyList()

    override suspend fun sections() = listOfNotNull(
        // Per prima: in macchina senza rete è l'unica che si apre.
        section(DOWNLOADED, "Scaricati", grid = true).takeIf { offline().sets.isNotEmpty() },
        section(RECENT, "Aggiunti di recente", grid = true),
        section(ALBUMS, "Album", grid = true),
        section(ARTISTS, "Artisti"),
        // Le cartelle della musica sul server (raccolte dell'app web), a parte dalle playlist.
        section(COLLECTIONS, "Raccolte", grid = true),
        section(PLAYLISTS, "Playlist", grid = true),
        section(STARRED, "Preferiti"),
        section(RANDOM, "Mix casuale"),
    )

    private fun section(kind: String, title: String, grid: Boolean = false) =
        LibraryNode(MediaId(KEY, kind).toString(), title, Kind.SECTION, gridChildren = grid)

    override suspend fun children(id: MediaId): List<LibraryNode> = when (id.kind) {
        // Un "album" con un solo brano è quasi sempre un tag sbagliato o un singolo:
        // non va tra gli album, si elenca come brano (vedi singlesOf).
        RECENT -> {
            val (real, singles) = client.albumList("newest", 60).partition { it.isReal }
            real.map(::albumNode) + songsOf(singles.take(30)).map { songNode(it, MediaId(KEY, RECENT)) }
        }
        // Per lettera, con le stesse regole del telefono: in Android Auto ogni lettera è un'intestazione.
        ALBUMS -> client.albumList("alphabeticalByName", 500).filter { it.isReal }.sortedBy { ArtistNames.sortKey(it.name) }
            .map { albumNode(it).copy(group = ArtistNames.letter(it.name)) }
        ARTISTS -> client.artists().sortedBy { ArtistNames.sortKey(it.orderName) }
            .map { artistNode(it).copy(group = ArtistNames.letter(it.orderName)) }
        // L'elenco delle raccolte eliminate dell'app web non è una playlist da ascoltare;
        // le raccolte stanno in «Raccolte».
        PLAYLISTS -> client.playlists().filterNot { it.isAppData || it.isPcCollection }.map(::playlistNode)
        COLLECTIONS -> collections()
        STARRED -> client.starred().song.map { songNode(it, id) }
        RANDOM -> {
            val songs = if (id.id == null) client.randomSongs(100).also { lastRandom = it } else lastRandom
            songs.map { songNode(it, stableRandomId()) }
        }
        ALBUM -> serverOrPhone(id) {
            val album = client.album(requireNotNull(id.id))
            // Su più dischi: "Disco 1", "Disco 2" (col titolo del disco se Navidrome lo sa).
            val multiDisc = album.song.mapNotNull { it.discNumber?.takeIf { d -> d > 0 } }.distinct().size > 1
            album.song.map { s ->
                val disc = s.discNumber?.takeIf { it > 0 }
                songNode(s, id.copy(parent = null)).copy(
                    group = if (multiDisc && disc != null) LocalCatalog.discLabel(disc, album.discTitles.firstOrNull { it.disc == disc }?.title) else null,
                )
            }
        }
        ARTIST -> {
            val (real, singles) = client.artist(requireNotNull(id.id)).album.partition { it.isReal }
            if (real.isEmpty()) {
                // Senza album, i brani si vedono subito invece che dentro una sezione (come sul telefono).
                looseSongs(singles).map { songNode(it, id.copy(parent = null)) }
            } else {
                // Discografia per tipo (Album, EP, Dal vivo, Colonne sonore…), ognuno dal più recente.
                Discography.grouped(real, { it.releaseTypes }, { it.shownYear ?: 0 }, { it.name }).map { (kind, a) -> albumNode(a).copy(group = kind.title) } + listOfNotNull(
                    singles.takeIf { it.isNotEmpty() }?.let { s ->
                        LibraryNode(
                            // I brani, non i dischi: un singolo ha spesso anche il lato B.
                            MediaId(KEY, ARTIST_SINGLES, id.id).toString(), "Singoli e brani sparsi", Kind.SECTION,
                            subtitle = count(s.sumOf { (it.songCount ?: 1).coerceAtLeast(1) }), artwork = s.first().coverArt?.let { "$KEY/$it" }, group = LocalCatalog.OTHER_GROUP,
                        )
                    },
                )
            }
        }
        ARTIST_SINGLES -> looseSongs(client.artist(requireNotNull(id.id)).album.filterNot { it.isReal })
            .map { songNode(it, id.copy(parent = null)) }
        PLAYLIST -> serverOrPhone(id) { client.playlist(requireNotNull(id.id)).entry.map { songNode(it, id.copy(parent = null)) } }
        // Senza rete: dall'elenco sul telefono.
        DOWNLOADED -> offline().sets.map(::downloadedNode)
        DOWNLOADED_SET -> offline().set(requireNotNull(id.id))?.songs.orEmpty().map { songNode(it, id.copy(parent = null)) }
        else -> emptyList()
    }

    /**
     * Un album o una playlist (anche una raccolta): dal server, ma se li hai scaricati e il server
     * non risponde entro [offlineWaitMs] (fuori rete, Tailscale spento) i brani che sono sul
     * telefono. Prima si aprivano solo da «Scaricati sul telefono»: dalle Raccolte, senza rete,
     * la pagina restava vuota (resoconto dell'utente). La lettura lenta finisce per conto suo.
     */
    private suspend fun serverOrPhone(id: MediaId, read: suspend () -> List<LibraryNode>): List<LibraryNode> {
        val container = MediaId(KEY, id.kind, id.id).toString()
        val set = offline().sets.firstOrNull { it.container == container } ?: return read()
        val fromServer = try {
            val job = background.async { read() }
            withTimeoutOrNull(offlineWaitMs) { job.await() }
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            null
        }
        if (fromServer != null) return fromServer
        reachable = false
        return onPhone(set).map { songNode(it, id.copy(parent = null)) }
    }

    /** I brani di uno scaricato che sono davvero sul telefono (uno a metà ha solo quelli già arrivati). */
    private fun onPhone(set: DownloadedSet) = set.songs.filter { fileOf(it.id) != null }

    /** L'ultimo elenco delle raccolte letto dal server (anche in una volta prima): senza rete si mostra questo. */
    @Volatile var lastCollections: List<LibraryNode> = savedCollections.load().orEmpty().let(::collectionNodes)
        private set

    /** Com'è andata l'ultima lettura delle raccolte: true risponde, false no, null non si sa ancora. */
    @Volatile var reachable: Boolean? = null
        private set

    /**
     * Le raccolte del server: ogni prima cartella della musica di Navidrome è una playlist
     * riconosciuta dal commento ([Playlist.isPcCollection], le crea l'app web), dalla A alla Z.
     */
    suspend fun collections(): List<LibraryNode> {
        val found = try {
            client.playlists().filter { it.isPcCollection }.map { Playlist(it.id, it.name, it.songCount, it.coverArt, it.comment) }
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            reachable = false
            trouble = io.github.baldborne94.baldmusic.core.subsonic.ServerTrouble.explain(e)
            throw e
        }
        val wasDown = reachable == false
        reachable = true
        trouble = null
        val nodes = collectionNodes(found)
        if (nodes != lastCollections) runCatching { savedCollections.save(found) }
        lastCollections = nodes
        if (wasDown) onBack()
        return nodes
    }

    private fun collectionNodes(list: List<Playlist>) = list
        .sortedBy { ArtistNames.sortKey(it.name) }
        .map { playlistNode(it).copy(subtitle = "Raccolta · ${count(it.songCount ?: 0)}" + onPhoneMark(it.id)) }

    /** «· scaricata» accanto a una playlist o raccolta scaricata: si apre anche senza rete. */
    private fun onPhoneMark(playlistId: String) =
        if (offline().has(MediaId(KEY, PLAYLIST, playlistId).toString())) " · $DOWNLOADED_MARK" else ""

    /**
     * Cosa dire sopra le raccolte quando il server non risponde (null = risponde, o non si sa).
     * Con la musica sul NAS è quasi sempre Tailscale spento sul telefono.
     */
    fun notice(): String? {
        if (reachable != false) return null
        val why = trouble ?: return if (lastCollections.isNotEmpty()) OFFLINE_SAVED else OFFLINE
        return if (lastCollections.isNotEmpty()) "$why $SAVED_BELOW" else why
    }

    /**
     * Il motivo preciso dell'ultima lettura non riuscita, se il server ha risposto qualcosa
     * ([io.github.baldborne94.baldmusic.core.subsonic.ServerTrouble]); null se non ha risposto.
     */
    @Volatile var trouble: String? = null
        private set

    /**
     * Le raccolte per «La tua musica» (Home, Libreria, Auto): mai un errore e mai più di
     * [waitMs] di attesa (in macchina col server spento o fuori rete); senza risposta l'ultimo
     * elenco letto. La lettura lenta finisce per conto suo, e chi chiede mentre è in corso
     * aspetta quella invece di farne un'altra.
     */
    suspend fun collectionsOrLast(waitMs: Long = LibraryTree.SEARCH_WAIT_MS): List<LibraryNode> {
        val job = synchronized(this) {
            reading?.takeIf { it.isActive } ?: background.async { collections() }.also { reading = it }
        }
        return try {
            withTimeoutOrNull(waitMs) { job.await() } ?: lastCollections.also { reachable = false; trouble = null }
        } catch (e: CancellationException) {
            if (job.isCancelled) lastCollections else throw e
        } catch (e: Exception) {
            lastCollections
        }
    }

    private val background = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    @Volatile private var reading: Deferred<List<LibraryNode>>? = null

    /**
     * «Togli da questa raccolta» (o playlist) del server: escono i brani [songIds], i file restano
     * sul NAS. La playlist si rilegge subito prima, così si tolgono le righe giuste anche se è
     * cambiata nel frattempo (dal sito). Una raccolta non li riprende: chi allinea le cartelle
     * (sito e telefono) aggiunge solo i brani arrivati dopo. Quanti ne ha tolti.
     */
    suspend fun removeFromPlaylist(playlistId: String, songIds: Set<String>): Int {
        val indexes = indexesOf(client.playlist(playlistId).entry.map { it.id }, songIds)
        if (indexes.isNotEmpty()) client.updatePlaylist(playlistId, removeIndexes = indexes)
        return indexes.size
    }

    override suspend fun node(id: MediaId): LibraryNode? =
        if (id.kind == DOWNLOADED_SET) id.id?.let { offline().set(it) }?.let(::downloadedNode) else null

    private fun downloadedNode(set: DownloadedSet) = LibraryNode(
        mediaId = MediaId(KEY, DOWNLOADED_SET, set.key).toString(),
        title = set.title,
        kind = Kind.PLAYLIST,
        subtitle = listOfNotNull(set.subtitle, count(set.songs.size)).joinToString(" · "),
        artwork = set.coverArt?.let { "$KEY/$it" },
    )

    override suspend fun track(id: MediaId): LibraryNode? {
        val songId = id.id ?: return null
        // Scaricato: si suona senza chiedere niente al server (anche senza rete).
        val song = offline().song(songId) ?: shared[songId] ?: lastRandom.firstOrNull { it.id == songId } ?: runCatching { client.song(songId) }.getOrNull() ?: return null
        return songNode(song, id.parent)
    }

    override val network get() = true

    override suspend fun search(query: String): List<LibraryNode> {
        val r = client.search(query)
        return r.artist.map(::artistNode) + r.album.map(::albumNode) + r.song.map { songNode(it, null) }
    }

    /** I brani di singoli e album da un brano, per anno e titolo. */
    private suspend fun looseSongs(albums: List<Album>) =
        songsOf(albums).sortedWith(compareBy({ it.year ?: 0 }, { it.title.lowercase() }))

    /** Il nome con cui ordinare: Navidrome manda "sortName" vuoto a chi non ha il tag. */
    private val Artist.orderName get() = sortName?.takeIf { it.isNotBlank() } ?: name

    /** I brani di tanti piccoli album, pochi alla volta per non intasare il server. */
    private suspend fun songsOf(albums: List<Album>): List<Song> = albums.chunked(6).flatMap { chunk ->
        coroutineScope { chunk.map { a -> async { runCatching { client.album(a.id).song }.getOrDefault(emptyList()) } }.awaitAll() }
    }.flatten()

    private fun count(n: Int) = if (n == 1) "1 brano" else "$n brani"

    /** Il mix già pescato: chi lo riapre trova gli stessi brani della coda in corso. */
    fun stableRandomId() = MediaId(KEY, RANDOM, "last")

    private fun albumNode(a: Album) = LibraryNode(
        mediaId = MediaId(KEY, ALBUM, a.id).toString(),
        title = a.name,
        kind = Kind.ALBUM,
        subtitle = a.artist,
        artist = a.artist,
        artwork = a.coverArt?.let { "$KEY/$it" },
        year = a.shownYear,
    )

    private fun artistNode(a: Artist) = LibraryNode(
        mediaId = MediaId(KEY, ARTIST, a.id).toString(),
        title = a.name,
        kind = Kind.ARTIST,
        subtitle = a.albumCount?.let { if (it == 1) "1 album" else "$it album" },
        artwork = (a.coverArt ?: "ar-${a.id}").let { "$KEY/$it" },
        gridChildren = true,
    )

    private fun playlistNode(p: Playlist) = LibraryNode(
        mediaId = MediaId(KEY, PLAYLIST, p.id).toString(),
        title = p.name,
        kind = Kind.PLAYLIST,
        subtitle = p.songCount?.let { (if (it == 1) "1 brano" else "$it brani") + onPhoneMark(p.id) },
        artwork = p.coverArt?.let { "$KEY/$it" },
    )

    private fun songNode(s: Song, parent: MediaId?) = LibraryNode(
        mediaId = MediaId.track(KEY, s.id, parent).toString(),
        title = s.title,
        kind = Kind.TRACK,
        subtitle = s.artist,
        artist = s.artist,
        album = s.album,
        artwork = s.coverArt?.let { "$KEY/$it" },
        durationMs = s.duration?.let { it * 1000L },
        trackNumber = s.track,
        discNumber = s.discNumber,
        year = s.year,
        streamUri = fileOf(s.id) ?: client.streamUrl(s.id),
        albumId = s.albumId?.let { MediaId(KEY, ALBUM, it).toString() },
        artistId = s.artistId?.let { MediaId(KEY, ARTIST, it).toString() },
        replayGain = s.replayGain?.let { ReplayGain(it.trackGain, it.albumGain, it.trackPeak, it.albumPeak) },
    )

    companion object {
        /** Le righe da togliere (anche un brano che c'è due volte), dall'ultima: così gli indici restano giusti. */
        fun indexesOf(entries: List<String>, songIds: Set<String>): List<Int> =
            entries.indices.filter { entries[it] in songIds }.reversed()

        const val KEY = "remote"

        /** Il server non risponde e ci sono le raccolte dell'ultima volta. */
        const val OFFLINE_SAVED = "Il NAS non risponde: accendi Tailscale. Qui sotto le raccolte dell'ultima volta: quelle scaricate si ascoltano anche adesso, le altre quando torna."

        /** Dopo il motivo preciso, quando ci sono le raccolte dell'ultima volta. */
        const val SAVED_BELOW = "Qui sotto le raccolte dell'ultima volta: quelle scaricate si ascoltano anche adesso, le altre quando torna."

        /**
         * Il segno di una playlist o raccolta scaricata. Generico (scelta dell'utente: «non
         * scrivere sul telefono, qualcosa per qualunque dispositivo»: anche il tablet).
         */
        const val DOWNLOADED_MARK = "scaricata"

        /** Quanto aspettare il server per uno scaricato: poi si apre dal telefono. */
        const val OFFLINE_WAIT_MS = 3_000L

        /** Il server non risponde e non si sa ancora quali raccolte ha. */
        const val OFFLINE = "Il NAS non risponde: accendi Tailscale per vedere le sue raccolte."
        const val RECENT = "recent"
        const val ALBUMS = "albums"
        const val ARTISTS = "artists"
        const val PLAYLISTS = "playlists"
        const val COLLECTIONS = "collections"
        const val STARRED = "starred"
        const val RANDOM = "random"
        const val ALBUM = "album"
        const val ARTIST = "artist"
        const val ARTIST_SINGLES = "artistsingles"
        const val PLAYLIST = "playlist"
        const val DOWNLOADED = "downloaded"
        const val DOWNLOADED_SET = "downloadedset"
    }
}
