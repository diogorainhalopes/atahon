package com.atahon.extensionbridge

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import java.util.concurrent.ConcurrentHashMap

/**
 * In-memory, thread-safe registry of all loaded extension APKs and their sources.
 * Filled once per process by [ensureLoaded], and updated when extensions are
 * installed/uninstalled at runtime.
 */
object ExtensionRegistry {

    private val extensionsByPkg = ConcurrentHashMap<String, ExtensionLoader.LoadedExtension>()
    private val sourcesById = ConcurrentHashMap<Long, ExtensionLoader.LoadedSource>()

    private val loading = Mutex()

    @Volatile
    private var loaded = false

    /**
     * Loads every installed extension the first time, and waits for that to finish. The app is
     * already on screen by then, so whatever needs an extension has to call this first.
     */
    suspend fun ensureLoaded(context: Context) {
        if (loaded) return
        loading.withLock {
            if (loaded) return
            // Not on the queue that Expo modules share: files and settings would wait too.
            withContext(Dispatchers.IO) {
                // A private extension wins over the same one installed on the system.
                val extensions = (ExtensionLoader.loadAllFromDir(context) + ExtensionLoader.loadAllInstalledExtensions(context))
                    .distinctBy { it.pkgName }
                extensions.forEach(::register)
                Logger.i("ExtensionRegistry", "Loaded ${extensions.size} extension(s)")
            }
            loaded = true
        }
    }

    fun register(ext: ExtensionLoader.LoadedExtension) {
        extensionsByPkg[ext.pkgName] = ext
    
        Logger.i("ExtensionRegistry", "Registering extension ${ext.name} (${ext.pkgName})")
    
        for (source in ext.sources) {
            sourcesById[source.id] = source
            Logger.i("ExtensionRegistry", "Registered source ${source.name} id=${source.id} lang=${source.lang}")
        }
    }

    /** After trust in [signer] was given or taken away: loads its extensions again, with or without their code. */
    fun reload(context: Context, signer: String) {
        for (ext in extensionsByPkg.values.filter { it.signer == signer }) {
            val file = ext.file
            unregister(ext.pkgName)
            ExtensionLoader.loadFromFile(context, file)
                .onSuccess(::register)
                .onFailure { Logger.w("ExtensionRegistry", "Could not load ${ext.pkgName} again", it) }
        }
    }

    fun unregister(pkgName: String) {
        val ext = extensionsByPkg.remove(pkgName) ?: return
        for (source in ext.sources) {
            sourcesById.remove(source.id)
        }
        Logger.i("ExtensionRegistry", "Unregistered extension ${ext.name} (${ext.pkgName})")
    }

    fun getSource(sourceId: Long): ExtensionLoader.LoadedSource? = sourcesById[sourceId]

    fun getExtension(pkgName: String): ExtensionLoader.LoadedExtension? = extensionsByPkg[pkgName]

    fun getAllExtensions(): Collection<ExtensionLoader.LoadedExtension> = extensionsByPkg.values
}
