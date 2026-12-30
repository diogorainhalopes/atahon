package com.atahon.extensionbridge

import expo.modules.kotlin.functions.Coroutine
import android.net.Uri
import androidx.core.net.toFile
import eu.kanade.tachiyomi.source.online.HttpSource
import expo.modules.kotlin.activityresult.AppContextActivityResultLauncher
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request
import java.util.concurrent.TimeUnit

private const val MAX_EXTENSION_BYTES = 50L * 1024 * 1024

class ExtensionBridgeModule : Module() {

    init {
        io.reactivex.plugins.RxJavaPlugins.setIoSchedulerHandler { io.reactivex.schedulers.Schedulers.io() }
    }

    private val httpClient = OkHttpClient.Builder()
        .connectTimeout(30, TimeUnit.SECONDS)
        .readTimeout(60, TimeUnit.SECONDS)
        .callTimeout(5, TimeUnit.MINUTES)
        // An extension is code, so no part of its download may leave HTTPS.
        .followSslRedirects(false)
        .addInterceptor(SizeLimitInterceptor(MAX_EXTENSION_BYTES))
        .build()

    private val context get() = requireNotNull(appContext.reactContext) { "No Android context available" }

    override fun definition() = ModuleDefinition {
        Name("ExtensionBridge")

        // Each of these waits until the installed extensions are loaded.
        AsyncFunction("getInstalledExtensions") Coroutine { ->
            ExtensionRegistry.ensureLoaded(context)
            ExtensionRegistry.getAllExtensions().map { extensionToMap(it) }
        }

        AsyncFunction("getInstalledSources") Coroutine { ->
            ExtensionRegistry.ensureLoaded(context)
            ExtensionRegistry.getAllExtensions()
                .flatMap { it.sources }
                .map { sourceToMap(it) }
        }

        // ── Download + install a private extension ───────────────────────────────
        // Answers with only "untrustedSigner" when the user has to agree to the signer first.
        AsyncFunction("installExtension") { apkUrl: String, pkgName: String, versionCode: Int, publishedKey: String?, expectedSigner: String? ->
            runBlocking { ExtensionRegistry.ensureLoaded(context) }
            val tmpFile = ExtensionLoader.getDownloadFile(context, pkgName)
            val extFile = ExtensionLoader.getExtFile(context, pkgName)

            try {
                // 1. Download APK bytes to a temp file
                val request = Request.Builder().url(apkUrl).build()
                if (!request.url.isHttps) throw ExtensionException("The repository gave an address that is not secure.")
                httpClient.newCall(request).execute().use { response ->
                    if (!response.isSuccessful) throw Exception("Download failed: HTTP ${response.code}")
                    val body = response.body
                    tmpFile.outputStream().use { out ->
                        body.byteStream().copyTo(out)
                        out.flush()
                    }
                }
                val signer = ExtensionLoader.checkDownload(context, tmpFile, pkgName, versionCode, publishedKey)
                if (TrustedSigners.mustAsk(signer, TrustedSigners.isTrusted(context, signer), expectedSigner)) {
                    tmpFile.delete()
                    return@AsyncFunction mapOf("untrustedSigner" to signer)
                }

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
            runBlocking { ExtensionRegistry.ensureLoaded(context) }
            ExtensionLoader.getExtFile(context, pkgName).delete()
            ExtensionLoader.deleteCompiledCode(context, pkgName)
            ExtensionRegistry.unregister(pkgName)
            Logger.i("ExtensionBridge", "Uninstalled $pkgName")
        }

        // ── Who may run extensions ───────────────────────────────────────────────
        AsyncFunction("getTrustedSigners") {
            TrustedSigners.all(context).map { (signer, name) -> mapOf("signer" to signer, "name" to name) }
        }

        AsyncFunction("trustSigner") Coroutine { signer: String, name: String ->
            ExtensionRegistry.ensureLoaded(context)
            TrustedSigners.trust(context, signer, name)
            ExtensionRegistry.reload(context, signer)
        }

        AsyncFunction("revokeSigner") Coroutine { signer: String ->
            ExtensionRegistry.ensureLoaded(context)
            TrustedSigners.revoke(context, signer)
            ExtensionRegistry.reload(context, signer)
        }

        // ── Dispatch a method call to an extension source ────────────────────────
        // sourceId arrives as a String from JS (route params stringify numbers).
        AsyncFunction("callSource") Coroutine { sourceId: String, method: String, params: Map<String, Any?> ->
            ExtensionRegistry.ensureLoaded(context)
            val source = ExtensionRegistry.getSource(sourceId.toLong())
                ?: throw ExtensionException("The extension for this source is not installed, or it is turned off.")
            SourceCaller.call(context, source, method, params)
        }

        // ── Sizes of downloaded pages: [width, height] each, or null ─────────────
        AsyncFunction("getImageSizes") Coroutine { files: List<Uri> ->
            withContext(Dispatchers.IO) { files.map { ImageSize.of(it.toFile())?.toList() } }
        }

        // ── Save a file where the user wants it ──────────────────────────────────
        lateinit var saveLauncher: AppContextActivityResultLauncher<SaveRequest, Uri?>
        RegisterActivityContracts { saveLauncher = registerForActivityResult(SaveFileContract()) }

        AsyncFunction("saveFile") Coroutine { file: Uri, name: String, mimeType: String ->
            val target = saveLauncher.launch(SaveRequest(name, mimeType)) ?: return@Coroutine false
            withContext(Dispatchers.IO) { copyTo(context, file.toFile(), target) }
            true
        }

        Function("getCpuTypes") { android.os.Build.SUPPORTED_ABIS.toList() }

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
        "signer"      to ext.signer,
        "trusted"     to ext.trusted,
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
        "headers"        to coverHeaders(src.instance),
    )

    /** For loading covers. An extension can fail here with an Error too, and then has none. */
    private fun coverHeaders(source: Any): Map<String, String> =
        runCatching { (source as? HttpSource)?.headers?.toMap() }.getOrNull().orEmpty()
}
