package io.github.garon92.musiclab

import android.content.ContentValues
import android.content.Context
import android.media.MediaScannerConnection
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.util.Base64
import android.util.Log
import android.webkit.MimeTypeMap
import java.io.BufferedOutputStream
import java.io.File
import java.io.IOException
import java.io.OutputStream
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors

/**
 * Files the page saves (App.download): they arrive in base64 pieces of about 512 KB, so a 30 MB WAV never travels as one
 * string, gather in the app's cache and then go to Download/MusicLab, through MediaStore from Android 10 and straight
 * into the folder before it. A short toast says where each one went. A file for another app takes the same way as far as
 * the cache, and is lent to it from there (lend).
 */
class Saves(
    private val context: Context,
    /** Shows a toast with the text of a string resource, in the language of the face on screen. */
    private val say: (Int, String) -> Unit,
    /** Android 8 and 9 only: asks for the storage permission and answers whether it was given. */
    private val askStorage: ((Boolean) -> Unit) -> Unit,
) {
    private class Transfer(val name: String, val mime: String, val file: File, val out: OutputStream)

    private val transfers = ConcurrentHashMap<String, Transfer>()
    private val worker = Executors.newSingleThreadExecutor()
    private val folder = File(context.cacheDir, "saves")
    private val out = File(context.cacheDir, Files.OUT)

    init {
        // Pieces of a transfer the app did not live to finish (a file being written now is younger than a minute).
        worker.execute {
            val old = System.currentTimeMillis() - 60_000
            folder.listFiles()?.filter { it.lastModified() < old }?.forEach { it.delete() }
            // Songs lent to another app: a day is more than it needs to read one.
            out.listFiles()?.filter { it.lastModified() < old - 24 * 3_600_000 }?.forEach { it.deleteRecursively() }
        }
    }

    fun begin(name: String, mime: String): String {
        folder.mkdirs()
        val token = UUID.randomUUID().toString()
        val file = File(folder, token)
        val clean = Site.fileName(name)
        val type = Site.savedType(clean, mime) { MimeTypeMap.getSingleton().getMimeTypeFromExtension(it) }
        transfers[token] = Transfer(clean, type, file, BufferedOutputStream(file.outputStream(), 1 shl 16))
        return token
    }

    fun chunk(token: String, base64: String): Boolean {
        val transfer = transfers[token] ?: return false
        return try {
            transfer.out.write(Base64.decode(base64, Base64.DEFAULT))
            true
        } catch (e: Exception) {
            Log.w(TAG, "Piece of ${transfer.name} not written", e)
            abort(token)
            false
        }
    }

    fun end(token: String): Boolean {
        val transfer = transfers.remove(token) ?: return false
        try {
            transfer.out.close()
        } catch (e: IOException) {
            fail(transfer, e)
            return false
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) worker.execute { publish(transfer) }
        else askStorage { granted ->
            if (granted) worker.execute { publish(transfer) }
            else {
                transfer.file.delete()
                say(R.string.storage_needed, "")
            }
        }
        return true
    }

    /** Ends the pieces with a file for another app, under its own name, or null when it could not be written. */
    fun lend(token: String): File? {
        val transfer = transfers.remove(token) ?: return null
        try {
            transfer.out.close()
            val lent = File(File(out, token), transfer.name)
            lent.parentFile?.mkdirs()
            if (transfer.file.renameTo(lent)) return lent
        } catch (e: IOException) {
            Log.w(TAG, "${transfer.name} not lent", e)
        }
        transfer.file.delete()
        say(R.string.not_sent, transfer.name)
        return null
    }

    fun abort(token: String) {
        val transfer = transfers.remove(token) ?: return
        runCatching { transfer.out.close() }
        transfer.file.delete()
        say(R.string.not_saved, transfer.name)
    }

    private fun publish(transfer: Transfer) {
        try {
            val name = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) toMediaStore(transfer) else toFolder(transfer)
            say(R.string.saved, name)
        } catch (e: Exception) {
            fail(transfer, e)
        } finally {
            transfer.file.delete()
        }
    }

    private fun fail(transfer: Transfer, e: Exception) {
        Log.w(TAG, "${transfer.name} not saved", e)
        transfer.file.delete()
        say(R.string.not_saved, transfer.name)
    }

    /** Android 10 and later: a pending entry in Downloads, filled, then shown. Returns the name it got. */
    private fun toMediaStore(transfer: Transfer): String {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) throw IOException("MediaStore takes downloads from Android 10")
        val resolver = context.contentResolver
        val values = ContentValues().apply {
            put(MediaStore.Downloads.DISPLAY_NAME, transfer.name)
            put(MediaStore.Downloads.MIME_TYPE, transfer.mime)
            put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/" + FOLDER)
            put(MediaStore.Downloads.IS_PENDING, 1)
        }
        val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values) ?: throw IOException("Downloads refused the file")
        try {
            (resolver.openOutputStream(uri) ?: throw IOException("Downloads gave no stream")).use { out ->
                transfer.file.inputStream().use { it.copyTo(out, 1 shl 16) }
            }
            resolver.update(uri, ContentValues().apply { put(MediaStore.Downloads.IS_PENDING, 0) }, null, null)
        } catch (e: Exception) {
            runCatching { resolver.delete(uri, null, null) }
            throw e
        }
        // MediaStore adds " (1)" to a name that is taken: say the one it gave.
        return resolver.query(uri, arrayOf(MediaStore.Downloads.DISPLAY_NAME), null, null, null)?.use {
            if (it.moveToFirst()) it.getString(0) else null
        } ?: transfer.name
    }

    /** Android 8 and 9: the public Download folder itself, with a free name, then made known to the media scanner. */
    @Suppress("DEPRECATION")
    private fun toFolder(transfer: Transfer): String {
        val dir = File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), FOLDER)
        if (!dir.isDirectory && !dir.mkdirs()) throw IOException("No folder $dir")
        val dot = transfer.name.lastIndexOf('.').takeIf { it > 0 } ?: transfer.name.length
        val stem = transfer.name.substring(0, dot)
        val ext = transfer.name.substring(dot)
        var target = File(dir, transfer.name)
        var n = 1
        while (target.exists()) target = File(dir, "$stem (${n++})$ext")
        transfer.file.inputStream().use { input -> target.outputStream().use { input.copyTo(it, 1 shl 16) } }
        MediaScannerConnection.scanFile(context, arrayOf(target.path), arrayOf(transfer.mime), null)
        return target.name
    }

    companion object {
        private const val TAG = "MusicLab"
        const val FOLDER = "MusicLab"
    }
}
