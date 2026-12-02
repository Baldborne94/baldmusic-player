package io.github.baldborne94.baldmusic.core.library

/**
 * Il brano dopo, pronto prima di arrivarci (resoconto dell'utente: fuori casa, saltando un
 * brano dall'orologio, il NAS faceva aspettare 2–4 s l'audio e fino a 6 s la copertina).
 * Mentre suona un brano il lettore scarica già l'inizio del prossimo ([PRELOAD_MS], nell'ordine
 * del casuale se è acceso) e la copertina del prossimo si prepara in sottofondo ([coverToWarm]):
 * con ⏭ partono subito.
 */
object NextUp {
    /** Quanto del brano dopo si scarica prima: abbastanza per partire subito e decidere se saltarlo. */
    const val PRELOAD_MS = 15_000L

    /**
     * La copertina del brano dopo da preparare: solo le nostre (`content://<authority>/…`, quelle
     * dell'ArtworkProvider dell'app) e non quella che si vede già.
     */
    fun coverToWarm(current: String?, next: String?, authority: String): String? =
        next?.takeIf { it.startsWith("content://$authority/") && it != current }
}
