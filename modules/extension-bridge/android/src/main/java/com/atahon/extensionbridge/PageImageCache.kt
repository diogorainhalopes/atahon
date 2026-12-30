package com.atahon.extensionbridge

import android.content.Context
import eu.kanade.tachiyomi.source.model.Page
import eu.kanade.tachiyomi.source.online.HttpSource
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import java.io.File
import java.io.IOException
import java.security.MessageDigest

/**
 * Pages opened in the reader, downloaded through the source's own HTTP client. Many sources need
 * their headers and cookies, or unscramble images in that client, so a plain image URL is not enough.
 */
object PageImageCache {

    private const val MAX_BYTES = 300L * 1024 * 1024

    // The reader can open a page that is still being loaded ahead. It then waits for that download.
    // A fixed set of locks, large enough that two different pages hardly ever share one.
    private val locks = Array(1024) { Mutex() }

    suspend fun get(context: Context, source: HttpSource, page: Page, refresh: Boolean): File {
        val name = sha256("${source.id}|${page.imageUrl}")
        return locks[name.hashCode().mod(locks.size)].withLock { load(context, name, source, page, refresh) }
    }

    private suspend fun load(context: Context, name: String, source: HttpSource, page: Page, refresh: Boolean): File {
        val dir = File(context.cacheDir, "reader_pages").apply { mkdirs() }
        val file = File(dir, name)
        if (!refresh && file.length() > 0) {
            file.setLastModified(System.currentTimeMillis())
            return file
        }

        val partial = File.createTempFile("page", ".part", dir)
        try {
            source.getImage(page).use { response ->
                partial.outputStream().use { out -> response.body.byteStream().copyTo(out) }
            }
            if (partial.length() == 0L) throw IOException("The source sent an empty image.")
            if (!partial.renameTo(file)) throw IOException("Could not save the page to the cache.")
        } finally {
            partial.delete()
        }
        trim(dir, keep = file)
        return file
    }

    @Synchronized
    private fun trim(dir: File, keep: File) {
        val files = dir.listFiles { f -> f.extension != "part" }?.sortedBy { it.lastModified() } ?: return
        var total = files.sumOf { it.length() }
        for (file in files) {
            if (total <= MAX_BYTES) return
            if (file == keep) continue
            total -= file.length()
            file.delete()
        }
    }

    private fun sha256(text: String): String =
        MessageDigest.getInstance("SHA-256").digest(text.toByteArray()).joinToString("") { "%02x".format(it) }
}
