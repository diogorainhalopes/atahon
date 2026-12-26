package com.atahon.extensionbridge

import eu.kanade.tachiyomi.network.HttpException
import expo.modules.kotlin.exception.CodedException

/** Carries a message that can be shown to the user as it is. */
class ExtensionException(message: String, cause: Throwable? = null) : CodedException(message, cause)

private val CLASS_NAME = Regex("""class "([^"]+)"""")

/**
 * Turns whatever an extension threw into a message a reader can act on. Extensions are separate
 * programs, so this must handle any [Throwable]: a missing class is an [Error], not an [Exception].
 */
fun readableError(e: Throwable): ExtensionException {
    if (e is ExtensionException) return e
    val chain = generateSequence(e) { it.cause.takeIf { cause -> cause !== it } }.take(10).toList()

    // A class that failed to initialize is a LinkageError too, but its cause says what went wrong.
    chain.firstOrNull {
        it is ClassNotFoundException || it is LinkageError && it !is ExceptionInInitializerError
    }?.let {
        // "Didn't find class "a.B" on path: ..." goes on to list files, and only the class matters.
        val missing = it.message?.let { text -> CLASS_NAME.find(text)?.groupValues?.get(1) ?: text.lineSequence().first() }
        return ExtensionException(
            "This extension does not work with this version of Atahon. " +
                "Update the extension and Atahon, and report it if it still fails. " +
                "(Missing: ${missing ?: it.javaClass.simpleName})",
            e,
        )
    }
    chain.firstNotNullOfOrNull { it as? HttpException }?.let {
        val hint = when (it.code) {
            403, 503 -> "The source refused the request. It may be blocking apps or your region."
            404 -> "The source no longer has this page."
            429 -> "The source is receiving too many requests. Wait a moment and try again."
            in 500..599 -> "The source is having problems. Try again later."
            else -> "The source returned an error."
        }
        return ExtensionException("$hint (HTTP ${it.code})", e)
    }
    // Wrappers such as RuntimeException(cause) repeat the class name of the cause; the cause says it better.
    val message = chain.lastOrNull { !it.message.isNullOrBlank() }?.message ?: e.javaClass.simpleName
    return ExtensionException(message, e)
}
