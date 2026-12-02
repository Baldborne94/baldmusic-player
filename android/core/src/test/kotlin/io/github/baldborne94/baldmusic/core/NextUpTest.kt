package io.github.baldborne94.baldmusic.core

import io.github.baldborne94.baldmusic.core.library.NextUp
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

class NextUpTest {
    private val authority = "io.github.baldborne94.baldmusic.artwork"

    @Test
    fun `la copertina del brano dopo si prepara prima, se e nostra e diversa`() {
        val a = "content://$authority/remote/al-1"
        val b = "content://$authority/remote/al-2"
        assertEquals(b, NextUp.coverToWarm(a, b, authority))
        // Stesso disco: è già quella che si vede.
        assertNull(NextUp.coverToWarm(a, a, authority))
        // Niente brano dopo, o una copertina che non prepariamo noi.
        assertNull(NextUp.coverToWarm(a, null, authority))
        assertNull(NextUp.coverToWarm(a, "https://example.org/x.jpg", authority))
        assertNull(NextUp.coverToWarm(a, "content://altra.app/remote/al-2", authority))
    }

    @Test
    fun `si scarica abbastanza del brano dopo per partire subito`() {
        assertTrue(NextUp.PRELOAD_MS in 5_000L..30_000L)
    }
}
