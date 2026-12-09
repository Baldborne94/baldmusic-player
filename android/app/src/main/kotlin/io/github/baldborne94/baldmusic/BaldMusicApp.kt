package io.github.baldborne94.baldmusic

import android.app.Application
import android.content.Context
import io.github.baldborne94.baldmusic.core.library.FolderCollection
import io.github.baldborne94.baldmusic.core.library.LibraryTree
import io.github.baldborne94.baldmusic.core.library.LocalCatalog
import io.github.baldborne94.baldmusic.core.library.MediaId
import io.github.baldborne94.baldmusic.core.library.MusicSource
import io.github.baldborne94.baldmusic.core.library.PersonalSource
import io.github.baldborne94.baldmusic.core.library.RemoteSource
import io.github.baldborne94.baldmusic.core.podcast.PodcastSource
import io.github.baldborne94.baldmusic.core.subsonic.Credentials
import io.github.baldborne94.baldmusic.core.subsonic.SubsonicClient
import io.github.baldborne94.baldmusic.data.Backups
import io.github.baldborne94.baldmusic.data.LyricsRepository
import io.github.baldborne94.baldmusic.data.LyricsWorker
import io.github.baldborne94.baldmusic.data.PodcastWorker
import io.github.baldborne94.baldmusic.data.Podcasts
import io.github.baldborne94.baldmusic.data.UserData
import io.github.baldborne94.baldmusic.diagnostics.Problems
import io.github.baldborne94.baldmusic.library.LocalSource
import io.github.baldborne94.baldmusic.update.Updater
import kotlinx.coroutines.flow.MutableStateFlow
import io.github.baldborne94.baldmusic.core.subsonic.Http
import io.github.baldborne94.baldmusic.core.subsonic.NetworkWatch
import okhttp3.OkHttpClient

/** Gli oggetti condivisi da interfaccia, servizio di riproduzione e provider delle copertine. */
class BaldMusicApp : Application() {

    lateinit var settings: Settings
        private set
    lateinit var local: LocalSource
        private set
    lateinit var userData: UserData
        private set
    lateinit var personal: PersonalSource
        private set

    /** Con ping e connessioni buttate a ogni cambio di rete: il NAS non resta «bloccato» ([Http]). */
    val http: OkHttpClient by lazy { Http.client() }

    private val networkWatch = NetworkWatch()

    /**
     * Wi‑Fi di casa → dati (o il contrario), Tailscale che si ricollega: le connessioni al NAS
     * tenute da parte non funzionano più e la richiesta dopo ci restava appesa. Si buttano, e
     * la prossima richiesta ne apre una nuova ([NetworkWatch]).
     */
    private fun watchNetwork() {
        val connectivity = getSystemService(android.net.ConnectivityManager::class.java) ?: return
        runCatching {
            connectivity.registerDefaultNetworkCallback(object : android.net.ConnectivityManager.NetworkCallback() {
                override fun onAvailable(network: android.net.Network) = networkChanged(network.networkHandle)
                override fun onLost(network: android.net.Network) = networkChanged(null)
            })
        }
    }

    private fun networkChanged(handle: Long?) {
        if (!networkWatch.changed(handle)) return
        http.connectionPool.evictAll()
        // Cambiata la rete (anche Tailscale acceso adesso) col NAS che sembrava spento: si riprova.
        if (::settings.isInitialized && remote?.reachable == false) settings.touch()
    }

    /** Chiusure improvvise e problemi annotati, per "Segnala un problema". */
    val problems: Problems by lazy { Problems(this) }

    val lyrics: LyricsRepository by lazy { LyricsRepository(this, http) }

    /** Backup della tua musica, a mano e in automatico in Download/BaldMusic. */
    /** Album e playlist del PC salvati sul telefono. */
    val serverDownloads by lazy { io.github.baldborne94.baldmusic.data.ServerDownloadsStore(this) }

    /** «Mi piace» e playlist uguali sul telefono e su Navidrome. */
    val serverSync by lazy { io.github.baldborne94.baldmusic.data.ServerSyncer(this) }
    val serverScan by lazy { io.github.baldborne94.baldmusic.data.ServerScanner(this) }
    /** Eliminare i brani anche dal NAS (nel suo cestino), con File Browser. */
    val nasFiles by lazy { io.github.baldborne94.baldmusic.data.NasFiles(this) }
    val backups: Backups by lazy { Backups(this, userData, local, podcasts) { settings } }

    /** I podcast che segui (anche quello privato di Patreon): un cambio di puntate rilegge l'albero. */
    val podcasts: Podcasts by lazy {
        Podcasts(this, http, onShowsChanged = { settings.touch() }, onNewEpisodes = { show, episodes -> PodcastWorker.announce(this, show, episodes) })
    }
    val podcastSource: PodcastSource by lazy { PodcastSource(shows = { podcasts.shows() }, library = { podcasts.library.value }, forPlayback = { podcasts.showsForPlayback() }, downloaded = { podcasts.localUri(it) }) }

    /** Aggiornamenti dell'app dalla release "apk-latest" di GitHub. */
    val updater: Updater by lazy { Updater(this, http) }

    /** Un solo albero: lo vedono identico l'app e Android Auto. */
    val tree: LibraryTree by lazy { LibraryTree(::sources) }

    /**
     * Fine del timer di spegnimento (millis), [SLEEP_END_OF_TRACK] per "a fine
     * brano", null se spento. Lo gestisce il servizio, l'interfaccia lo mostra.
     */
    val sleepTimer = MutableStateFlow<Long?>(null)

    /** Le cartelle del telefono all'ultima lettura: per ricreare le raccolte eliminate. */
    val phoneFolders = MutableStateFlow<List<FolderCollection>>(emptyList())

    private var remote: RemoteSource? = null
    private var remoteCreds: Credentials? = null

    override fun onCreate() {
        super.onCreate()
        // Per primo: se qualcosa chiude l'app, il resoconto si salva ("Segnala un problema").
        problems.install()
        watchNetwork()
        settings = Settings(this)
        // Tag letti dai file: si ricarica la libreria, come quando cambiano le impostazioni.
        local = LocalSource(
            this,
            onTagsRead = { settings.touch() },
            // Le cartelle diventano raccolte, e restano allineate ai file.
            onSongs = { songs ->
                val folders = LocalCatalog.folderCollections(songs)
                phoneFolders.value = folders
                userData.syncFolders(folders, songs.mapTo(HashSet()) { LocalCatalog.ref(it).id })
            },
            plays = { userData.value.allPlays.mapValues { it.value.count } },
            http = http,
            acoustIdKey = { settings.acoustIdKey },
        )
        userData = UserData(this)
        personal = PersonalSource(
            library = { userData.value },
            // I mix per decennio vengono dai decenni della musica del telefono.
            decades = { local.children(MediaId(LocalCatalog.KEY, LocalCatalog.DECADES)) },
            // Le raccolte del server (la musica sul NAS) stanno in «Raccolte» con quelle del telefono.
            serverCollections = { remoteSource()?.collectionsOrLast().orEmpty() },
            knownServerCollections = { remoteSource()?.lastCollections.orEmpty() },
            // «Il NAS non risponde: accendi Tailscale» in cima alle raccolte.
            serverNotice = { remoteSource()?.notice() },
        )
        backups.start()
        serverSync.start()
        // Testi scaricati in anticipo, per quando non c'è rete.
        LyricsWorker.schedule(this)
        // Puntate nuove dei podcast che segui, anche ad app chiusa.
        PodcastWorker.schedule(this)
    }

    /** La tua musica per prima: in Android Auto è la prima scheda. */
    fun sources(): List<MusicSource> = listOfNotNull(personal, local, remoteSource(), podcastSource.takeIf { podcasts.hasAny })

    @Synchronized
    fun remoteSource(): RemoteSource? {
        val creds = settings.credentials
        if (creds != remoteCreds) {
            remoteCreds = creds
            remote = creds?.let {
                RemoteSource(
                    SubsonicClient(it, http),
                    offline = { serverDownloads.state.value },
                    fileOf = serverDownloads::fileOf,
                    // Le raccolte dell'ultima volta, anche ad app chiusa e col NAS irraggiungibile.
                    savedCollections = io.github.baldborne94.baldmusic.data.SavedServerCollections(filesDir, it.url, it.user),
                    // Il NAS risponde di nuovo: si rilegge tutto e l'avviso «non risponde» sparisce.
                    onBack = { settings.touch() },
                )
            }
        }
        return remote
    }

    fun subsonic(): SubsonicClient? = settings.credentials?.let { SubsonicClient(it, http) }

    companion object {
        const val SLEEP_END_OF_TRACK = io.github.baldborne94.baldmusic.core.library.SleepTimer.END_OF_TRACK
    }
}

val Context.app: BaldMusicApp get() = applicationContext as BaldMusicApp
