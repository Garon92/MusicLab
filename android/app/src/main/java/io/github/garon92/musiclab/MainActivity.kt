package io.github.garon92.musiclab

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.ClipData
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.graphics.Color
import android.graphics.Rect
import android.media.AudioManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.view.RoundedCorner
import android.view.View
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.view.WindowManager
import android.webkit.ConsoleMessage
import android.webkit.PermissionRequest
import android.webkit.RenderProcessGoneDetail
import android.webkit.URLUtil
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.Toast
import android.window.OnBackInvokedDispatcher
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.io.File
import java.io.IOException
import java.util.Locale
import kotlin.math.roundToInt

/**
 * MusicLab for Android: one full-screen WebView with the web app from the APK's assets. Pocket Band, the kids' face,
 * opens on the first start; after that the page opens the face it remembers. The app around the page saves files to
 * Downloads, shares through Android's sheet, opens the system file picker, asks for the microphone when the page
 * wants it, keeps the screen on while music plays, takes Android's back gesture and brings a newer version (Updates).
 */
class MainActivity : Activity() {
    private lateinit var root: FrameLayout
    private lateinit var web: WebView
    private var cover: View? = null
    private val main = Handler(Looper.getMainLooper())
    private val prefs by lazy { getSharedPreferences("shell", MODE_PRIVATE) }
    private val debuggable by lazy { applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE != 0 }
    private lateinit var saves: Saves
    private lateinit var updates: Updates
    /** The app is in front: only then may it open another app's window, such as the installer's. */
    private var inFront = false

    private var mode = KIDS
    private var pageLoaded = false
    private var pagePaused = false
    /** A permission prompt, picker or share sheet of the app's own is in front: the music may play on under it. */
    private var ownOverlay = false
    private var files: ValueCallback<Array<Uri>>? = null
    private var micRequest: PermissionRequest? = null
    private val storageWaiting = mutableListOf<(Boolean) -> Unit>()

    /** The display cutout's safe insets in the window, in pixels. */
    private var cutout = Rect()
    /** The radius of the screen's rounded corners, in pixels (0 before Android 12). */
    @Volatile private var corner = 0
    /** Whether the page reads the cutout from env(safe-area-inset-*) itself; until it shows it does, the shell keeps the
     *  WebView clear of the cutout, so env() is truthful either way. */
    private var pageReadsCutout = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        volumeControlStream = AudioManager.STREAM_MUSIC
        if (debuggable) WebView.setWebContentsDebuggingEnabled(true)
        mode = prefs.getInt(FACE, KIDS)
        pageReadsCutout = prefs.getBoolean(cutoutKey(), false)
        saves = Saves(applicationContext, ::say, ::askStorage)
        updates = Updates(applicationContext, ::tellUpdate, ::openInstaller)

        root = FrameLayout(this)
        setContentView(root)
        edgeToEdge()
        web = newWebView()
        root.addView(web, FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT))
        // The splash stays in the app's first frames until the face is on screen (the page says ready), so the band
        // never shows half built. The WebView draws underneath all along.
        cover = View(this).apply {
            setBackgroundResource(R.drawable.splash)
            isClickable = true // a tap on the splash does not reach a page that is not on screen yet
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
        }
        root.addView(cover, FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT))
        main.postDelayed(::uncover, SPLASH_MAX_MS)
        paint()
        backGesture()
        // A link opens once: not again when Android brings the activity back or it is opened from the recent apps.
        val fresh = savedInstanceState == null && intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY == 0
        web.loadUrl(startUrl(if (fresh) intent else null))
    }

    // ---- The page ----------------------------------------------------------------------------------------------

    @SuppressLint("SetJavaScriptEnabled")
    private fun newWebView(): WebView = WebView(this).apply {
        settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            @Suppress("DEPRECATION")
            databaseEnabled = true
            mediaPlaybackRequiresUserGesture = false
            allowFileAccess = false
            textZoom = 100 // the console's one screen is laid out in CSS pixels: the phone's font size does not scale it
            useWideViewPort = true // the page's viewport tag counts, as in a browser
            loadWithOverviewMode = false
            setSupportZoom(false)
            // The page never goes online: what it shows and plays comes from the APK. Only Updates uses the connection.
            blockNetworkLoads = true
            builtInZoomControls = false
            displayZoomControls = false
        }
        overScrollMode = View.OVER_SCROLL_NEVER
        isVerticalScrollBarEnabled = false
        isHorizontalScrollBarEnabled = false
        importantForAutofill = View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS
        setBackgroundColor(faceColour())
        addJavascriptInterface(Bridge(this@MainActivity, saves, updates), "MusicLabAndroid")
        webViewClient = PageClient()
        webChromeClient = ChromeClient()
        // A file the page could not hand over itself (a link to blob: or data: not clicked through it).
        setDownloadListener { url, _, disposition, mime, _ ->
            if (url.startsWith("blob:") || url.startsWith("data:")) {
                val name = URLUtil.guessFileName(url, disposition, mime)
                evaluateJavascript("window.MusicLabSaveUrl&&MusicLabSaveUrl(${JSONObject.quote(url)},${JSONObject.quote(name)})", null)
            }
        }
    }

    /** The first start opens the band; later ones open the face the page remembers. A link opens its own address. */
    private fun startUrl(intent: Intent?): String {
        linkOf(intent)?.let { if (it != Site.START) return it }
        return if (prefs.getBoolean(FACE_KNOWN, false)) Site.START else Site.START + "?kids"
    }

    private fun linkOf(intent: Intent?): String? {
        if (intent?.action != Intent.ACTION_VIEW) return null
        val uri = intent.data ?: return null
        return Site.fromPublic(uri.scheme, uri.host, uri.path, uri.encodedQuery, uri.encodedFragment)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        val link = linkOf(intent)?.takeIf { it != Site.START } ?: return // the site itself: the app as it is
        val hash = link.substringAfter('#', "")
        if (!pageLoaded) web.loadUrl(link)
        // A song link comes to the open page as a new hash: the page opens it on hashchange, as a pasted link.
        else if (hash.isNotEmpty()) web.evaluateJavascript(
            "(function(h){history.replaceState(history.state,'',location.pathname+location.search);location.hash=h})(${JSONObject.quote(hash)})", null,
        )
    }

    private inner class PageClient : WebViewClient() {
        override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
            val url = request.url
            if (url.host != Site.HOST) return null
            val file = Site.asset(url.scheme, url.host, url.path) ?: return missing()
            return try {
                val mime = Site.mime(file)
                WebResourceResponse(mime, if (Site.isText(mime)) "utf-8" else null, 200, "OK", mapOf("Cache-Control" to "no-cache"), assets.open(file))
            } catch (e: IOException) {
                missing()
            }
        }

        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
            val url = request.url
            if (url.scheme != "https" && url.scheme != "http") return url.scheme !in setOf("blob", "data", "about", "javascript")
            if (url.host == Site.HOST) {
                if (Site.isPage(url.path)) return false
                outside(Uri.parse(Site.toPublic(url.toString()))) // another of the site's files: the site shows it
                return true
            }
            val page = Site.fromPublic(url.scheme, url.host, url.path, url.encodedQuery, url.encodedFragment)
            if (page != null && request.isForMainFrame) view.loadUrl(page) else outside(url)
            return true
        }

        override fun onPageStarted(view: WebView, url: String?, favicon: android.graphics.Bitmap?) {
            pageLoaded = false
        }

        override fun onPageFinished(view: WebView, url: String?) {
            pageLoaded = true
            main.postDelayed({ checkSafeArea() }, 250)
        }

        override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
            // The page's renderer died (a crash, or Android took its memory): a fresh WebView loads the page again,
            // which brings back what it keeps. The app itself goes on.
            Log.w(TAG, "Renderer gone (crashed: ${detail.didCrash()})")
            if (view !== web) return true
            root.removeView(web)
            web.destroy()
            web = newWebView()
            root.addView(web, 0, FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT))
            placeWeb()
            web.loadUrl(startUrl(null))
            return true
        }
    }

    private fun missing() = WebResourceResponse("text/plain", "utf-8", 404, "Not Found", emptyMap(), ByteArrayInputStream(ByteArray(0)))

    private fun outside(uri: Uri) {
        try {
            startActivity(Intent(Intent.ACTION_VIEW, uri).addCategory(Intent.CATEGORY_BROWSABLE))
        } catch (e: ActivityNotFoundException) {
            say(R.string.no_app, "")
        }
    }

    private inner class ChromeClient : WebChromeClient() {
        override fun onShowFileChooser(view: WebView, callback: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
            files?.onReceiveValue(null)
            files = callback
            // A file's type depends on where it is kept: a list with an extension in it (.json, .mid) opens every file
            // and the page checks what it gets; a list of types alone (audio/*) filters.
            val types = params.acceptTypes.flatMap { it.split(',') }.map { it.trim().lowercase(Locale.ROOT) }.filter { it.isNotEmpty() }
            val mimes = if (types.isNotEmpty() && types.all { '/' in it }) types.distinct() else listOf("*/*")
            val pick = Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).apply {
                type = mimes.singleOrNull() ?: "*/*"
                if (mimes.size > 1) putExtra(Intent.EXTRA_MIME_TYPES, mimes.toTypedArray())
                if (params.mode == FileChooserParams.MODE_OPEN_MULTIPLE) putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
            }
            return try {
                ownOverlay = true
                startActivityForResult(pick, PICK_FILES)
                true
            } catch (e: ActivityNotFoundException) {
                ownOverlay = false
                files = null
                say(R.string.no_app, "")
                false
            }
        }

        override fun onPermissionRequest(request: PermissionRequest) {
            runOnUiThread { permission(request) }
        }

        override fun onPermissionRequestCanceled(request: PermissionRequest) {
            if (micRequest === request) micRequest = null
        }

        override fun onConsoleMessage(message: ConsoleMessage): Boolean {
            if (debuggable) Log.d(TAG, "${message.messageLevel()} ${message.message()} (${message.sourceId()}:${message.lineNumber()})")
            return true
        }
    }

    // ---- Files, microphone, storage --------------------------------------------------------------------------

    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode != PICK_FILES) return
        val callback = files ?: return
        files = null
        val uris = if (resultCode != RESULT_OK || data == null) null else {
            val clip = data.clipData
            if (clip != null && clip.itemCount > 0) Array(clip.itemCount) { clip.getItemAt(it).uri } else data.data?.let { arrayOf(it) }
        }
        callback.onReceiveValue(uris)
    }

    /** The page asks for the microphone (or MIDI): Android's permission is asked at that moment, never at the start. */
    private fun permission(request: PermissionRequest) {
        if (request.origin.host != Site.HOST) return request.deny()
        val wanted = request.resources.filter { it == PermissionRequest.RESOURCE_AUDIO_CAPTURE || it == PermissionRequest.RESOURCE_MIDI_SYSEX }
        if (wanted.isEmpty()) return request.deny()
        if (PermissionRequest.RESOURCE_AUDIO_CAPTURE !in wanted || checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
            return request.grant(wanted.toTypedArray())
        }
        micRequest?.deny()
        micRequest = request
        ownOverlay = true
        requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), ASK_MIC)
    }

    /** Android 8 and 9: a saved file needs the storage permission, asked for when the first file is saved. */
    private fun askStorage(answer: (Boolean) -> Unit) = runOnUiThread {
        @Suppress("DEPRECATION")
        if (checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED) return@runOnUiThread answer(true)
        storageWaiting += answer
        if (storageWaiting.size == 1) {
            ownOverlay = true
            @Suppress("DEPRECATION")
            requestPermissions(arrayOf(Manifest.permission.WRITE_EXTERNAL_STORAGE), ASK_STORAGE)
        }
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, results: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, results)
        val granted = results.isNotEmpty() && results.all { it == PackageManager.PERMISSION_GRANTED }
        when (requestCode) {
            ASK_MIC -> {
                val request = micRequest ?: return
                micRequest = null
                if (granted) request.grant(request.resources.filter { it == PermissionRequest.RESOURCE_AUDIO_CAPTURE || it == PermissionRequest.RESOURCE_MIDI_SYSEX }.toTypedArray())
                else {
                    request.deny()
                    // Refused for good: only the phone's settings can allow it now, and the page does not know that.
                    if (!shouldShowRequestPermissionRationale(Manifest.permission.RECORD_AUDIO)) say(R.string.mic_in_settings, "")
                }
            }
            ASK_STORAGE -> {
                val waiting = storageWaiting.toList()
                storageWaiting.clear()
                waiting.forEach { it(granted) }
            }
        }
    }

    // ---- What the page asks of the app (Bridge) ------------------------------------------------------------------

    fun share(title: String, text: String): Boolean {
        val send = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text)
        if (title.isNotBlank()) send.putExtra(Intent.EXTRA_TITLE, title).putExtra(Intent.EXTRA_SUBJECT, title)
        runOnUiThread {
            try {
                ownOverlay = true
                startActivity(Intent.createChooser(send, title.ifBlank { null }))
            } catch (e: ActivityNotFoundException) {
                ownOverlay = false
                say(R.string.no_app, "")
            }
        }
        return true
    }

    /** A song for another app: Android's share sheet with the file itself. */
    fun send(file: File, title: String): Boolean {
        val address = Files.address(this, file)
        val send = Intent(Intent.ACTION_SEND).setType(Site.mime(file.name)).putExtra(Intent.EXTRA_STREAM, address).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        send.clipData = ClipData.newRawUri(title, address) // the sheet passes the right to read on to the app that is chosen
        if (title.isNotBlank()) send.putExtra(Intent.EXTRA_TITLE, title).putExtra(Intent.EXTRA_SUBJECT, title)
        runOnUiThread {
            try {
                ownOverlay = true
                startActivity(Intent.createChooser(send, title.ifBlank { null }))
            } catch (e: ActivityNotFoundException) {
                ownOverlay = false
                say(R.string.no_app, "")
            }
        }
        return true
    }

    /** What Updates found or does, for the face on screen (MusicLabUpdate in native.js). */
    private fun tellUpdate(step: JSONObject) = runOnUiThread {
        if (!isDestroyed) web.evaluateJavascript("window.MusicLabUpdate&&MusicLabUpdate($step)", null)
    }

    /** Android's installer over the app: it asks whether to update, and once whether MusicLab may install at all. Left
     *  in the middle of the download, the app opens nothing over another one; the page still offers the update. */
    private fun openInstaller(apk: File) = runOnUiThread {
        if (!inFront) return@runOnUiThread
        try {
            startActivity(Intent(Intent.ACTION_VIEW).setDataAndType(Files.address(this, apk), Files.APK).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION))
        } catch (e: ActivityNotFoundException) {
            say(R.string.no_app, "")
            updates.check(false) // the page offers it again
        }
    }

    fun setMode(face: Int) = runOnUiThread {
        if (face == mode) return@runOnUiThread
        mode = face
        prefs.edit().putInt(FACE, face).apply()
        paint()
    }

    fun keepAwake(on: Boolean) = runOnUiThread {
        if (on) window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) else window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    }

    fun pageReady() = runOnUiThread {
        if (!prefs.getBoolean(FACE_KNOWN, false)) prefs.edit().putBoolean(FACE_KNOWN, true).apply()
        uncover()
    }

    private fun uncover() {
        val view = cover ?: return
        cover = null
        view.animate().alpha(0f).setDuration(180).withEndAction { root.removeView(view) }.start()
    }

    /** A short toast in the language of the face on screen: Czech in the band, English on the console. */
    private fun say(text: Int, subject: String) = runOnUiThread {
        Toast.makeText(this, words().getString(text, subject), Toast.LENGTH_SHORT).show()
    }

    private val czech by lazy { localized("cs") }
    private val english by lazy { localized("en") }
    private fun words(): Context = if (mode == KIDS) czech else english
    private fun localized(tag: String): Context =
        createConfigurationContext(Configuration(resources.configuration).apply { setLocale(Locale.forLanguageTag(tag)) })

    // ---- The window: edge to edge, immersive, the cutout ---------------------------------------------------------

    private fun edgeToEdge() {
        // Android 15 and later draw every app edge to edge; before them the app asks for it.
        @Suppress("DEPRECATION")
        if (Build.VERSION.SDK_INT in Build.VERSION_CODES.R until Build.VERSION_CODES.VANILLA_ICE_CREAM) window.setDecorFitsSystemWindows(false)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            window.attributes = window.attributes.apply {
                layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
            }
        }
        root.setOnApplyWindowInsetsListener { _, insets ->
            val now = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                insets.displayCutout?.let { Rect(it.safeInsetLeft, it.safeInsetTop, it.safeInsetRight, it.safeInsetBottom) } ?: Rect()
            } else Rect()
            if (now != cutout) {
                cutout = now
                placeWeb()
                if (pageLoaded) main.postDelayed({ checkSafeArea() }, 250)
            }
            val round = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                intArrayOf(RoundedCorner.POSITION_TOP_LEFT, RoundedCorner.POSITION_TOP_RIGHT, RoundedCorner.POSITION_BOTTOM_RIGHT, RoundedCorner.POSITION_BOTTOM_LEFT)
                    .maxOf { insets.getRoundedCorner(it)?.radius ?: 0 }
            } else 0
            if (round != corner) {
                corner = round
                if (pageLoaded) web.evaluateJavascript("document.documentElement.style.setProperty('--corner','${cornerCss()}px')", null)
            }
            insets // the WebView reads them too: that is where env(safe-area-inset-*) comes from
        }
        immersive()
    }

    /** System bars hidden; a swipe from an edge shows them for a moment over the page. */
    private fun immersive() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            window.insetsController?.apply {
                systemBarsBehavior = WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
                hide(WindowInsets.Type.systemBars())
            }
        } else {
            @Suppress("DEPRECATION")
            window.decorView.systemUiVisibility = View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY or View.SYSTEM_UI_FLAG_FULLSCREEN or
                View.SYSTEM_UI_FLAG_HIDE_NAVIGATION or View.SYSTEM_UI_FLAG_LAYOUT_STABLE or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN or
                View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION or (if (mode == KIDS) LIGHT_BARS else 0)
        }
    }

    /** The colours around the page follow the face: the band's paper or the console's black. */
    private fun paint() {
        val colour = faceColour()
        root.setBackgroundColor(colour)
        if (::web.isInitialized) web.setBackgroundColor(colour)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            val light = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS or WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS
            window.insetsController?.setSystemBarsAppearance(if (mode == KIDS) light else 0, light)
        } else immersive()
    }

    private fun faceColour() = if (mode == KIDS) getColor(R.color.paper) else getColor(R.color.console)

    /** The installed version's name: the number of its release on GitHub. */
    fun versionName(): String = runCatching { packageManager.getPackageInfo(packageName, 0).versionName }.getOrNull().orEmpty()

    /** The rounded corners' radius in CSS pixels: the page reads it as var(--corner) (native.js). */
    fun cornerCss(): Int = (corner / resources.displayMetrics.density).roundToInt()

    private fun Rect.none() = left == 0 && top == 0 && right == 0 && bottom == 0

    /** Where the WebView sits: over the whole window when the page reads the cutout itself, else clear of it. */
    private fun placeWeb() {
        if (!::web.isInitialized) return
        val gap = if (pageReadsCutout) Rect() else cutout
        val params = web.layoutParams as? FrameLayout.LayoutParams ?: return
        if (params.leftMargin == gap.left && params.topMargin == gap.top && params.rightMargin == gap.right && params.bottomMargin == gap.bottom) return
        params.setMargins(gap.left, gap.top, gap.right, gap.bottom)
        web.layoutParams = params
    }

    /**
     * Does the page read the cutout from env(safe-area-inset-*)? Only a page with viewport-fit=cover can, in a WebView
     * that reports the cutout. To find out, the WebView spans the cutout once and the page measures; the answer is kept
     * for this app and WebView version, so later starts place the WebView at once.
     */
    private fun checkSafeArea(patience: Int = 1) {
        if (!pageLoaded || cutout.none()) return
        web.evaluateJavascript("window.MusicLabSafeArea?MusicLabSafeArea():null") { json ->
            val area = runCatching { JSONObject(json) }.getOrNull() ?: return@evaluateJavascript
            val covers = area.optBoolean("cover")
            if (!covers) return@evaluateJavascript setReadsCutout(false, remember = false)
            val density = resources.displayMetrics.density
            val sees = listOf(cutout.top to "top", cutout.right to "right", cutout.bottom to "bottom", cutout.left to "left")
                .all { (px, side) -> px == 0 || area.optDouble(side, 0.0) >= px / density - 1.5 }
            val spans = (web.layoutParams as FrameLayout.LayoutParams).let { it.leftMargin == 0 && it.topMargin == 0 && it.rightMargin == 0 && it.bottomMargin == 0 }
            when {
                // Insets reach the page a moment after the WebView moves: one more look before the answer is kept.
                spans && !sees && patience > 0 -> main.postDelayed({ checkSafeArea(patience - 1) }, 600)
                spans -> setReadsCutout(sees, remember = true)
                !prefs.contains(cutoutKey()) -> {
                    // Asks for cover, never measured with this WebView: span the cutout once and measure again.
                    pageReadsCutout = true
                    placeWeb()
                    main.postDelayed({ checkSafeArea() }, 400)
                }
            }
        }
    }

    private fun setReadsCutout(reads: Boolean, remember: Boolean) {
        if (remember) prefs.edit().putBoolean(cutoutKey(), reads).apply()
        if (reads == pageReadsCutout) return
        pageReadsCutout = reads
        placeWeb()
    }

    private fun cutoutKey(): String {
        val webView = runCatching { WebView.getCurrentWebViewPackage()?.versionName }.getOrNull() ?: "?"
        @Suppress("DEPRECATION")
        val app = runCatching { packageManager.getPackageInfo(packageName, 0).versionCode }.getOrDefault(0)
        return "cutout/$app/$webView"
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) immersive()
    }

    // ---- Back, pause, resume ------------------------------------------------------------------------------------

    /** Android's back gesture goes to the page (MusicLabBack closes what is open); with nothing open the app steps
     *  back to the home screen and keeps the band as it is. */
    private fun backGesture() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            onBackInvokedDispatcher.registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT) { back() }
        }
    }

    // Before Android 13 the back key and gesture arrive here; from 13 on, backGesture()'s callback takes them.
    @SuppressLint("GestureBackNavigation")
    @Deprecated("Before Android 13 the back key arrives here")
    override fun onBackPressed() = back()

    private fun back() {
        if (!pageLoaded) {
            moveTaskToBack(true)
            return
        }
        var answered = false
        val giveUp = Runnable { if (!answered) { answered = true; moveTaskToBack(true) } }
        main.postDelayed(giveUp, 800)
        web.evaluateJavascript("(function(){try{return window.MusicLabBack?MusicLabBack()===true:false}catch(e){return false}})()") { result ->
            if (answered) return@evaluateJavascript
            answered = true
            main.removeCallbacks(giveUp)
            if (result != "true") moveTaskToBack(true)
        }
    }

    override fun onStart() {
        super.onStart()
        web.onResume()
    }

    override fun onResume() {
        super.onResume()
        inFront = true
        ownOverlay = false
        immersive()
        if (pagePaused) {
            pagePaused = false
            web.evaluateJavascript("window.MusicLabResume&&MusicLabResume()", null)
        }
    }

    override fun onPause() {
        super.onPause()
        inFront = false
        if (!ownOverlay) pausePage()
    }

    override fun onStop() {
        super.onStop()
        pausePage()
        web.onPause()
    }

    /** The music stops when the app leaves the screen (MusicLabPause): not for its own prompt, picker or share sheet. */
    private fun pausePage() {
        if (pagePaused) return
        pagePaused = true
        web.evaluateJavascript("window.MusicLabPause&&MusicLabPause()", null)
    }

    override fun onDestroy() {
        main.removeCallbacksAndMessages(null)
        updates.close()
        if (::web.isInitialized) {
            root.removeView(web)
            web.destroy()
        }
        super.onDestroy()
    }

    companion object {
        const val KIDS = 0
        const val PRO = 1
        private const val TAG = "MusicLab"
        private const val FACE = "face"
        private const val FACE_KNOWN = "faceKnown"
        private const val PICK_FILES = 1
        private const val ASK_MIC = 2
        private const val ASK_STORAGE = 3
        private const val SPLASH_MAX_MS = 5000L
        @Suppress("DEPRECATION")
        private const val LIGHT_BARS = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR or View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR
    }
}
