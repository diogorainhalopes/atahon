package com.atahon.extensionbridge

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.DocumentsContract
import expo.modules.kotlin.activityresult.AppContextActivityResultContract
import java.io.File
import java.io.Serializable

data class SaveRequest(val name: String, val mimeType: String) : Serializable

/** Android's own screen for choosing a folder and a name. Needs no permission. Null when it was closed. */
class SaveFileContract : AppContextActivityResultContract<SaveRequest, Uri?> {
    override fun createIntent(context: Context, input: SaveRequest): Intent =
        Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType(input.mimeType)
            .putExtra(Intent.EXTRA_TITLE, input.name)

    override fun parseResult(input: SaveRequest, resultCode: Int, intent: Intent?): Uri? =
        intent?.data.takeIf { resultCode == Activity.RESULT_OK }
}

/** Fills the new file. If that fails, no half of it stays behind. */
fun copyTo(context: Context, source: File, target: Uri) {
    val resolver = context.contentResolver
    try {
        val out = resolver.openOutputStream(target, "wt") ?: throw ExtensionException("The file could not be written there.")
        out.use { source.inputStream().use { input -> input.copyTo(it) } }
    } catch (e: Exception) {
        runCatching { DocumentsContract.deleteDocument(resolver, target) }
        throw e
    }
}
