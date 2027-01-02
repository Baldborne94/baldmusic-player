package io.github.baldborne94.baldmusic.core

import io.github.baldborne94.baldmusic.core.library.*
import java.io.File
import kotlinx.serialization.json.Json
import kotlin.test.Test
import kotlin.test.assertEquals

class DiscoveryTest {
    private val styles = listOf(
        DiscoveryStyle("Rock", listOf("A", "B"), listOf(listOf("Già", "Uno"), listOf("Nuovo", "Due"))),
        DiscoveryStyle("Pop", listOf("C"), listOf(listOf("Altro", "Tre"))),
    )
    private fun play(name: String, n: Int, title: String = name) = PlayCount(TrackRef(title, title, name), n, 0)

    @Test fun ranking() {
        val songs = listOf(play("C", 6), play("C", 6, "Bis"), play("A", 9, "Top"), play("a", 1), play("B", 2), play("GIA", 1))
        val picks = discover(songs, styles)
        assertEquals(listOf("Nuovo", "Altro"), picks.map { it.artist })
        assertEquals("Top", picks.first().source.title)
    }

    @Test fun sharedCatalog() {
        val raw = File("../../web/src/discovery/styles.json").readText()
        val catalog = Json.decodeFromString<List<DiscoveryStyle>>(raw)
        val picks = discover(listOf(play("Korn", 8), play("Tallah", 1)), catalog)
        assertEquals("Nonpoint", picks.single().artist)
        assertEquals("Bullet With a Name", picks.single().track)
        assertEquals("Korn", picks.single().source.artist)
    }

    @Test fun exhausted() {
        val songs = listOf(play("A", 5), play("Già", 1), play("Nuovo", 1), play("C", 0))
        assertEquals(0, discover(songs, styles).size)
    }
}
