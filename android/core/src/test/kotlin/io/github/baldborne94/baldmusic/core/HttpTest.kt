package io.github.baldborne94.baldmusic.core

import io.github.baldborne94.baldmusic.core.subsonic.Http
import io.github.baldborne94.baldmusic.core.subsonic.NetworkWatch
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class HttpTest {
    @Test
    fun `una connessione morta si scopre col ping invece di aspettare il timeout`() {
        val client = Http.client()
        assertEquals(10_000, client.pingIntervalMillis)
        assertEquals(10_000, client.connectTimeoutMillis)
        assertEquals(30_000, client.readTimeoutMillis)
    }

    @Test
    fun `cambiando rete si buttano le connessioni tenute da parte, non alla prima rete`() {
        val watch = NetworkWatch()
        // All'avvio: il Wi-Fi di casa.
        assertFalse(watch.changed(101))
        assertFalse(watch.changed(101))
        // Usciti di casa: i dati.
        assertTrue(watch.changed(202))
        // Nessuna rete (galleria), poi di nuovo i dati: due cambi.
        assertTrue(watch.changed(null))
        assertTrue(watch.changed(202))
        assertFalse(watch.changed(202))
    }

    @Test
    fun `senza rete all'avvio, la prima rete che arriva e un cambio`() {
        val watch = NetworkWatch()
        assertFalse(watch.changed(null))
        assertTrue(watch.changed(101))
    }
}
