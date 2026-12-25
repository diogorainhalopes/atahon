package com.atahon.extensionbridge

import eu.kanade.tachiyomi.source.Source
import eu.kanade.tachiyomi.source.model.FilterList
import eu.kanade.tachiyomi.source.model.MangasPage
import eu.kanade.tachiyomi.source.model.Page
import eu.kanade.tachiyomi.source.model.SChapter
import eu.kanade.tachiyomi.source.model.SChapterImpl
import eu.kanade.tachiyomi.source.model.SManga
import eu.kanade.tachiyomi.source.model.SMangaImpl
import eu.kanade.tachiyomi.source.online.HttpSource
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

private val compressionDispatcher = Dispatchers.IO.limitedParallelism(1)

object SourceCaller {

    // 1.6 sources refuse two updates of the same manga at once, and the app asks for details and
    // chapters together. A fixed set of locks: unrelated manga sharing one only wait a little.
    private val updateLocks = Array(64) { Mutex() }

    private fun updateLock(sourceId: Long, url: String): Mutex =
        updateLocks[(31 * sourceId.hashCode() + url.hashCode()).mod(updateLocks.size)]

    /** Runs on the IO dispatcher, so slow sources do not hold up other bridge calls. */
    suspend fun call(
        context: Context,
        source: ExtensionLoader.LoadedSource,
        method: String,
        params: Map<String, Any?>,
    ): String = withContext(Dispatchers.IO) {
        val src = source.instance as Source
        Logger.i("SourceCaller", "Calling $method on ${source.name} with params=${params.keys}")

        try {
            when (method) {
                "getPopularManga" -> {
                    val page = (params["page"] as? Number)?.toInt() ?: 1
                    serializeMangasPage(src.getPopularManga(page))
                }
                "getLatestUpdates" -> {
                    val page = (params["page"] as? Number)?.toInt() ?: 1
                    serializeMangasPage(src.getLatestUpdates(page))
                }
                "searchManga" -> {
                    val page = (params["page"] as? Number)?.toInt() ?: 1
                    val query = params["query"] as? String ?: ""
                    val filterList = buildFilterList(src.getFilterList(), params["filters"])
                    serializeMangasPage(src.getSearchManga(page, query, filterList))
                }
                "getMangaDetails" -> {
                    val manga = manga(params)
                    val update = updateLock(source.id, manga.url).withLock {
                        src.getMangaUpdate(manga, emptyList(), fetchDetails = true, fetchChapters = false)
                    }
                    serializeSmanga(update.manga, manga.url).toString()
                }
                "getChapterList" -> {
                    val manga = manga(params)
                    val update = updateLock(source.id, manga.url).withLock {
                        src.getMangaUpdate(manga, emptyList(), fetchDetails = false, fetchChapters = true)
                    }
                    serializeChapterList(update.chapters)
                }
                "getPageList" -> {
                    serializePageList(src.getPageList(chapter(params)))
                }
                "getImageUrl" -> {
                    val pageIndex = (params["pageIndex"] as? Number)?.toInt() ?: 0
                    val pageUrl   = params["pageUrl"] as? String
                        ?: throw IllegalArgumentException("pageUrl required")
                    val httpSource = src as? HttpSource
                        ?: throw IllegalStateException("Source does not support image URL resolution")
                    val page = Page(pageIndex, pageUrl)
                    val imageUrl = httpSource.getImageUrl(page)
                    JSONObject().put("imageUrl", imageUrl).toString()
                }
                "getPageImage" -> {
                    val file = PageImageCache.get(
                        context, httpSource(src), page(params), refresh = params["refresh"] == true,
                    )
                    JSONObject().put("uri", Uri.fromFile(file).toString()).toString()
                }
                "getFilters" -> {
                    val filterList = src.getFilterList()
                    val filtersJson = JSONArray()
                    for (filter in filterList.list) {
                        val obj = JSONObject()
                        obj.put("name", filter.name)
                        when (filter) {
                            is eu.kanade.tachiyomi.source.model.Filter.Header -> {
                                obj.put("type", "header")
                            }
                            is eu.kanade.tachiyomi.source.model.Filter.Separator -> {
                                obj.put("type", "separator")
                            }
                            is eu.kanade.tachiyomi.source.model.Filter.Text -> {
                                obj.put("type", "text")
                                obj.put("state", filter.state)
                            }
                            is eu.kanade.tachiyomi.source.model.Filter.CheckBox -> {
                                obj.put("type", "checkbox")
                                obj.put("state", filter.state)
                            }
                            is eu.kanade.tachiyomi.source.model.Filter.TriState -> {
                                obj.put("type", "tristate")
                                obj.put("state", filter.state)
                            }
                            is eu.kanade.tachiyomi.source.model.Filter.Select<*> -> {
                                obj.put("type", "select")
                                obj.put("state", filter.state)
                                val valuesArr = JSONArray()
                                for (v in filter.values) valuesArr.put(v.toString())
                                obj.put("values", valuesArr)
                            }
                            is eu.kanade.tachiyomi.source.model.Filter.Group<*> -> {
                                obj.put("type", "group")
                                val childArr = JSONArray()
                                for (child in filter.state) {
                                    if (child is eu.kanade.tachiyomi.source.model.Filter<*>) {
                                        val childObj = JSONObject()
                                        childObj.put("name", child.name)
                                        when (child) {
                                            is eu.kanade.tachiyomi.source.model.Filter.CheckBox -> {
                                                childObj.put("type", "checkbox")
                                                childObj.put("state", child.state)
                                            }
                                            is eu.kanade.tachiyomi.source.model.Filter.TriState -> {
                                                childObj.put("type", "tristate")
                                                childObj.put("state", child.state)
                                            }
                                            is eu.kanade.tachiyomi.source.model.Filter.Text -> {
                                                childObj.put("type", "text")
                                                childObj.put("state", child.state)
                                            }
                                            else -> childObj.put("type", "unknown")
                                        }
                                        childArr.put(childObj)
                                    }
                                }
                                obj.put("state", childArr)
                            }
                            is eu.kanade.tachiyomi.source.model.Filter.Sort -> {
                                obj.put("type", "sort")
                                val valuesArr = JSONArray()
                                for (v in filter.values) valuesArr.put(v)
                                obj.put("values", valuesArr)
                                filter.state?.let { s ->
                                    val stateObj = JSONObject()
                                    stateObj.put("index", s.index)
                                    stateObj.put("ascending", s.ascending)
                                    obj.put("state", stateObj)
                                }
                            }
                            else -> obj.put("type", "unknown")
                        }
                        filtersJson.put(obj)
                    }
                    filtersJson.toString()
                }
                "downloadPage" -> {
                    val destPath = params["destPath"] as? String
                        ?: throw IllegalArgumentException("destPath required")
                    val quality  = (params["quality"] as? Number)?.toInt() ?: 0
                    val maxWidth = (params["maxWidth"] as? Number)?.toInt() ?: 0

                    httpSource(src).getImage(page(params)).use { response ->
                        val body = response.body
                        val file = File(destPath.removePrefix("file://"))
                        file.parentFile?.mkdirs()

                        if (quality > 0) {
                            // Read bytes first (network I/O is already done)
                            val imageBytes = body.byteStream().readBytes()

                            // Compress on dedicated thread to avoid blocking concurrent downloads
                            withContext(compressionDispatcher) {
                                val raw = BitmapFactory.decodeByteArray(imageBytes, 0, imageBytes.size)
                                    ?: throw Exception("Failed to decode image")

                                val bitmap = if (maxWidth > 0 && raw.width > maxWidth) {
                                    val ratio = maxWidth.toFloat() / raw.width
                                    val newH = (raw.height * ratio).toInt()
                                    Bitmap.createScaledBitmap(raw, maxWidth, newH, true).also {
                                        if (it !== raw) raw.recycle()
                                    }
                                } else raw

                                file.outputStream().use { out ->
                                    val format = if (android.os.Build.VERSION.SDK_INT >= 30)
                                        Bitmap.CompressFormat.WEBP_LOSSY
                                    else
                                        @Suppress("DEPRECATION") Bitmap.CompressFormat.WEBP
                                    bitmap.compress(format, quality, out)
                                }
                                bitmap.recycle()
                            }
                        } else {
                            file.outputStream().use { out ->
                                body.byteStream().copyTo(out)
                                out.flush()
                            }
                        }
                    }
                    JSONObject().put("status", 200).toString()
                }
                else -> throw IllegalArgumentException("Unknown method: $method")
            }
        } catch (e: CancellationException) {
            throw e
        } catch (e: Throwable) {
            Logger.e("SourceCaller", "$method on ${source.name} failed", e)
            throw readableError(e)
        }
    }

    private fun httpSource(source: Source): HttpSource =
        source as? HttpSource ?: throw ExtensionException("This source does not provide page images.")

    private fun manga(params: Map<String, Any?>): SManga {
        val known = params["manga"] as? Map<*, *> ?: throw IllegalArgumentException("manga required")
        return SMangaImpl().apply {
            url = known["url"] as String
            title = known["title"] as? String ?: ""
            memo = parseMemo(known["memo"])
        }
    }

    private fun chapter(params: Map<String, Any?>): SChapter {
        val known = params["chapter"] as? Map<*, *> ?: throw IllegalArgumentException("chapter required")
        return SChapterImpl().apply {
            url = known["url"] as String
            name = known["name"] as? String ?: ""
            chapter_number = (known["number"] as? Number)?.toFloat() ?: -1f
            scanlator = known["scanlator"] as? String
            memo = parseMemo(known["memo"])
        }
    }

    private fun parseMemo(text: Any?): JsonObject =
        (text as? String)?.let { Json.parseToJsonElement(it) as? JsonObject } ?: JsonObject(emptyMap())

    /** Left out when empty, so a source that sends none does not erase what is saved. */
    private fun JsonObject.orNull(): String? = if (isEmpty()) null else toString()

    private fun page(params: Map<String, Any?>) = Page(
        index = (params["pageIndex"] as? Number)?.toInt() ?: 0,
        url = params["pageUrl"] as? String ?: "",
        imageUrl = params["imageUrl"] as? String ?: throw IllegalArgumentException("imageUrl required"),
    )

    // ─── Filter deserialization ───────────────────────────────────────────────
    // Filters can't be reconstructed from scratch — extensions define concrete subclasses.
    // Strategy: call getFilterList() to get fresh instances, then mutate their state
    // using the JS-supplied values before passing to getSearchManga.

    @Suppress("UNCHECKED_CAST")
    private fun buildFilterList(base: FilterList, filtersParam: Any?): FilterList {
        val wrapper = filtersParam as? Map<String, Any?> ?: return base
        val stateList = wrapper["filters"] as? List<Any?> ?: return base
        val filters = base.list
        for (i in filters.indices) {
            val stateMap = stateList.getOrNull(i) as? Map<String, Any?> ?: continue
            applyState(filters[i], stateMap)
        }
        return base
    }

    @Suppress("UNCHECKED_CAST")
    private fun applyState(
        filter: eu.kanade.tachiyomi.source.model.Filter<*>,
        map: Map<String, Any?>,
    ) {
        when (filter) {
            is eu.kanade.tachiyomi.source.model.Filter.Text ->
                filter.state = map["state"] as? String ?: filter.state
            is eu.kanade.tachiyomi.source.model.Filter.CheckBox ->
                filter.state = map["state"] as? Boolean ?: filter.state
            is eu.kanade.tachiyomi.source.model.Filter.TriState ->
                filter.state = (map["state"] as? Number)?.toInt() ?: filter.state
            is eu.kanade.tachiyomi.source.model.Filter.Select<*> ->
                (filter as eu.kanade.tachiyomi.source.model.Filter.Select<Any>).state =
                    (map["state"] as? Number)?.toInt() ?: filter.state
            is eu.kanade.tachiyomi.source.model.Filter.Sort -> {
                val s = map["state"] as? Map<String, Any?> ?: return
                filter.state = eu.kanade.tachiyomi.source.model.Filter.Sort.Selection(
                    (s["index"] as? Number)?.toInt() ?: 0,
                    s["ascending"] as? Boolean ?: true,
                )
            }
            is eu.kanade.tachiyomi.source.model.Filter.Group<*> -> {
                val children = filter.state as? List<eu.kanade.tachiyomi.source.model.Filter<*>> ?: return
                val childStates = map["state"] as? List<Any?> ?: return
                for (i in children.indices) {
                    val childMap = childStates.getOrNull(i) as? Map<String, Any?> ?: continue
                    applyState(children[i], childMap)
                }
            }
            else -> { /* header, separator — no mutable state */ }
        }
    }

    // ─── JSON serialization ───────────────────────────────────────────────────

    private fun serializeMangasPage(page: MangasPage): String {
        val jo = JSONObject()
        jo.put("hasNextPage", page.hasNextPage)
        val arr = JSONArray()
        for (manga in page.mangas) arr.put(serializeSmanga(manga))
        jo.put("mangas", arr)
        return jo.toString()
    }

    /** Sources may leave out what the app already knows, so a details result falls back to [knownUrl]. */
    private fun serializeSmanga(manga: SManga, knownUrl: String? = null): JSONObject {
        val jo = JSONObject()
        jo.put("url", knownUrl ?: manga.url)
        jo.putOpt("title", manga.title.ifBlank { null })
        jo.putOpt("artist", manga.artist)
        jo.putOpt("author", manga.author)
        jo.putOpt("description", manga.description)
        jo.putOpt("genre", manga.genre)
        jo.put("status", manga.status)
        jo.putOpt("thumbnail_url", manga.thumbnail_url)
        jo.put("initialized", manga.initialized)
        jo.putOpt("memo", manga.memo.orNull())
        return jo
    }

    private fun serializeChapterList(chapters: List<SChapter>): String {
        val arr = JSONArray()
        for (ch in chapters) {
            val jo = JSONObject()
            jo.put("url", ch.url)
            jo.put("name", ch.name)
            jo.put("date_upload", ch.date_upload)
            jo.put("chapter_number", ch.chapter_number)
            jo.putOpt("scanlator", ch.scanlator)
            jo.putOpt("memo", ch.memo.orNull())
            arr.put(jo)
        }
        return arr.toString()
    }

    private fun serializePageList(pages: List<Page>): String {
        val arr = JSONArray()
        // Position, not p.index: some sources number every page 0.
        for ((index, p) in pages.withIndex()) {
            val jo = JSONObject()
            jo.put("index", index)
            jo.putOpt("url", p.url.takeIf { it.isNotEmpty() })
            jo.putOpt("imageUrl", p.imageUrl)
            arr.put(jo)
        }
        return arr.toString()
    }
}
