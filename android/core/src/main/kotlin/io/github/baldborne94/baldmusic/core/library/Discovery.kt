package io.github.baldborne94.baldmusic.core.library

import java.text.Normalizer
import kotlinx.serialization.Serializable

@Serializable
data class DiscoveryStyle(val genre: String, val seeds: List<String>, val picks: List<List<String>>)

data class Suggestion(val artist: String, val track: String, val genre: String, val source: TrackRef)

private fun key(name: String) =
    Normalizer.normalize(name, Normalizer.Form.NFKD).lowercase().filter { it.isLetterOrDigit() }

// Come sul web, il brano più ascoltato pesa due volte nel punteggio dell'artista.
fun discover(plays: Collection<PlayCount>, styles: List<DiscoveryStyle>): List<Suggestion> {
    val artists = plays.filter { it.count > 0 }.groupBy { key(it.track.artist.orEmpty()) }.filterKeys { it.isNotEmpty() }
    val ranked = artists.entries.sortedByDescending { (_, songs) -> songs.sumOf { it.count } + songs.maxOf { it.count } }
    val known = artists.keys.toMutableSet()
    val used = mutableSetOf<String>()
    return buildList {
        for ((id, songs) in ranked) {
            for (style in styles) {
                if (style.genre in used) continue
                if (style.seeds.none { key(it) == id } && style.picks.none { key(it.first()) == id }) continue
                val (artist, title) = style.picks.firstOrNull { key(it.first()) !in known } ?: continue
                known.add(key(artist))
                used.add(style.genre)
                add(Suggestion(artist, title, style.genre, songs.maxBy { it.count }.track))
                break
            }
        }
    }
}
