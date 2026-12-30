package io.github.garon92.musiclab

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class SiteTest {
    @Test
    fun servesTheAppsOwnFilesOnly() {
        assertEquals("www/index.html", Site.asset("https", Site.HOST, "/www/"))
        assertEquals("www/index.html", Site.asset("https", Site.HOST, "/www/index.html"))
        assertEquals("www/audio/kids/cow.wav", Site.asset("https", Site.HOST, "/www/audio/kids/cow.wav"))
        assertEquals("www/assets/fonts/a b.woff2", Site.asset("https", Site.HOST, "/www/assets/fonts/a b.woff2"))
        assertNull(Site.asset("http", Site.HOST, "/www/index.html"))
        assertNull(Site.asset("https", "example.com", "/www/index.html"))
        assertNull(Site.asset("https", Site.HOST, "/index.html"))
        assertNull(Site.asset("https", Site.HOST, "/www/../secret"))
        assertNull(Site.asset("https", Site.HOST, "/www/js/./main.js"))
        assertNull(Site.asset("https", Site.HOST, "/www//main.js"))
        assertNull(Site.asset("https", Site.HOST, null))
    }

    @Test
    fun theTypesThePageNeeds() {
        assertEquals("text/html", Site.mime("www/index.html"))
        assertEquals("text/javascript", Site.mime("www/js/main.js"))
        assertEquals("text/css", Site.mime("www/kids.css"))
        assertEquals("application/manifest+json", Site.mime("www/kids.webmanifest"))
        assertEquals("audio/wav", Site.mime("www/audio/kids/cow.WAV"))
        assertEquals("font/woff2", Site.mime("www/assets/fonts/plex.woff2"))
        assertEquals("image/svg+xml", Site.mime("www/assets/mark.svg"))
        assertEquals("image/png", Site.mime("www/assets/icons/band-512.png"))
        assertEquals("application/octet-stream", Site.mime("www/nojekyll"))
        assertTrue(Site.isText("text/javascript"))
        assertTrue(Site.isText("image/svg+xml"))
        assertFalse(Site.isText("audio/wav"))
    }

    @Test
    fun aSiteLinkOpensThePageWithItsQueryAndHash() {
        assertEquals(Site.START + "#sBabc-_1", Site.fromPublic("https", "garon.cz", "/pocketband/", null, "sBabc-_1"))
        assertEquals(Site.START + "?kids#sA9", Site.fromPublic("https", "garon.cz", "/musiclab/", "kids", "sA9"))
        assertEquals(Site.START, Site.fromPublic("https", "Garon.cz", "/pocketband", null, null))
        assertNull(Site.fromPublic("https", "garon.cz", "/pocketbandX/", null, "sB1"))
        assertNull(Site.fromPublic("https", "garon.cz", "/MusicLab/", null, "sB1"))
        assertNull(Site.fromPublic("https", "garon.cz", "/", null, null))
        assertNull(Site.fromPublic("http", "garon.cz", "/pocketband/", null, null))
        assertNull(Site.fromPublic("https", null, "/pocketband/", null, null))
    }

    @Test
    fun aLinkFromAnOlderVersionStillOpens() {
        val host = "garon92.github.io"
        assertEquals(Site.START + "#sBabc-_1", Site.fromPublic("https", host, "/MusicLab/", null, "sBabc-_1"))
        assertEquals(Site.START + "?kids#sA9", Site.fromPublic("https", host, "/MusicLab/", "kids", "sA9"))
        assertEquals(Site.START, Site.fromPublic("https", host, "/MusicLab", null, null))
        assertEquals(Site.START + "#song=zx", Site.fromPublic("https", "Garon92.github.io", "/MusicLab/index.html", "", "song=zx"))
        assertNull(Site.fromPublic("https", host, "/MusicLabX/", null, "sB1"))
        assertNull(Site.fromPublic("https", host, "/pocketband/", null, null))
        assertNull(Site.fromPublic("http", host, "/MusicLab/", null, null))
        assertNull(Site.fromPublic("https", "example.com", "/MusicLab/", null, null))
    }

    @Test
    fun aSharedLinkCarriesThePublicAddress() {
        assertEquals("https://garon.cz/pocketband/#sBxyz", Site.toPublic("https://appassets.androidplatform.net/www/index.html#sBxyz"))
        assertEquals("Hraj: https://garon.cz/pocketband/?kids#sA1", Site.toPublic("Hraj: https://appassets.androidplatform.net/www/?kids#sA1"))
        assertEquals("https://garon.cz/pocketband/#sB1", Site.toPublic("https://garon.cz/pocketband/#sB1"))
    }

    @Test
    fun aSavedFileCarriesItsOwnType() {
        val android = mapOf("wav" to "audio/x-wav", "json" to "application/json", "m4a" to "audio/mpeg") // as Android's table has them
        assertEquals("audio/mp4", Site.savedType("Kráva a prase.m4a", "audio/mp4", android::get))
        assertEquals("audio/mp4", Site.savedType("Kráva a prase.M4A", "", android::get))
        assertEquals("audio/x-wav", Site.savedType("Kráva a prase.wav", "audio/wav", android::get))
        assertEquals("audio/midi", Site.savedType("song.mid", "audio/midi", android::get))
        assertEquals("application/octet-stream", Site.savedType("song", "no type", android::get))
    }

    @Test
    fun fileNamesTheFileSystemTakes() {
        assertEquals("Kráva a prase.wav", Site.fileName("Kráva a prase.wav"))
        assertEquals("Pocket Band – záloha 2026-12-07.json", Site.fileName("Pocket Band – záloha 2026-12-07.json"))
        assertEquals("a-b-c.mid", Site.fileName("a/b\\c.mid"))
        assertEquals("MusicLab", Site.fileName("  ..  "))
        assertEquals("x-y.wav", Site.fileName("x\u0001y.wav"))
        val long = Site.fileName("A".repeat(300) + ".musiclab.json")
        assertEquals(120, long.length)
        assertTrue(long.endsWith(".json"))
    }
}
