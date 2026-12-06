package io.github.baldborne94.baldmusic.core

import io.github.baldborne94.baldmusic.core.library.DownloadedSet
import io.github.baldborne94.baldmusic.core.library.MediaId
import io.github.baldborne94.baldmusic.core.library.RemoteSource
import io.github.baldborne94.baldmusic.core.library.ServerDownloads
import io.github.baldborne94.baldmusic.core.subsonic.Credentials
import io.github.baldborne94.baldmusic.core.subsonic.Song
import io.github.baldborne94.baldmusic.core.subsonic.SubsonicClient
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.runTest
import mockwebserver3.Dispatcher
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import mockwebserver3.RecordedRequest
import okhttp3.OkHttpClient
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class ServerDownloadsTest {
    private fun song(id: String, cover: String? = "al-1") = Song(id, "Brano $id", artist = "Queen", album = "A Night at the Opera", duration = 200, coverArt = cover)
    private val album = DownloadedSet("remote/album/al-1", "A Night at the Opera", "Queen", "al-1", listOf(song("s1"), song("s2")))
    private val playlist = DownloadedSet("remote/playlist/p9", "Corsa", coverArt = "pl-9", songs = listOf(song("s2"), song("s3", cover = "al-3")))

    @Test
    fun `si scarica quello che manca e si cancella quello che non serve piu`() {
        val d = ServerDownloads().with(album).with(playlist)
        assertEquals(listOf("s1", "s3") to setOf("s9"), d.plan(present = setOf("s2", "s9")))
        // Tolto l'album: s2 resta, perché c'è anche nella playlist.
        assertEquals(emptyList<String>() to setOf("s1"), d.without("remote/album/al-1").plan(present = setOf("s1", "s2", "s3")))
        assertEquals(setOf("al-1", "pl-9", "al-3"), d.covers)
    }

    @Test
    fun `scaricata di nuovo, una playlist cambiata sul PC prende il posto di quella di prima`() {
        val d = ServerDownloads().with(playlist).with(playlist.copy(songs = listOf(song("s4"))))
        assertEquals(1, d.sets.size)
        assertEquals(setOf("s4"), d.songIds)
    }

    @Test
    fun `si scaricano solo album e playlist del server`() {
        assertTrue(ServerDownloads.downloadable("remote/album/al-1"))
        assertTrue(ServerDownloads.downloadable("remote/playlist/p9"))
        assertFalse(ServerDownloads.downloadable("remote/artist/ar-1"))
        assertFalse(ServerDownloads.downloadable("local/album/x"))
        assertFalse(ServerDownloads.downloadable("remote/track/s1|remote/album/al-1"))
    }

    @Test
    fun `senza rete i scaricati si sfogliano e suonano dal file`() = runTest {
        // Un server che non risponde: niente di quello che segue deve chiedergli qualcosa.
        val client = SubsonicClient(Credentials.create("http://127.0.0.1:9", "u", "p", "s"), OkHttpClient())
        val d = ServerDownloads().with(album)
        val source = RemoteSource(client, offline = { d }, fileOf = { id -> "file:///musica/$id.audio".takeIf { id == "s1" } })
        val section = source.sections().first()
        assertEquals("Scaricati sul telefono", section.title)
        val sets = source.children(MediaId.parse(section.mediaId)!!)
        assertEquals(listOf("A Night at the Opera"), sets.map { it.title })
        assertEquals("Queen · 2 brani", sets.single().subtitle)
        val tracks = source.children(MediaId.parse(sets.single().mediaId)!!)
        assertEquals(listOf("Brano s1", "Brano s2"), tracks.map { it.title })
        val played = source.track(MediaId.parse(tracks.first().mediaId)!!)!!
        assertEquals("file:///musica/s1.audio", played.streamUri)
        // Non ancora scaricato del tutto: dal server.
        assertTrue(source.track(MediaId.parse(tracks[1].mediaId)!!)!!.streamUri!!.contains("/rest/stream"))
    }

    @Test
    fun `senza niente scaricato la sezione non c'e`() = runTest {
        val client = SubsonicClient(Credentials.create("http://127.0.0.1:9", "u", "p", "s"), OkHttpClient())
        assertFalse(RemoteSource(client).sections().any { it.title == "Scaricati sul telefono" })
    }

    @Test
    fun `senza rete una raccolta o un album scaricati si aprono anche dalle Raccolte`() = runTest {
        // Server spento: la raccolta (remote/playlist/p9) si apre coi brani che sono sul telefono.
        val client = SubsonicClient(Credentials.create("http://127.0.0.1:9", "u", "p", "s"), OkHttpClient())
        val d = ServerDownloads().with(album).with(playlist)
        val onPhone = setOf("s1", "s2")
        val source = RemoteSource(client, offline = { d }, fileOf = { id -> "file:///musica/$id.audio".takeIf { id in onPhone } })
        val tracks = source.children(MediaId.parse("remote/playlist/p9")!!)
        // s3 non è ancora arrivato sul telefono: senza rete non si suonerebbe.
        assertEquals(listOf("Brano s2"), tracks.map { it.title })
        assertEquals("remote/track/s2|remote/playlist/p9", tracks.single().mediaId)
        assertEquals("file:///musica/s2.audio", tracks.single().streamUri)
        assertEquals(listOf("Brano s1", "Brano s2"), source.children(MediaId.parse("remote/album/al-1")!!).map { it.title })
        // Una playlist non scaricata, senza rete, resta un errore (la pagina lo dice).
        assertFailsWith<Exception> { source.children(MediaId.parse("remote/playlist/altra")!!) }
    }

    @Test
    fun `un server che non risponde non fa aspettare uno scaricato`() = runBlocking {
        val server = MockWebServer()
        server.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse {
                Thread.sleep(2_000)
                return MockResponse.Builder().body("""{"subsonic-response":{"status":"ok","playlist":{"id":"p9","name":"Corsa","entry":[]}}}""").build()
            }
        }
        server.start()
        try {
            val client = SubsonicClient(Credentials.create(server.url("/").toString(), "u", "p", "s"), OkHttpClient())
            val d = ServerDownloads().with(playlist)
            val source = RemoteSource(client, offline = { d }, fileOf = { id -> "file:///musica/$id.audio" }, offlineWaitMs = 200)
            val started = System.nanoTime()
            val tracks = source.children(MediaId.parse("remote/playlist/p9")!!)
            assertTrue((System.nanoTime() - started) / 1_000_000 < 1_500)
            assertEquals(listOf("Brano s2", "Brano s3"), tracks.map { it.title })
        } finally {
            server.close()
        }
    }

    @Test
    fun `col server acceso vale l'elenco del server, e lo scaricato ha il segno sul telefono`() = runBlocking {
        val server = MockWebServer()
        server.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse {
                val body = when (request.url.encodedPath.substringAfterLast('/')) {
                    "getPlaylist" -> """"playlist":{"id":"p9","name":"Corsa","entry":[{"id":"s2","title":"Brano s2"},{"id":"s7","title":"Nuovo"}]}"""
                    else -> """"playlists":{"playlist":[{"id":"p9","name":"Corsa","songCount":2,"comment":"Raccolta della cartella «Corsa» · BaldMusic"},{"id":"p1","name":"Altra","songCount":3}]}"""
                }
                return MockResponse.Builder().body("""{"subsonic-response":{"status":"ok",$body}}""").build()
            }
        }
        server.start()
        try {
            val client = SubsonicClient(Credentials.create(server.url("/").toString(), "u", "p", "s"), OkHttpClient())
            val d = ServerDownloads().with(playlist)
            val source = RemoteSource(client, offline = { d }, fileOf = { id -> "file:///musica/$id.audio".takeIf { id == "s2" } })
            assertEquals(listOf("Brano s2", "Nuovo"), source.children(MediaId.parse("remote/playlist/p9")!!).map { it.title })
            assertEquals(listOf("Raccolta · 2 brani · sul telefono"), source.collections().map { it.subtitle })
            assertEquals(listOf("3 brani"), source.children(MediaId.parse("remote/playlists")!!).map { it.subtitle })
        } finally {
            server.close()
        }
    }
}
