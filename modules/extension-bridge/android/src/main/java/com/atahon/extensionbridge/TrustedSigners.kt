package com.atahon.extensionbridge

import android.content.Context
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.os.Build
import java.security.MessageDigest

/**
 * Who may run code in Atahon. A signer is the SHA-256 of the certificate that signed an extension,
 * which is also what repositories publish as their `signingKey`.
 */
object TrustedSigners {

    @Suppress("DEPRECATION")
    val PACKAGE_FLAGS: Int =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) PackageManager.GET_SIGNING_CERTIFICATES
        else PackageManager.GET_SIGNATURES

    private fun store(context: Context) = context.getSharedPreferences("trusted_signers", Context.MODE_PRIVATE)

    /** Name by signer. */
    fun all(context: Context): Map<String, String> = store(context).all.mapValues { it.value.toString() }

    fun isTrusted(context: Context, signer: String): Boolean = store(context).contains(signer)

    /** Written before this returns, so a trusted extension is not off again after a crash. */
    fun trust(context: Context, signer: String, name: String) {
        store(context).edit().putString(signer, name).commit()
    }

    fun revoke(context: Context, signer: String) {
        store(context).edit().remove(signer).commit()
    }

    /** Needs a package read with [PACKAGE_FLAGS]. Android has checked the file against the certificate by then. */
    @Suppress("DEPRECATION")
    fun signerOf(pkgInfo: PackageInfo): String {
        val certificates =
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) pkgInfo.signingInfo?.apkContentsSigners else pkgInfo.signatures
        if (certificates.isNullOrEmpty()) throw ExtensionException("This extension is not signed, so it cannot be checked.")
        return certificates.map { sha256(it.toByteArray()) }.sorted().joinToString(",")
    }

    /**
     * Refuses a download from someone other than the repository says ([published]), or than the
     * version it replaces ([installed]). Null means there is nothing to compare with.
     */
    fun requireExpected(signer: String, published: String?, installed: String?) {
        if (published != null && signer != normalize(published)) {
            throw ExtensionException(
                "This download does not come from the people behind the repository, so it was not installed.",
            )
        }
        if (installed != null && signer != installed) {
            throw ExtensionException(
                "This update was made by someone other than the version you have, so it was not installed. " +
                    "If you expected this, uninstall the extension and install it again.",
            )
        }
    }

    /**
     * Whether the user has to agree before this signer's extension is installed. [expected] is who
     * signed it on another device: it can only add a question, never answer one.
     */
    fun mustAsk(signer: String, trusted: Boolean, expected: String?): Boolean =
        !trusted || (expected != null && signer != expected)

    /** Some tools write fingerprints in capitals, with colons. */
    private fun normalize(fingerprint: String) = fingerprint.filter { it.isLetterOrDigit() }.lowercase()

    private fun sha256(bytes: ByteArray): String =
        MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }
}
