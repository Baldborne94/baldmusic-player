package io.github.baldborne94.baldmusic.core.library

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.async
import kotlinx.coroutines.withTimeoutOrNull

/**
 * L'albero unico che vedono sia l'app sia Android Auto. Smista gli ID verso la
 * sorgente giusta e ricostruisce le code a partire da un brano scelto.
 */
class LibraryTree(
    private val sources: () -> List<MusicSource>,
    private val clock: () -> Long = System::currentTimeMillis,
) {
    private data class Cached(val at: Long, val nodes: List<LibraryNode>)

    // Android Auto chiede i figli a pagine: senza cache ogni pagina rifarebbe la query.
    private val cache = object : LinkedHashMap<String, Cached>(64, 0.75f, true) {
        override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, Cached>?) = size > 64
    }

    fun invalidate() = synchronized(cache) { cache.clear() }

    private fun source(key: String) = sources().firstOrNull { it.key == key }

    fun rootNodes(): List<LibraryNode> = sources().map {
        LibraryNode(mediaId = it.key, title = it.title, kind = LibraryNode.Kind.SOURCE)
    }

    /** I figli di [mediaId]; un elenco già letto da meno di [maxAgeMs] non si richiede alla sorgente. */
    suspend fun children(mediaId: String, maxAgeMs: Long = CACHE_MS): List<LibraryNode> {
        if (mediaId == MediaId.ROOT) return rootNodes()
        val id = MediaId.parse(mediaId) ?: return emptyList()
        val src = source(id.source) ?: return emptyList()
        if (!src.cacheable) return if (id.kind == null) src.sections() else src.children(id)
        synchronized(cache) { cache[mediaId] }?.let { if (clock() - it.at < maxAgeMs) return it.nodes }
        val nodes = if (id.kind == null) src.sections() else src.children(id)
        synchronized(cache) { cache[mediaId] = Cached(clock(), nodes) }
        return nodes
    }

    suspend fun node(mediaId: String): LibraryNode? {
        if (mediaId == MediaId.ROOT) return LibraryNode(MediaId.ROOT, "BaldMusic", LibraryNode.Kind.SOURCE)
        val id = MediaId.parse(mediaId) ?: return null
        val src = source(id.source) ?: return null
        if (id.isTrack) return src.track(id)
        if (id.kind == null) return rootNodes().firstOrNull { it.mediaId == mediaId }
        src.node(id)?.let { return it }
        // Un contenitore si trova tra i figli di chi l'ha elencato: basta il titolo
        // dall'elenco già in cache, senza una chiamata apposita.
        synchronized(cache) { cache.values.toList() }.forEach { c ->
            c.nodes.firstOrNull { it.mediaId == mediaId }?.let { return it }
        }
        return LibraryNode(mediaId, "", LibraryNode.Kind.SECTION)
    }

    /**
     * Coda da riprodurre quando si sceglie [mediaId]:
     * - un brano con contenitore → tutto il contenitore, partendo da quel brano;
     * - un brano senza contenitore → solo lui;
     * - un contenitore (album, playlist…) → tutti i suoi brani.
     */
    suspend fun queueFor(mediaId: String): Pair<List<LibraryNode>, Int> {
        val id = MediaId.parse(mediaId) ?: return emptyList<LibraryNode>() to 0
        // Si suona l'elenco che è sullo schermo, anche se letto da un po' ([QUEUE_CACHE_MS]):
        // richiederlo al server costava un giro in rete a ogni tocco, lento fuori casa con Tailscale.
        if (!id.isTrack) return playableIn(mediaId, QUEUE_CACHE_MS) to 0
        val parent = id.parent
        if (parent != null) {
            val siblings = playableIn(parent.toString(), QUEUE_CACHE_MS)
            // Stessa sorgente e stesso ID: una playlist può avere "local/track/5" e "remote/track/5".
            val index = siblings.indexOfFirst { MediaId.parse(it.mediaId)?.let { s -> s.source == id.source && s.id == id.id } == true }
            if (index >= 0) return siblings to index
        }
        val single = source(id.source)?.track(id) ?: return emptyList<LibraryNode>() to 0
        return listOf(single) to 0
    }

    /** Tutti i brani riproducibili sotto un contenitore, completi di streamUri. */
    suspend fun playableIn(mediaId: String, maxAgeMs: Long = CACHE_MS): List<LibraryNode> {
        val nodes = children(mediaId, maxAgeMs)
        val tracks = nodes.filter { it.playable }
        if (tracks.isNotEmpty()) return tracks.map { resolve(it) }.filterNotNull()
        // Un artista contiene album e la sezione dei singoli: si scende di un livello.
        val insideArtist = MediaId.parse(mediaId)?.kind == "artist"
        return nodes.filter { it.kind == LibraryNode.Kind.ALBUM || (insideArtist && it.kind == LibraryNode.Kind.SECTION) }
            .flatMap { album -> children(album.mediaId, maxAgeMs).filter { it.playable } }
            .mapNotNull { resolve(it) }
    }

    suspend fun resolve(node: LibraryNode): LibraryNode? =
        if (node.streamUri != null) node else MediaId.parse(node.mediaId)?.let { source(it.source)?.track(it) }

    suspend fun resolve(mediaId: String): LibraryNode? {
        val id = MediaId.parse(mediaId) ?: return null
        return if (id.isTrack) source(id.source)?.track(id) else null
    }

    /**
     * Cerca in tutte le sorgenti insieme. Quelle che passano dalla rete ([MusicSource.network],
     * il server) si aspettano al massimo [waitMs]: quello che non hanno trovato in tempo resta
     * fuori. In macchina il PC di casa spento o fuori rete faceva aspettare ogni ricerca fino al
     * timeout della connessione (10 s e più), e la richiesta a voce («Ok Google, metti … su
     * BaldMusic») non suonava niente. Le sorgenti del telefono si aspettano sempre (la prima
     * lettura di una libreria grande può essere lenta). La ricerca lenta finisce per conto suo.
     */
    suspend fun search(query: String, waitMs: Long = SEARCH_WAIT_MS): List<LibraryNode> {
        val all = sources()
        val pending = all.map { src -> searches.async { runCatching { src.search(query) }.getOrDefault(emptyList()) } }
        val deadline = System.nanoTime() + waitMs * 1_000_000
        return all.indices.flatMap { i ->
            if (!all[i].network) return@flatMap pending[i].await()
            val left = (deadline - System.nanoTime()) / 1_000_000
            withTimeoutOrNull(left.coerceAtLeast(1)) { pending[i].await() }.orEmpty()
        }
    }

    /** Le ricerche girano qui, non nella chiamata: una sorgente lenta non tiene ferma la risposta. */
    private val searches = CoroutineScope(SupervisorJob() + Dispatchers.Default)

    companion object {
        /** Quanto aspettare le sorgenti in una ricerca ([search]). */
        const val SEARCH_WAIT_MS = 5_000L

        const val CACHE_MS = 2 * 60 * 1000L

        /**
         * Per la coda di un brano toccato basta l'elenco letto nell'ultima ora: è quello che si
         * vede nella pagina. Un cambio fatto dall'app svuota comunque la cache ([invalidate]).
         */
        const val QUEUE_CACHE_MS = 60 * 60 * 1000L
    }
}
