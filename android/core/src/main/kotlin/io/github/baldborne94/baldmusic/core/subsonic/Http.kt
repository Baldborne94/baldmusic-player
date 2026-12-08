package io.github.baldborne94.baldmusic.core.subsonic

import okhttp3.OkHttpClient
import java.util.concurrent.TimeUnit

/**
 * Il client HTTP dell'app (server, copertine, testi, streaming).
 *
 * Resoconto dell'utente: «a volte sembra metterci un po' a trovare la connessione al NAS, si
 * blocca». Una connessione al NAS tenuta aperta per riusarla muore in silenzio quando il telefono
 * cambia rete (Wi‑Fi di casa → dati, o al risveglio con Tailscale che si ricollega): nessuno la
 * chiude, e la richiesta dopo ci restava appesa fino al timeout di lettura (30 s). Due rimedi:
 * - [PING_SECONDS]: sulle connessioni HTTP/2 (come `tailscale serve`) un ping ogni tanto, così
 *   una connessione morta si scopre in pochi secondi invece di aspettare il timeout;
 * - [NetworkWatch]: quando cambia la rete l'app butta le connessioni tenute da parte
 *   (`connectionPool.evictAll()`), e la richiesta dopo ne apre una nuova sulla rete giusta.
 */
object Http {
    const val CONNECT_SECONDS = 10L
    const val READ_SECONDS = 30L
    const val PING_SECONDS = 10L

    fun client(): OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(CONNECT_SECONDS, TimeUnit.SECONDS)
        .readTimeout(READ_SECONDS, TimeUnit.SECONDS)
        .pingInterval(PING_SECONDS, TimeUnit.SECONDS)
        .build()
}

/**
 * Quale rete usa il telefono adesso (l'identificativo della rete predefinita di Android): a ogni
 * cambio vero le connessioni tenute da parte non valgono più ([Http]). La prima rete vista
 * all'avvio non è un cambio.
 */
class NetworkWatch {
    private var current: Long? = null
    private var seen = false

    /** È arrivata [network] (null = nessuna rete): true se bisogna buttare le connessioni. */
    @Synchronized
    fun changed(network: Long?): Boolean {
        val first = !seen
        seen = true
        if (network == current) return false
        current = network
        return !first
    }
}
