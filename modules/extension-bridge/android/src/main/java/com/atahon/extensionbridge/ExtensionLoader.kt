package com.atahon.extensionbridge

import android.app.Application
import android.content.Context
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.os.Build
import eu.kanade.tachiyomi.AppInfo
import eu.kanade.tachiyomi.network.JavaScriptEngine
import eu.kanade.tachiyomi.network.NetworkHelper
import kotlinx.serialization.json.Json
import kotlinx.serialization.protobuf.ProtoBuf
import uy.kohesive.injekt.Injekt
import uy.kohesive.injekt.api.addSingleton
import java.io.File
import java.util.concurrent.atomic.AtomicBoolean

object ExtensionLoader {

    // Mihon uses "exts" dir and ".ext" extension for private extensions.
    // Renaming .apk → .ext prevents Android from scanning/quarantining it as an APK
    // and satisfies Android 14+'s requirement that loaded files be read-only.
    private const val EXTENSIONS_DIR = "exts"
    private const val EXTENSION_EXT = "ext"
    private const val DOWNLOAD_EXT = "tmp"
    private const val BACKUP_EXT = "bak"
    private val COMPILED_EXTS = listOf("odex", "vdex", "art", "ext.prof", "ext.cur.prof")

    // The name comes from a repository and becomes a file name, so nothing else may get through.
    private val PACKAGE_NAME = Regex("""[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*)+""")

    // Versions of keiyoushi/extensions-lib whose API is under eu.kanade.tachiyomi in this module.
    private const val MIN_LIB = 1.4
    private const val MAX_LIB = 1.6

    // --- Data classes ---

    data class LoadedSource(
        val id: Long,
        val name: String,
        val lang: String,
        val baseUrl: String,
        val supportsLatest: Boolean,
        val isConfigurable: Boolean,
        val instance: Any,
    )

    data class LoadedExtension(
        val pkgName: String,
        val name: String,
        val versionName: String,
        val versionCode: Int,
        val lang: String,
        val isNsfw: Boolean,
        val sources: List<LoadedSource>,
        /** Who signed it, see [TrustedSigners]. */
        val signer: String,
        /** When false, none of its code was loaded and it has no sources. */
        val trusted: Boolean,
        val file: File,
        /** Why some or all of its sources are missing. */
        val failure: Throwable? = null,
    )

    // --- Directory helpers ---

    private fun getExtDir(context: Context): File =
        context.filesDir.resolve(EXTENSIONS_DIR).also { it.mkdirs() }

    fun getExtFile(context: Context, pkgName: String): File = resolve(context, pkgName, EXTENSION_EXT)

    /** Where a download waits until it is checked. */
    fun getDownloadFile(context: Context, pkgName: String): File = resolve(context, pkgName, DOWNLOAD_EXT)

    /** The version that worked, while an update is being tried. */
    fun getBackupFile(context: Context, pkgName: String): File = resolve(context, pkgName, BACKUP_EXT)

    private fun resolve(context: Context, pkgName: String, extension: String): File {
        if (!PACKAGE_NAME.matches(pkgName)) throw ExtensionException("The repository gave an invalid extension name.")
        return getExtDir(context).resolve("$pkgName.$extension")
    }

    /**
     * Android keeps compiled code next to the file. Android 8 can go on running it after the file
     * changed, so it has to go whenever the file does.
     */
    fun deleteCompiledCode(context: Context, pkgName: String) {
        val names = COMPILED_EXTS.map { "$pkgName.$it" }
        getExtDir(context).walkTopDown().filter { it.isFile && it.name in names }.toList().forEach { it.delete() }
    }

    private val recovered = AtomicBoolean(false)

    /**
     * If the app was closed during an update, go back to the version that worked.
     * Only at the first load: later on, these files can belong to an update that is running.
     */
    private fun recoverInterruptedInstalls(context: Context, dir: File) {
        if (!recovered.compareAndSet(false, true)) return
        dir.listFiles { f -> f.extension == DOWNLOAD_EXT }?.forEach { it.delete() }
        dir.listFiles { f -> f.extension == BACKUP_EXT }?.forEach { backup ->
            Logger.w("ExtensionLoader", "Restoring ${backup.nameWithoutExtension} after an interrupted update")
            backup.renameTo(dir.resolve("${backup.nameWithoutExtension}.$EXTENSION_EXT"))
            deleteCompiledCode(context, backup.nameWithoutExtension)
        }
    }

    // --- Load all private (.ext) extensions from the app's exts directory ---

    fun loadAllFromDir(context: Context): List<LoadedExtension> {
        val dir = getExtDir(context)
        recoverInterruptedInstalls(context, dir)
        val files = dir.listFiles { f -> f.isFile && f.extension == EXTENSION_EXT } ?: emptyArray()
        val extensions = mutableListOf<LoadedExtension>()
        for (file in files) {
            // Android 14+ requires read-only; enforce it here as well
            if (file.canWrite()) file.setReadOnly()
            loadFromFile(context, file).fold(
                onSuccess = { extensions.add(it) },
                onFailure = { e -> logLoadFailure(file.name, e) },
            )
        }
        Logger.i("ExtensionLoader", "Loaded ${extensions.size} private extension(s) from ${dir.absolutePath}")
        return extensions
    }

    // --- Load system-installed extension packages (eu.kanade.tachiyomi.extension.*) ---

    fun loadAllInstalledExtensions(context: Context): List<LoadedExtension> {
        val pm = context.packageManager
        val flags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            PackageManager.PackageInfoFlags.of(PackageManager.GET_META_DATA.toLong())
        } else {
            null
        }
        val pkgs = if (flags != null) {
            pm.getInstalledPackages(flags)
        } else {
            @Suppress("DEPRECATION")
            pm.getInstalledPackages(PackageManager.GET_META_DATA)
        }.filter { it.packageName.startsWith("eu.kanade.tachiyomi.extension.") }

        val extensions = mutableListOf<LoadedExtension>()
        for (pkg in pkgs) {
            val ai = pkg.applicationInfo ?: continue
            val path = ai.sourceDir ?: continue
            loadFromFile(context, File(path)).fold(
                onSuccess = { extensions.add(it) },
                onFailure = { e -> logLoadFailure(pkg.packageName, e) },
            )
        }
        Logger.i("ExtensionLoader", "Loaded ${extensions.size} system-installed extension(s)")
        return extensions
    }

    // --- Load a single extension from an .ext (or .apk) file ---

    fun loadFromFile(context: Context, extFile: File): Result<LoadedExtension> = runCatching {
        val pkgInfo = readPackage(context, extFile)
        val ai = pkgInfo.applicationInfo ?: error("Missing applicationInfo in ${extFile.name}")

        // Android 13+ doesn't populate sourceDir for archive info — fix it manually (same as Mihon's fixBasePaths)
        if (ai.sourceDir == null) ai.sourceDir = extFile.absolutePath
        if (ai.publicSourceDir == null) ai.publicSourceDir = extFile.absolutePath

        val meta = ai.metaData ?: error("No metadata in ${extFile.name}")
        requireSupportedLib(pkgInfo)

        val extensionClass = meta.getString("tachiyomi.extension.class")
        val extensionFactory = meta.getString("tachiyomi.extension.factory")
        require(extensionClass != null || extensionFactory != null) {
            "Missing tachiyomi.extension.class / .factory in ${extFile.name}"
        }

        val extName = meta.getString("tachiyomix.name")
            ?: context.packageManager.getApplicationLabel(ai).toString().substringAfter("Tachiyomi: ")
        val isNsfw = meta.getInt("tachiyomix.contentWarning", meta.getInt("tachiyomi.extension.nsfw", 0)) > 0

        // Nothing above runs code from the extension, and everything below does.
        val signer = TrustedSigners.signerOf(pkgInfo)
        if (!TrustedSigners.isTrusted(context, signer)) {
            Logger.w("ExtensionLoader", "$extName (${pkgInfo.packageName}) is off: its signer is not trusted")
            return@runCatching LoadedExtension(
                pkgName     = pkgInfo.packageName,
                name        = extName,
                versionName = pkgInfo.versionName ?: "unknown",
                versionCode = versionCodeOf(pkgInfo),
                lang        = "all",
                isNsfw      = isNsfw,
                sources     = emptyList(),
                signer      = signer,
                trusted     = false,
                file        = extFile,
            )
        }

        // PathClassLoader matching Mihon's exact signature: (dexPath, librarySearchPath=null, parent)
        val classLoader = ChildFirstPathClassLoader(
            ai.sourceDir!!,
            null,
            context.classLoader,
        )

        Logger.d("ExtensionLoader", "ClassLoader for $extName: $classLoader")

        injectNetworkHelper(classLoader, context)

        val sources = mutableListOf<LoadedSource>()
        var failure: Throwable? = null
        val classNames: String? = extensionFactory ?: extensionClass

        for (raw in (classNames ?: "").split(";")) {
            val fullName = raw.trim().let {
                if (it.startsWith(".")) pkgInfo.packageName + it else it
            }
            if (fullName.isEmpty()) continue

            // ── Step 1: load the class ─────────────────────────────────────────
            val clazz: Class<*> = try {
                // Use loadClass via our ChildFirstPathClassLoader directly
                // (avoids Class.forName's native wrapper that strips the error message)
                classLoader.loadClass(fullName)
            } catch (e: Throwable) {
                failure = e
                Logger.w("ExtensionLoader", "loadClass failed for $fullName: [${e.javaClass.simpleName}] ${e.message}")
                e.cause?.let { Logger.w("ExtensionLoader", "  ↳ cause: [${it.javaClass.simpleName}] ${it.message}") }
                // Print suppressed exceptions for extra context
                for (s in e.suppressed) Logger.w("ExtensionLoader", "  ↳ suppressed: [${s.javaClass.simpleName}] ${s.message}")
                continue
            }
            Logger.d("ExtensionLoader", "  ✓ Loaded class $fullName")

            // ── Step 2: instantiate ────────────────────────────────────────────
            // Handles: regular class (no-arg ctor), Kotlin object (INSTANCE field),
            // SourceFactory (createSources method).
            val instance: Any = try {
                clazz.getDeclaredConstructor().apply { isAccessible = true }.newInstance()
            } catch (_: NoSuchMethodException) {
                // Kotlin object — use the INSTANCE field
                try {
                    clazz.getField("INSTANCE").apply { isAccessible = true }.get(null)!!
                } catch (e2: Throwable) {
                    failure = e2
                    Logger.w("ExtensionLoader", "No ctor and no INSTANCE for $fullName: ${e2.message}")
                    continue
                }
            } catch (e: Throwable) {
                failure = e
                Logger.w("ExtensionLoader", "newInstance failed for $fullName: [${e.javaClass.simpleName}] ${e.message}")
                e.cause?.let { Logger.w("ExtensionLoader", "  ↳ cause: [${it.javaClass.simpleName}] ${it.message}") }
                continue
            }

            // ── Step 3: extract source(s) ──────────────────────────────────────
            val createSources = clazz.methods.find { it.name == "createSources" }
            val created: List<Any?> = if (createSources != null) {
                @Suppress("UNCHECKED_CAST")
                try {
                    createSources.invoke(instance) as? List<*> ?: emptyList<Any>()
                } catch (e: Throwable) {
                    failure = e
                    Logger.w("ExtensionLoader", "createSources failed for $fullName", e)
                    emptyList<Any>()
                }
            } else {
                listOf(instance)
            }

            for (src in created) {
                if (src == null) continue
                try {
                    sources.add(extractSource(src))
                } catch (e: Throwable) {
                    failure = e
                    Logger.w("ExtensionLoader", "extractSource failed for $fullName: ${e.message}")
                }
            }
        }

        Logger.i("ExtensionLoader", "Loaded $extName (${pkgInfo.packageName}) — ${sources.size} source(s)")
        sources.forEach { Logger.i("ExtensionLoader", "  ↳ ${it.name} [${it.lang}] id=${it.id} url=${it.baseUrl}") }

        LoadedExtension(
            pkgName     = pkgInfo.packageName,
            name        = extName,
            versionName = pkgInfo.versionName ?: "unknown",
            versionCode = versionCodeOf(pkgInfo),
            lang        = sources.map { it.lang }.distinct().singleOrNull() ?: "all",
            isNsfw      = isNsfw,
            sources     = sources,
            signer      = signer,
            trusted     = true,
            file        = extFile,
            failure     = failure,
        )
    }

    private fun readPackage(context: Context, extFile: File): PackageInfo {
        require(extFile.exists()) { "Extension file not found: ${extFile.absolutePath}" }
        val pm = context.packageManager
        val flags = PackageManager.GET_META_DATA or TrustedSigners.PACKAGE_FLAGS
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            pm.getPackageArchiveInfo(
                extFile.absolutePath,
                PackageManager.PackageInfoFlags.of(flags.toLong()),
            )
        } else {
            @Suppress("DEPRECATION")
            pm.getPackageArchiveInfo(extFile.absolutePath, flags)
        } ?: throw ExtensionException("The downloaded file is not a valid extension.")
    }

    private fun versionCodeOf(pkgInfo: PackageInfo): Int =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            pkgInfo.longVersionCode.toInt()
        } else {
            @Suppress("DEPRECATION")
            pkgInfo.versionCode
        }

    /**
     * Refuses an APK that is not what the repository offered, that this app cannot run, or that
     * someone else signed than expected. Returns its signer, who may not be trusted yet.
     */
    fun checkDownload(context: Context, file: File, pkgName: String, versionCode: Int, publishedKey: String?): String {
        val pkgInfo = readPackage(context, file)
        if (pkgInfo.packageName != pkgName) {
            Logger.w("ExtensionLoader", "Expected $pkgName but got ${pkgInfo.packageName}")
            throw ExtensionException("The repository sent a different extension than it lists.")
        }
        if (versionCodeOf(pkgInfo) != versionCode) {
            throw ExtensionException(
                "The repository sent a different version than it lists. Refresh the list and try again.",
            )
        }
        requireSupportedLib(pkgInfo)

        val signer = TrustedSigners.signerOf(pkgInfo)
        val installed = getExtFile(context, pkgName).takeIf { it.exists() }
            ?.let { runCatching { TrustedSigners.signerOf(readPackage(context, it)) }.getOrNull() }
        TrustedSigners.requireExpected(signer, publishedKey, installed)
        return signer
    }

    private fun requireSupportedLib(pkgInfo: PackageInfo) {
        // 1.6 declares it; before that it is the first part of the version name, as in "1.4.52".
        val declared = pkgInfo.applicationInfo?.metaData?.get("tachiyomix.extensionLib")?.toString()
        val version = (declared ?: pkgInfo.versionName?.substringBeforeLast('.'))?.toDoubleOrNull()
        if (version == null || version < MIN_LIB || version > MAX_LIB) {
            throw ExtensionException(
                if (version != null && version > MAX_LIB) {
                    "This extension needs a newer version of Atahon. " +
                        "It uses extension library $version, and this version supports up to $MAX_LIB."
                } else {
                    "This extension is too old. It uses extension library ${version ?: "unknown"}, " +
                        "and Atahon supports $MIN_LIB to $MAX_LIB."
                },
            )
        }
    }

    // --- Source extraction via reflection ---

    private fun extractSource(src: Any): LoadedSource {
        val id            = getLongProp(src, "id") ?: 0L
        val name          = getStringProp(src, "name") ?: "Unknown"
        val lang          = getStringProp(src, "lang") ?: "all"
        val baseUrl       = getStringProp(src, "baseUrl") ?: ""
        val supportsLatest = getBoolProp(src, "supportsLatest") ?: false
        val isConfigurable = src is eu.kanade.tachiyomi.source.ConfigurableSource
        return LoadedSource(id, name, lang, baseUrl, supportsLatest, isConfigurable, src)
    }

    // --- Reflection helpers ---

    private fun getLongProp(obj: Any, name: String): Long? {
        val getter = "get${name.replaceFirstChar { it.uppercaseChar() }}"
        return try {
            obj.javaClass.getMethod(getter).invoke(obj) as? Number
        } catch (_: Exception) {
            try { findField(obj.javaClass, name)?.apply { isAccessible = true }?.get(obj) as? Number }
            catch (_: Exception) { null }
        }?.toLong()
    }

    private fun getStringProp(obj: Any, name: String): String? {
        val getter = "get${name.replaceFirstChar { it.uppercaseChar() }}"
        return try {
            obj.javaClass.getMethod(getter).invoke(obj)?.toString()
        } catch (_: Exception) {
            try { findField(obj.javaClass, name)?.apply { isAccessible = true }?.get(obj)?.toString() }
            catch (_: Exception) { null }
        }
    }

    private fun getBoolProp(obj: Any, name: String): Boolean? {
        val getter   = "get${name.replaceFirstChar { it.uppercaseChar() }}"
        val isGetter = "is${name.replaceFirstChar { it.uppercaseChar() }}"
        for (g in listOf(getter, isGetter)) {
            try { return obj.javaClass.getMethod(g).invoke(obj) as? Boolean } catch (_: Exception) {}
        }
        return try { findField(obj.javaClass, name)?.apply { isAccessible = true }?.get(obj) as? Boolean }
        catch (_: Exception) { null }
    }

    private fun findField(cls: Class<*>, name: String): java.lang.reflect.Field? {
        var c: Class<*>? = cls
        while (c != null && c != Any::class.java) {
            try { return c.getDeclaredField(name) } catch (_: NoSuchFieldException) {}
            c = c.superclass
        }
        return null
    }

    // --- NetworkHelper injection via Injekt ---
    // Called once per extension load. Injekt.addSingleton is idempotent — safe to call
    // repeatedly; later calls overwrite the prior registration with the same instance.

    private var networkHelperRegistered = false

    private fun logLoadFailure(name: String, e: Throwable) {
        val msg = generateSequence(e) { it.cause }
            .mapNotNull { it.message?.ifBlank { null } ?: it.javaClass.simpleName }
            .firstOrNull() ?: e.javaClass.simpleName
        Logger.w("ExtensionLoader", "Failed to load $name: $msg")
        var cause = e.cause
        while (cause != null) {
            Logger.w("ExtensionLoader", "  ↳ [${cause.javaClass.simpleName}] ${cause.message}")
            cause = cause.cause
        }
    }

    private fun injectNetworkHelper(classLoader: ClassLoader, context: Context) {
        if (networkHelperRegistered) return
        try {
            // Some extensions (e.g. Komga) inject Application to access SharedPreferences
            val app = context.applicationContext as? Application
            if (app != null) Injekt.addSingleton(app)
            Injekt.addSingleton(NetworkHelper(context))
            Injekt.addSingleton(JavaScriptEngine(context))
            Injekt.addSingleton(Json { ignoreUnknownKeys = true; explicitNulls = false })
            Injekt.addSingleton<ProtoBuf>(ProtoBuf)
            context.packageManager.getPackageInfo(context.packageName, 0).let {
                @Suppress("DEPRECATION")
                AppInfo.code = it.versionCode
                AppInfo.name = it.versionName ?: AppInfo.name
            }
            networkHelperRegistered = true
            Logger.i("ExtensionLoader", "Injekt: registered NetworkHelper + Application")
        } catch (e: Throwable) {
            Logger.w("ExtensionLoader", "Injekt: failed to register NetworkHelper: ${e.message}")
        }
    }
}
