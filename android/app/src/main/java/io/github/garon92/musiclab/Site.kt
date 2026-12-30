package io.github.garon92.musiclab

/**
 * Where the page lives inside the app, and how its addresses meet the APK's assets and the public site.
 *
 * The page loads from https://appassets.androidplatform.net/www/, a host that exists only inside the WebView and that
 * the app answers from the assets itself. An https origin of its own keeps IndexedDB, localStorage and Web Audio
 * working, and the songs stored under it survive every update of the app.
 */
object Site {
    const val HOST = "appassets.androidplatform.net"
    const val ROOT = "https://$HOST/www/"
    const val START = ROOT + "index.html"
    const val PUBLIC = "https://garon.cz/pocketband/"

    /** Every address of the public site: the band and the console on garon.cz, and the one that links from up to 1.106 carry. */
    private val PUBLIC_PATHS = mapOf("garon.cz" to listOf("/pocketband", "/musiclab"), "garon92.github.io" to listOf("/MusicLab"))

    /** The asset that answers a request on the app's host, or null when the request is for anything else. */
    fun asset(scheme: String?, host: String?, path: String?): String? {
        if (scheme != "https" || host != HOST || path == null || !path.startsWith("/www/")) return null
        val file = path.substring(1).let { if (it.endsWith("/")) it + "index.html" else it }
        val parts = file.split('/')
        if (parts.any { it.isEmpty() || it == "." || it == ".." || it.contains('\\') }) return null
        return file
    }

    /** Whether a navigation on the app's host stays on the page: index.html with any query and hash. */
    fun isPage(path: String?): Boolean = path == "/www/" || path == "/www/index.html"

    /** The page for a link to the public site, keeping its query and hash; null when it is a link elsewhere. */
    fun fromPublic(scheme: String?, host: String?, path: String?, query: String?, fragment: String?): String? {
        if (scheme?.lowercase() != "https") return null
        val p = path ?: return null
        if (PUBLIC_PATHS[host?.lowercase()].orEmpty().none { p == it || p.startsWith("$it/") }) return null
        return START + (if (query.isNullOrEmpty()) "" else "?$query") + (if (fragment.isNullOrEmpty()) "" else "#$fragment")
    }

    /** Any address of the page in a text, written as the public site's, where whoever receives it can open it. */
    fun toPublic(text: String): String = text.replace(Regex("""https://appassets\.androidplatform\.net/www/(?:index\.html)?"""), PUBLIC)

    /** The type a file is served as. Text is UTF-8. */
    fun mime(file: String): String = when (file.substringAfterLast('.', "").lowercase()) {
        "html", "htm" -> "text/html"
        "js", "mjs" -> "text/javascript"
        "css" -> "text/css"
        "json" -> "application/json"
        "webmanifest" -> "application/manifest+json"
        "svg" -> "image/svg+xml"
        "png" -> "image/png"
        "jpg", "jpeg" -> "image/jpeg"
        "gif" -> "image/gif"
        "webp" -> "image/webp"
        "ico" -> "image/x-icon"
        "woff2" -> "font/woff2"
        "woff" -> "font/woff"
        "ttf" -> "font/ttf"
        "otf" -> "font/otf"
        "wav" -> "audio/wav"
        "mp3" -> "audio/mpeg"
        "ogg", "oga" -> "audio/ogg"
        "m4a" -> "audio/mp4"
        "flac" -> "audio/flac"
        "mid", "midi" -> "audio/midi"
        "wasm" -> "application/wasm"
        "txt" -> "text/plain"
        "md" -> "text/markdown"
        "xml" -> "application/xml"
        else -> "application/octet-stream"
    }

    /**
     * The type a saved file carries: what its name's extension stands for in Android's own table, as MediaStore reads
     * it, else what the page said. The table gives an M4A the type of an MP3, audio/mpeg, and an app the song is sent
     * to goes by the type, so an M4A keeps its own.
     */
    fun savedType(name: String, said: String, table: (String) -> String?): String {
        val ext = name.substringAfterLast('.', "").lowercase()
        if (ext == "m4a") return mime(name)
        return table(ext) ?: said.takeIf { Regex("""^[\w.+-]+/[\w.+-]+$""").matches(it) } ?: "application/octet-stream"
    }

    fun isText(mime: String): Boolean =
        mime.startsWith("text/") || mime == "application/json" || mime == "application/manifest+json" || mime == "image/svg+xml" || mime == "application/xml"

    /** A name the file system takes: no path, no reserved or control characters, not too long, never empty. */
    fun fileName(name: String): String {
        val clean = name.replace(Regex("""[\\/:*?"<>|\u0000-\u001f\u007f]"""), "-").replace(Regex("""\s+"""), " ").trim().trim('.', ' ')
        if (clean.isEmpty()) return "MusicLab"
        if (clean.length <= 120) return clean
        val dot = clean.lastIndexOf('.')
        val ext = if (dot > 0 && clean.length - dot <= 16) clean.substring(dot) else ""
        return clean.substring(0, 120 - ext.length).trimEnd() + ext
    }
}
