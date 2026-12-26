package com.atahon.extensionbridge

import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import okhttp3.OkHttpClient
import okhttp3.Request
import java.util.concurrent.TimeUnit

class ExtensionBridgeModule : Module() {

    init {
        io.reactivex.plugins.RxJavaPlugins.setIoSchedulerHandler { io.reactivex.schedulers.Schedulers.io() }
    }

    private val httpClient = OkHttpClient.Builder()
        .connectTimeout(30, TimeUnit.SECONDS)
        .readTimeout(60, TimeUnit.SECONDS)
        .build()

    private val context get() = requireNotNull(appContext.reactContext) { "No Android context available" }

    override fun definition() = ModuleDefinition {
        Name("ExtensionBridge")

        // ── Load all extensions on startup ──────────────────────────────────────
        AsyncFunction("loadInstalledExtensions") {
            ExtensionRegistry.clear()

            // 1. Load from app-private exts/ directory (downloaded .ext files)
            val dirExtensions = ExtensionLoader.loadAllFromDir(context)
            // 2. Also load system-installed extension packages (e.g. user has Mihon installed)
            val pmExtensions  = ExtensionLoader.loadAllInstalledExtensions(context)
            // Deduplicate: prefer private (dir) over system-installed when same pkgName
            val seen = mutableSetOf<String>()
            val extensions = (dirExtensions + pmExtensions).filter { seen.add(it.pkgName) }

            for (ext in extensions) ExtensionRegistry.register(ext)

            Logger.i("ExtensionBridge",
                "Loaded ${extensions.size} extension(s) " +
                "(${dirExtensions.size} private, ${pmExtensions.size} system-installed)")

            extensions.map { extensionToMap(it) }
        }

        AsyncFunction("getInstalledExtensions") {
            ExtensionRegistry.getAllExtensions().map { extensionToMap(it) }
        }

        AsyncFunction("getInstalledSources") {
            ExtensionRegistry.getAllExtensions()
                .flatMap { it.sources }
                .map { sourceToMap(it) }
        }

        // ── Download + install a private extension ───────────────────────────────
        AsyncFunction("installExtension") { apkUrl: String, pkgName: String, versionCode: Int ->
            val tmpFile = ExtensionLoader.getDownloadFile(context, pkgName)
            val extFile = ExtensionLoader.getExtFile(context, pkgName)

            try {
                // 1. Download APK bytes to a temp file
                val request = Request.Builder().url(apkUrl).build()
                httpClient.newCall(request).execute().use { response ->
                    if (!response.isSuccessful) throw Exception("Download failed: HTTP ${response.code}")
                    val body = response.body
                    tmpFile.outputStream().use { out ->
                        body.byteStream().copyTo(out)
                        out.flush()
                    }
                }
                ExtensionLoader.checkDownload(context, tmpFile, pkgName, versionCode)

                // 2. Swap it in. Android 14+ only loads read-only files.
                val previous = ExtensionLoader.getBackupFile(context, pkgName)
                if (extFile.exists()) check(extFile.renameTo(previous)) { "Could not save the extension." }
                val ext = try {
                    check(tmpFile.renameTo(extFile)) { "Could not save the extension." }
                    extFile.setReadOnly()
                    ExtensionLoader.deleteCompiledCode(context, pkgName)
                    ExtensionLoader.loadFromFile(context, extFile).getOrThrow().also {
                        if (it.sources.isEmpty()) throw it.failure ?: ExtensionException("This extension has no sources.")
                    }
                } catch (e: Throwable) {
                    // 3. Keep the version that worked
                    extFile.delete()
                    if (previous.exists()) previous.renameTo(extFile)
                    ExtensionLoader.deleteCompiledCode(context, pkgName)
                    throw e
                }
                previous.delete()

                ExtensionRegistry.unregister(ext.pkgName)
                ExtensionRegistry.register(ext)
                Logger.i("ExtensionBridge", "Installed ${ext.name} (${ext.pkgName}) — ${ext.sources.size} source(s)")

                extensionToMap(ext)
            } catch (e: Throwable) {
                tmpFile.delete()
                Logger.e("ExtensionBridge", "Failed to install $pkgName: ${e.message}", e)
                throw readableError(e)
            }
        }

        AsyncFunction("uninstallExtension") { pkgName: String ->
            ExtensionLoader.getExtFile(context, pkgName).delete()
            ExtensionLoader.deleteCompiledCode(context, pkgName)
            ExtensionRegistry.unregister(pkgName)
            Logger.i("ExtensionBridge", "Uninstalled $pkgName")
        }

        // ── Dispatch a method call to an extension source ────────────────────────
        // sourceId arrives as a String from JS (route params stringify numbers).
        AsyncFunction("callSource") Coroutine { sourceId: String, method: String, params: Map<String, Any?> ->
            val source = ExtensionRegistry.getSource(sourceId.toLong())
                ?: throw ExtensionException("The extension for this source is not installed.")
            SourceCaller.call(context, source, method, params)
        }

        // ── Download foreground service ───────────────────────────────────────────
        AsyncFunction("startDownloadService") { total: Int ->
            DownloadForegroundService.start(context, total)
        }

        AsyncFunction("updateDownloadNotification") { completed: Int, total: Int, chapterName: String ->
            DownloadForegroundService.update(context, completed, total, chapterName)
        }

        AsyncFunction("stopDownloadService") {
            DownloadForegroundService.stop(context)
        }

        // ── Background library update scheduling ──────────────────────────────────
        AsyncFunction("notifyNewChapters") { title: String, lines: List<String> ->
            NewChaptersNotification.show(context, title, lines)
        }
    }

    // ── Serialization helpers ────────────────────────────────────────────────────

    private fun extensionToMap(ext: ExtensionLoader.LoadedExtension): Map<String, Any?> = mapOf(
        "pkgName"     to ext.pkgName,
        "name"        to ext.name,
        "versionName" to ext.versionName,
        "versionCode" to ext.versionCode,
        "lang"        to ext.lang,
        "isNsfw"      to ext.isNsfw,
        "sources"     to ext.sources.map { sourceToMap(it) },
    )

    // id serialized as String — JS route params always stringify numbers,
    // so keeping it as String avoids silent precision loss for large Long values
    // and makes the callSource round-trip safe.
    private fun sourceToMap(src: ExtensionLoader.LoadedSource): Map<String, Any?> = mapOf(
        "id"             to src.id.toString(),
        "name"           to src.name,
        "lang"           to src.lang,
        "baseUrl"        to src.baseUrl,
        "supportsLatest" to src.supportsLatest,
        "isConfigurable" to src.isConfigurable,
        "isNsfw"         to false,
        "versionId"      to 0,
    )
}
