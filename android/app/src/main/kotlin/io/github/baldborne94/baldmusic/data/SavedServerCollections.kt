package io.github.baldborne94.baldmusic.data

import io.github.baldborne94.baldmusic.core.library.RemoteSource
import io.github.baldborne94.baldmusic.core.subsonic.Playlist
import io.github.baldborne94.baldmusic.core.subsonic.md5Hex
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.Json
import java.io.File

/**
 * L'ultimo elenco delle raccolte del server, per server e utente (`files/raccolte-server-<hash>.json`):
 * aprendo l'app col NAS irraggiungibile (Tailscale spento) le raccolte si vedono lo stesso.
 * Solo nome, numero di brani, copertina e commento: niente brani né indirizzi.
 */
class SavedServerCollections(dir: File, url: String, user: String) : RemoteSource.SavedCollections {
    private val file = File(dir, "raccolte-server-${md5Hex("$url|$user").take(12)}.json")
    private val json = Json { ignoreUnknownKeys = true }

    override fun load(): List<Playlist>? =
        runCatching { json.decodeFromString(ListSerializer(Playlist.serializer()), file.readText()) }.getOrNull()

    override fun save(list: List<Playlist>) {
        val tmp = File(file.parentFile, file.name + ".tmp")
        tmp.writeText(json.encodeToString(ListSerializer(Playlist.serializer()), list))
        tmp.renameTo(file)
    }
}
