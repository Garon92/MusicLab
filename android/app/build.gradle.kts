import com.android.build.api.artifact.SingleArtifact
import com.android.build.api.variant.BuiltArtifactsLoader
import java.util.Properties
import javax.inject.Inject

plugins {
    alias(libs.plugins.android.application)
}

// Where Updates.kt looks for a newer version. A debug build can look elsewhere, and call itself older, to try an update
// against a server of one's own: -Pmusiclab.releases=http://localhost:8099/releases -Pmusiclab.code=90
val releases = "https://github.com/Garon92/MusicLab/releases"

// versionCode is the number of commits, so every build of main installs over the one before; versionName is 1.<that>.
// Never rewrite main's history: the count would drop. A shallow clone counts too few (CI fetches the whole history).
val commits: Int = providers.gradleProperty("musiclab.code").orNull?.toInt() ?: runCatching {
    providers.exec {
        commandLine("git", "rev-list", "--count", "HEAD")
        isIgnoreExitValue = true
    }.standardOutput.asText.get().trim().toInt()
}.getOrDefault(1)

// The release key comes from one source, never a mix: on CI the four ANDROID_KEYSTORE_FILE, ANDROID_KEYSTORE_PASSWORD,
// ANDROID_KEY_ALIAS and ANDROID_KEY_PASSWORD (filled from the repository's secrets); on a computer, the keystore that
// ~/.android/musiclab-release.properties names (storeFile, storePassword, keyAlias, keyPassword). Without either, a
// release build is signed with the debug key and cannot update an installed release. No key ever enters the repository.
val keyFromEnvironment = providers.environmentVariable("ANDROID_KEYSTORE_FILE").orNull?.takeIf { it.isNotBlank() }
val localKey = Properties().apply {
    val file = File(System.getProperty("user.home"), ".android/musiclab-release.properties")
    if (keyFromEnvironment == null && file.isFile) file.reader(Charsets.UTF_8).use { load(it) }
}
fun key(name: String, variable: String): String? =
    if (keyFromEnvironment != null) providers.environmentVariable(variable).orNull else localKey.getProperty(name)

android {
    namespace = "io.github.garon92.musiclab"
    compileSdk {
        version = release(36)
    }

    defaultConfig {
        applicationId = "io.github.garon92.musiclab"
        minSdk = 26
        targetSdk = 36
        versionCode = commits
        versionName = "1.$commits"
        resValue("string", "releases", releases)
    }

    buildFeatures {
        resValues = true
    }

    signingConfigs {
        create("release") {
            val store = key("storeFile", "ANDROID_KEYSTORE_FILE")
            if (store != null) {
                storeFile = File(store.replaceFirst(Regex("^~(?=/)"), System.getProperty("user.home")))
                storePassword = key("storePassword", "ANDROID_KEYSTORE_PASSWORD")
                keyAlias = key("keyAlias", "ANDROID_KEY_ALIAS")
                keyPassword = key("keyPassword", "ANDROID_KEY_PASSWORD")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            val release = signingConfigs.getByName("release")
            signingConfig = if (release.storeFile != null) release else signingConfigs.getByName("debug")
        }
        debug {
            applicationIdSuffix = ".debug"
            versionNameSuffix = "-debug"
            resValue("string", "releases", providers.gradleProperty("musiclab.releases").getOrElse(releases))
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    // The app's toasts speak the face's language whatever the phone's: a bundle keeps both languages in every split.
    bundle {
        language {
            enableSplit = false
        }
    }

    lint {
        // SDK 36 is the chosen target; moving to a newer one is a step of its own.
        disable += setOf("OldTargetApi", "GradleDependency")
    }
}

dependencies {
    testImplementation(libs.junit)
}

/* The web app is the APK's assets: docs/ as it stands in the checkout, under www/, copied on every build. sw.js stays
   out: the APK is the app's offline copy, so no service worker keeps a second one. */
abstract class WebApp : DefaultTask() {
    @get:InputDirectory
    @get:PathSensitive(PathSensitivity.RELATIVE)
    abstract val docs: DirectoryProperty

    @get:OutputDirectory
    abstract val assets: DirectoryProperty

    @get:Inject
    abstract val files: FileSystemOperations

    @TaskAction
    fun copy() {
        files.sync {
            from(docs) {
                into("www")
                exclude("**/.DS_Store", ".nojekyll", "sw.js")
            }
            into(assets)
        }
    }
}

// The release APK under the name the GitHub release gives it: app/build/outputs/MusicLab.apk.
abstract class NamedApk : DefaultTask() {
    @get:InputFiles
    @get:PathSensitive(PathSensitivity.NONE)
    abstract val apks: DirectoryProperty

    @get:Internal
    abstract val loader: Property<BuiltArtifactsLoader>

    @get:OutputFile
    abstract val apk: RegularFileProperty

    @TaskAction
    fun copy() {
        val built = loader.get().load(apks.get()) ?: throw GradleException("No APK in ${apks.get()}")
        File(built.elements.single().outputFile).copyTo(apk.get().asFile, overwrite = true)
    }
}

androidComponents {
    onVariants { variant ->
        val web = tasks.register<WebApp>("${variant.name}WebApp") {
            docs.set(rootProject.layout.projectDirectory.dir("../docs"))
        }
        variant.sources.assets?.addGeneratedSourceDirectory(web, WebApp::assets)
        if (variant.buildType == "release") {
            tasks.register<NamedApk>("musicLabApk") {
                apks.set(variant.artifacts.get(SingleArtifact.APK))
                loader.set(variant.artifacts.getBuiltArtifactsLoader())
                apk.set(layout.buildDirectory.file("outputs/MusicLab.apk"))
            }
        }
    }
}

tasks.matching { it.name == "assembleRelease" }.configureEach { finalizedBy("musicLabApk") }
