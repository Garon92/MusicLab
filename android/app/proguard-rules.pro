# The page calls the bridge's methods by name (window.MusicLabAndroid).
-keepclassmembers class io.github.garon92.musiclab.Bridge {
    @android.webkit.JavascriptInterface <methods>;
}
-keepattributes JavascriptInterface
