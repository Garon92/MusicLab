plugins {
    alias(libs.plugins.android.application) apply false
    // Not applied anywhere (AGP 9 compiles Kotlin itself); only pins the Kotlin Gradle plugin it uses.
    alias(libs.plugins.kotlin.android) apply false
}
