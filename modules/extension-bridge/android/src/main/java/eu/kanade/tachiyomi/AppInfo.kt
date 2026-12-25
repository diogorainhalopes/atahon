package eu.kanade.tachiyomi

/** App version, as extensions read it, mostly to build a User-Agent. */
object AppInfo {

    internal var code = 1
    internal var name = "1.0.0"

    fun getVersionCode(): Int = code

    fun getVersionName(): String = name
}
