package io.github.garon92.musiclab

import android.content.Context
import android.util.Log
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.SocketException
import java.net.SocketTimeoutException
import java.net.URL
import java.net.UnknownHostException
import java.security.MessageDigest
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicInteger
import javax.net.ssl.SSLException

/**
 * A newer MusicLab: found among its releases on GitHub, fetched into the app's cache and handed to Android's own
 * installer, which asks the user and takes only a file signed with this app's key. The page asks for each step (Bridge)
 * and hears what came of it (MusicLabUpdate in native.js), so each face offers it in its own way.
 *
 * GitHub is the only place the app ever connects to. It asks for two public files and says nothing about the person or
 * the device; the page itself stays offline (MainActivity.newWebView).
 */
class Updates(
    private val context: Context,
    /** One step for the page: {state, version, size, done, why, allowed}; allowed: Android lets this app install, asked for once. */
    private val tell: (JSONObject) -> Unit,
    /** Opens Android's installer with the fetched APK. */
    private val install: (File) -> Unit,
) {
    private val prefs = context.getSharedPreferences("update", Context.MODE_PRIVATE)
    private val releases = context.getString(R.string.releases)
    private val folder = File(context.cacheDir, Files.UPDATE)
    private val worker = Executors.newSingleThreadExecutor()
    /** Counts the asks to fetch and to stop: a download goes on while its own number is the last one. */
    private val turn = AtomicInteger()

    @Suppress("DEPRECATION")
    private val installed: Int = context.packageManager.getPackageInfo(context.packageName, 0).versionCode

    init {
        // The version fetched for the update that has just been installed.
        worker.execute { if (known() == null) folder.deleteRecursively() }
    }

    /** The newer release the last look found, until it is installed. */
    private fun known(): Release? = prefs.getString(RELEASE, null)?.let(Release::read)?.takeIf { it.code > installed }

    /**
     * Looks for a newer version, first saying the one it knows of. By itself (at a start, on coming back) it goes online
     * only when the last look is hours old and keeps quiet about a missing connection; asked for `now` it always looks.
     */
    fun check(now: Boolean) = worker.execute {
        val age = System.currentTimeMillis() - prefs.getLong(LOOKED, 0)
        val before = known()
        if (before != null) say("found", before) else if (now) say("checking")
        if (!now && age in 0 until EVERY) return@execute
        try {
            look()
            val newer = known()
            if (newer == null) say("current") else if (newer != before) say("found", newer)
        } catch (e: Exception) {
            Log.w(TAG, "No look for a newer version", e)
            if (now && before == null) say("failed", why = reason(e))
        }
    }

    /**
     * Fetches the newest version and opens the installer with it. One fetched before is not fetched again. After the
     * last piece the page waits for the installer; whoever leaves it without installing comes back to the offer, as
     * coming back looks again (check).
     */
    fun get() {
        val mine = turn.incrementAndGet()
        worker.execute {
            try {
                known()?.let { loading(it, 0.0, mine) }
                // The release offered some time ago may have a newer one after it, and be gone. One fetched whole goes
                // to the installer without a connection too.
                try {
                    look()
                } catch (e: IOException) {
                    if (known()?.let(::fetched) == null) throw e
                }
                val release = known() ?: return@execute say("current")
                val apk = fetched(release) ?: fetch(release, mine)
                loading(release, 1.0, mine)
                install(apk)
            } catch (e: Stopped) {
                Log.i(TAG, "The download was stopped")
            } catch (e: Exception) {
                Log.w(TAG, "The new version was not fetched", e)
                synchronized(turn) { if (mine == turn.get()) say("failed", known(), why = reason(e)) }
            }
        }
    }

    fun stop() = synchronized(turn) {
        turn.incrementAndGet()
        known()?.let { say("found", it) }
    }

    /** How far the download is, unless it was stopped: under the lock, or a last word of it would follow stop(). */
    private fun loading(release: Release, done: Double, mine: Int) = synchronized(turn) {
        if (mine != turn.get()) throw Stopped()
        say("loading", release, done)
    }

    fun close() {
        turn.incrementAndGet()
        worker.shutdown()
    }

    /** Asks GitHub for the newest release and keeps what it says. */
    private fun look() {
        val text = ask(Release.newest(releases)) { it.inputStream.use { body -> String(body.readNBytesOrLess(4096), Charsets.UTF_8) } }
        val release = Release.read(text) ?: throw IOException("The release does not say what it holds")
        prefs.edit().putString(RELEASE, release.text()).putLong(LOOKED, System.currentTimeMillis()).apply()
    }

    private fun place(release: Release) = File(folder, "MusicLab-${release.version}.apk")

    /** The release's APK if it is here already, whole. */
    private fun fetched(release: Release): File? =
        place(release).takeIf { it.length() == release.size && it.inputStream().use { file -> sha256(file::read) } == release.sha256 }

    private fun fetch(release: Release, mine: Int): File {
        folder.deleteRecursively()
        if (!folder.mkdirs()) throw IOException("No room in the cache")
        val part = File(folder, "part")
        val found = ask(release.apk(releases)) { connection ->
            var done = 0L
            var told = 0L
            connection.inputStream.use { body ->
                part.outputStream().use { out ->
                    sha256 { piece ->
                        val n = body.read(piece)
                        if (n > 0) {
                            out.write(piece, 0, n)
                            done += n
                            if (done > release.size) throw IOException("The file is longer than its release says")
                            val time = System.currentTimeMillis()
                            if (time - told >= 100) {
                                told = time
                                loading(release, done.toDouble() / release.size, mine)
                            }
                        }
                        n
                    }
                }
            }
        }
        if (part.length() != release.size || found != release.sha256) throw IOException("The file is not the one its release describes")
        val inside = context.packageManager.getPackageArchiveInfo(part.path, 0)
        @Suppress("DEPRECATION")
        if (inside?.packageName != context.packageName || inside.versionCode != release.code) throw IOException("The file is not MusicLab ${release.version}")
        val apk = place(release)
        if (!part.renameTo(apk)) throw IOException("The file could not be kept")
        return apk
    }

    private fun <T> ask(address: String, read: (HttpURLConnection) -> T): T {
        val connection = URL(address).openConnection() as HttpURLConnection
        try {
            connection.connectTimeout = 10_000
            connection.readTimeout = 15_000
            connection.useCaches = false
            connection.setRequestProperty("User-Agent", "MusicLab") // Android's own would name the device's model
            if (connection.responseCode != HttpURLConnection.HTTP_OK) throw IOException("HTTP ${connection.responseCode}")
            return read(connection)
        } finally {
            connection.disconnect()
        }
    }

    /** The SHA-256 of what `next` puts into the piece it is given, until it answers less than zero. */
    private fun sha256(next: (ByteArray) -> Int): String {
        val digest = MessageDigest.getInstance("SHA-256")
        val piece = ByteArray(1 shl 16)
        while (true) {
            val n = next(piece)
            if (n < 0) break
            digest.update(piece, 0, n)
        }
        return digest.digest().joinToString("") { "%02x".format(it) }
    }

    private fun java.io.InputStream.readNBytesOrLess(most: Int): ByteArray {
        val all = ByteArray(most)
        var at = 0
        while (at < most) {
            val n = read(all, at, most - at)
            if (n < 0) break
            at += n
        }
        return all.copyOf(at)
    }

    private fun reason(e: Exception) = when (e) {
        is UnknownHostException, is SocketException, is SocketTimeoutException, is SSLException -> "offline"
        else -> "failed"
    }

    private fun say(state: String, release: Release? = null, done: Double = 0.0, why: String = "") {
        val allowed = context.packageManager.canRequestPackageInstalls()
        tell(JSONObject().put("state", state).put("version", release?.version ?: "").put("size", release?.size ?: 0).put("done", done).put("why", why).put("allowed", allowed))
    }

    private class Stopped : Exception()

    companion object {
        private const val TAG = "MusicLab"
        private const val RELEASE = "release"
        private const val LOOKED = "looked"
        /** How often the app looks by itself. */
        private const val EVERY = 6 * 60 * 60 * 1000L
    }
}
