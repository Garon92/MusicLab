package io.github.garon92.musiclab

/**
 * What a release says of itself in update.txt, the small file beside its APK (.github/workflows/android.yml writes it):
 * the version's name and number, and the size and SHA-256 of the APK.
 */
data class Release(val version: String, val code: Int, val size: Long, val sha256: String) {
    /** The APK's address among the releases at `releases`. */
    fun apk(releases: String) = "$releases/download/apk-$version/MusicLab.apk"

    fun text() = "version=$version\ncode=$code\nsize=$size\nsha256=$sha256\n"

    companion object {
        /** The address of update.txt of the newest release. */
        fun newest(releases: String) = "$releases/latest/download/update.txt"

        /** null when a line is missing or out of shape: the name becomes part of an address and the rest is trusted later. */
        fun read(text: String): Release? {
            val said = text.lineSequence().map { it.split('=', limit = 2) }.filter { it.size == 2 }.associate { it[0].trim() to it[1].trim() }
            val version = said["version"]?.takeIf { Regex("""\d{1,6}(\.\d{1,6}){0,3}""").matches(it) } ?: return null
            val code = said["code"]?.toIntOrNull()?.takeIf { it > 0 } ?: return null
            val size = said["size"]?.toLongOrNull()?.takeIf { it in 1..MOST } ?: return null
            val sha256 = said["sha256"]?.lowercase()?.takeIf { Regex("""[0-9a-f]{64}""").matches(it) } ?: return null
            return Release(version, code, size, sha256)
        }

        /** No APK of MusicLab comes near this (it is about 2.5 MB). */
        private const val MOST = 200L * 1024 * 1024
    }
}
