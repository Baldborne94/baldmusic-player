package io.github.baldborne94.baldmusic.core

import io.github.baldborne94.baldmusic.core.library.StreamRetry
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

class StreamRetryTest {
    @Test
    fun `attese limitate per rete e NAS temporaneamente indisponibile`() {
        for (code in listOf(null, 408, 500, 502, 503, 504)) {
            assertEquals(listOf(500L, 1000L, 2000L, 4000L), (1..4).map { StreamRetry.delayMs(it, code) })
            assertNull(StreamRetry.delayMs(5, code))
        }
    }

    @Test
    fun `niente tentativi su accesso negato file assenti o limiti del server`() {
        for (code in listOf(401, 403, 404, 416, 429)) assertNull(StreamRetry.delayMs(1, code))
    }
}
