package com.atahon.extensionbridge

import android.util.Log

/**
 * A release writes only warnings and errors, without the addresses of what is read: its log can end
 * up in a bug report.
 */
object Logger {
    private const val TAG = "Atahon"

    // Android cuts off a longer entry.
    private const val MAX_ENTRY = 3500

    private val ADDRESS = Regex("""(https?://[^\s/?#"'<>)]+)[^\s"'<>)]*""", RegexOption.IGNORE_CASE)

    fun v(module: String, msg: String) = whileDeveloping(Log.VERBOSE, module, msg)
    fun d(module: String, msg: String) = whileDeveloping(Log.DEBUG, module, msg)
    fun i(module: String, msg: String) = whileDeveloping(Log.INFO, module, msg)
    fun w(module: String, msg: String, tr: Throwable? = null) = write(Log.WARN, module, msg, tr)
    fun e(module: String, msg: String, tr: Throwable? = null) = write(Log.ERROR, module, msg, tr)

    private fun whileDeveloping(level: Int, module: String, msg: String) {
        if (BuildConfig.DEBUG) write(level, module, msg, null)
    }

    private fun write(level: Int, module: String, msg: String, tr: Throwable?) {
        val text = listOfNotNull("[$module] $msg", tr?.stackTraceToString()).joinToString("\n")
        val shown = if (BuildConfig.DEBUG) text else withoutAddresses(text)
        shown.chunked(MAX_ENTRY).forEach { Log.println(level, TAG, it) }
    }

    /** The host stays, because it says which site had the problem. */
    internal fun withoutAddresses(text: String): String = ADDRESS.replace(text, "$1/…")
}
