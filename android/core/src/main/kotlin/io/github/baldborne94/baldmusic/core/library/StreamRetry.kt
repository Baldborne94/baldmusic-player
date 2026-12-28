package io.github.baldborne94.baldmusic.core.library

/** Solo letture HTTP dello stream. I tentativi appartengono al caricamento corrente. */
object StreamRetry {
    const val LIMIT = 4

    fun delayMs(attempt: Int, status: Int?): Long? {
        if (attempt !in 1..LIMIT) return null
        if (status != null && status !in setOf(408, 500, 502, 503, 504)) return null
        return 500L shl (attempt - 1)
    }
}
