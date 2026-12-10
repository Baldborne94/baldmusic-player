package io.github.baldborne94.baldmusic.core.subsonic

import java.net.ConnectException
import java.net.NoRouteToHostException
import java.net.SocketTimeoutException
import java.net.UnknownHostException
import javax.net.ssl.SSLException

/**
 * Perché il server non ha dato le raccolte, in parole da mostrare (resoconto dell'utente:
 * «perché mi dà "Il NAS non risponde" se Tailscale è su?»). L'avviso diceva sempre «accendi
 * Tailscale», anche quando Tailscale andava e il problema era altrove: Navidrome fermo sul NAS
 * (`tailscale serve` risponde 502), utente o password cambiati, indirizzo che non si trova.
 * Null = nessuna risposta in tempo, o non si sa: resta l'avviso di sempre.
 */
object ServerTrouble {
    fun explain(error: Throwable?): String? {
        val e = error ?: return null
        if (e is SubsonicException) {
            e.httpStatus?.let { status ->
                return when (status) {
                    502, 503, 504 -> "Tailscale sul NAS risponde, ma Navidrome no ($status): il contenitore di Navidrome è fermo? Avvialo in Docker sul NAS."
                    401, 403 -> "Il NAS non lascia entrare ($status): controlla l'indirizzo in Impostazioni → Server."
                    404 -> "All'indirizzo del server non c'è Navidrome (404): controlla l'indirizzo e la porta (:8443) in Impostazioni → Server."
                    else -> "Il NAS risponde con un errore ($status)."
                }
            }
            e.code?.let { code ->
                return when (code) {
                    40, 41 -> "Navidrome rifiuta utente o password: ricollegati in Impostazioni → Server."
                    else -> "Navidrome risponde con un errore: ${e.message}"
                }
            }
            if (e.cause == null && e.message?.startsWith("Risposta non valida") == true) {
                return "All'indirizzo del server risponde qualcosa che non è Navidrome: controlla l'indirizzo e la porta (:8443)."
            }
        }
        return when (rootCause(e)) {
            is UnknownHostException -> "Il telefono non trova l'indirizzo del NAS: Tailscale è acceso e senza avvisi (triangolo rosso)?"
            is ConnectException, is NoRouteToHostException -> "Il NAS rifiuta la connessione: Tailscale o Navidrome sul NAS sono fermi? Controlla i contenitori in Docker."
            is SSLException -> "Il certificato HTTPS del NAS non va: riavvia il contenitore di Tailscale sul NAS."
            is SocketTimeoutException -> null
            else -> null
        }
    }

    private fun rootCause(e: Throwable): Throwable {
        var c: Throwable = e
        while (true) c = c.cause?.takeIf { it !== c } ?: return c
    }
}
