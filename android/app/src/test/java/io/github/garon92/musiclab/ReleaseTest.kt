package io.github.garon92.musiclab

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class ReleaseTest {
    private val hash = "5e0312e39bb7a3496af47af0c081b65782582e4a74386c3998936fe1a31f08dd"
    private fun said(version: String = "1.97", code: String = "97", size: String = "2447077", sha256: String = hash) =
        "version=$version\ncode=$code\nsize=$size\nsha256=$sha256\n"

    @Test
    fun readsWhatTheWorkflowWrites() {
        val release = Release("1.97", 97, 2447077, hash)
        assertEquals(release, Release.read(said()))
        assertEquals(release, Release.read(release.text()))
        assertEquals(release, Release.read("code = 97\r\nnew line=of a later version\r\n" + said().replace("\n", "\r\n")))
        assertEquals("https://example.com/releases/download/apk-1.97/MusicLab.apk", release.apk("https://example.com/releases"))
        assertEquals("https://example.com/releases/latest/download/update.txt", Release.newest("https://example.com/releases"))
    }

    @Test
    fun takesNothingOutOfShape() {
        for (version in listOf("", "1.97/../../evil", "1.97?x", "1..97", "newest", "1.2.3.4.5")) assertNull(version, Release.read(said(version = version)))
        for (code in listOf("", "0", "-1", "97.5", "99999999999")) assertNull(code, Release.read(said(code = code)))
        for (size in listOf("", "0", "-5", "999999999999")) assertNull(size, Release.read(said(size = size)))
        for (sha256 in listOf("", hash.drop(1), hash + "0", hash.replace('5', 'x'))) assertNull(sha256, Release.read(said(sha256 = sha256)))
        assertNull(Release.read("<!DOCTYPE html><html><body class=\"login\">Wi-Fi</body></html>"))
        assertNull(Release.read(""))
    }
}
