package io.github.garon92.musiclab

import android.webkit.JavascriptInterface

/**
 * window.MusicLabAndroid: what the page (docs/js/native.js) asks of the app. The WebView calls these on a thread of its
 * own; the activity moves anything that touches the screen to the main thread. Only the app's own page is ever loaded,
 * so nothing else can reach them.
 */
class Bridge(private val app: MainActivity, private val saves: Saves) {
    /** A file the page saves: begin, then its base64 pieces, then end (or abort). begin answers a token for the rest. */
    @JavascriptInterface
    fun saveBegin(name: String?, mime: String?): String = runCatching { saves.begin(name.orEmpty(), mime.orEmpty()) }.getOrDefault("")

    @JavascriptInterface
    fun saveChunk(token: String?, base64: String?): Boolean = token != null && base64 != null && saves.chunk(token, base64)

    @JavascriptInterface
    fun saveEnd(token: String?): Boolean = token != null && saves.end(token)

    @JavascriptInterface
    fun saveAbort(token: String?) {
        if (token != null) saves.abort(token)
    }

    /** Android's share sheet with a title and a text (the page puts a link into the text). */
    @JavascriptInterface
    fun share(title: String?, text: String?): Boolean = app.share(title.orEmpty(), Site.toPublic(text.orEmpty()))

    /** The face on screen, "kids" or "pro": the colours around the page and the language of the app's toasts. */
    @JavascriptInterface
    fun setMode(mode: String?) = app.setMode(if (mode == "kids") MainActivity.KIDS else MainActivity.PRO)

    /** Keeps the screen on while the transport plays. */
    @JavascriptInterface
    fun keepAwake(on: Boolean) = app.keepAwake(on)

    /** The face is on screen: the splash can go. */
    @JavascriptInterface
    fun ready() = app.pageReady()

    /** The installed version as its release is called (1.64): the page shows it beside the way to the newest one. */
    @JavascriptInterface
    fun version(): String = app.versionName()

    /** The radius of the screen's rounded corners in CSS pixels (0 where they are square or unknown). */
    @JavascriptInterface
    fun corner(): Int = app.cornerCss()
}
