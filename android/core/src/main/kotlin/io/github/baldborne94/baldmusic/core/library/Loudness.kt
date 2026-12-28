package io.github.baldborne94.baldmusic.core.library

import kotlin.math.min
import kotlin.math.pow

/**
 * ReplayGain: *Album* (predefinito: ascoltando un disco le differenze volute restano; in
 * raccolte, playlist, mix e casuale ogni brano al suo livello), *Brano* (sempre ogni brano allo
 * stesso livello) o *Spento*.
 */
enum class ReplayGainMode { ALBUM, TRACK, OFF }

/**
 * Il volume uguale tra i brani, dai valori di ReplayGain nei tag. Si abbassa e basta:
 * un brano forte scende verso il livello di riferimento, uno piano resta com'è, e mai
 * oltre il picco (niente distorsione). Senza tag il brano suona com'è. Niente effetti,
 * niente equalizzatore: cambia solo il volume.
 */
object Loudness {

    /**
     * Quanto più forte del riferimento di ReplayGain (−18 LUFS, anche quello misurato dall'app)
     * finisce ogni brano: +4 dB = −14 LUFS, il livello di Spotify e YouTube. Con −18 i brani di
     * oggi (−8/−9 LUFS) scendevano di 9–10 dB e in macchina, col rumore della strada, BaldMusic
     * sembrava molto più bassa delle altre app. Si abbassa comunque e basta, mai oltre il picco.
     */
    const val PREAMP_DB = 4f

    /**
     * Volume da 0 a 1 per [rg] con la modalità scelta. Il guadagno dell'album vale solo ascoltando
     * un disco ([fromAlbum]: il brano è stato scelto dal suo album). Prima valeva sempre, e per i
     * file del telefono senza tag dell'album (Android li raggruppa per cartella) una raccolta
     * intera faceva da «album»: le canzoni restavano più alte o più basse l'una dell'altra.
     */
    fun volume(rg: ReplayGain?, mode: ReplayGainMode, fromAlbum: Boolean = true): Float {
        if (rg == null || mode == ReplayGainMode.OFF) return 1f
        val album = rg.albumGain?.takeIf { it.isFinite() }
        val track = rg.trackGain?.takeIf { it.isFinite() }
        val useAlbum = album != null && (track == null || (mode == ReplayGainMode.ALBUM && fromAlbum))
        val gain = (if (useAlbum) album else track) ?: return 1f
        // Se manca il picco associato al guadagno, usa l'altro picco valido.
        val tp = rg.trackPeak?.takeIf { it.isFinite() && it > 0f }
        val ap = rg.albumPeak?.takeIf { it.isFinite() && it > 0f }
        val peak = if (useAlbum) ap ?: tp else tp ?: ap
        var v = 10f.pow((gain + PREAMP_DB) / 20f)
        if (peak != null) v = min(v, 1f / peak)
        return v.coerceIn(0f, 1f)
    }

    /** Il brano [mediaId] è stato scelto dal suo album (il contenitore dopo «|» è un album). */
    fun fromAlbum(mediaId: String?): Boolean = mediaId != null && MediaId.parse(mediaId)?.parent?.kind == LocalCatalog.ALBUM
}
