package io.github.garon92.musiclab

import android.content.ContentProvider
import android.content.ContentValues
import android.content.Context
import android.database.Cursor
import android.database.MatrixCursor
import android.net.Uri
import android.os.ParcelFileDescriptor
import android.provider.OpenableColumns
import java.io.File
import java.io.FileNotFoundException

/**
 * Lends another app one of MusicLab's own files: the APK of a newer version to Android's installer (Updates), a song to
 * whoever it is sent to (Saves.lend). Closed to everyone else: only an app that got the address together with the
 * permission to read it can open it, and nothing outside the two folders of the cache has an address.
 */
class Files : ContentProvider() {
    override fun onCreate() = true

    override fun openFile(uri: Uri, mode: String): ParcelFileDescriptor {
        if (mode != "r") throw SecurityException("MusicLab's files are only read")
        return ParcelFileDescriptor.open(file(uri) ?: throw FileNotFoundException("No file at $uri"), ParcelFileDescriptor.MODE_READ_ONLY)
    }

    override fun getType(uri: Uri): String = uri.lastPathSegment.orEmpty().let { if (it.endsWith(".apk")) APK else Site.mime(it) }

    override fun query(uri: Uri, projection: Array<out String>?, selection: String?, args: Array<out String>?, order: String?): Cursor {
        val columns = projection ?: arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE)
        val rows = MatrixCursor(columns)
        val file = file(uri) ?: return rows
        rows.addRow(columns.map { if (it == OpenableColumns.DISPLAY_NAME) file.name else if (it == OpenableColumns.SIZE) file.length() else null })
        return rows
    }

    private fun file(uri: Uri): File? {
        val cache = context?.cacheDir?.canonicalFile ?: return null
        val file = File(cache, uri.pathSegments.joinToString("/")).canonicalFile
        return file.takeIf { it.isFile && FOLDERS.any { folder -> it.startsWith(File(cache, folder)) } }
    }

    override fun insert(uri: Uri, values: ContentValues?): Uri? = null
    override fun update(uri: Uri, values: ContentValues?, selection: String?, args: Array<out String>?) = 0
    override fun delete(uri: Uri, selection: String?, args: Array<out String>?) = 0

    companion object {
        const val APK = "application/vnd.android.package-archive"
        /** The folders of the cache whose files can be lent. */
        const val UPDATE = "update"
        const val OUT = "out"
        private val FOLDERS = listOf(UPDATE, OUT)

        /** The address of a file in one of those folders. */
        fun address(context: Context, file: File): Uri = Uri.Builder().scheme("content").authority(context.packageName + ".files")
            .path(file.canonicalFile.relativeTo(context.cacheDir.canonicalFile).path).build()
    }
}
