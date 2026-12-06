package com.petdragon.app

/** Play build (DECISIONS.md 34): no in-app update, no network. Keeps the bridge and activity code identical. */
class Updater(private val activity: MainActivity) {

    val version: String = readVersion()

    /** The page hides the Update card when this is false. */
    val enabled = false

    fun check() {}

    fun install() {}

    @Suppress("DEPRECATION")
    private fun readVersion(): String =
        runCatching { activity.packageManager.getPackageInfo(activity.packageName, 0).versionName }
            .getOrNull() ?: "0.0.0"

    companion object {
        @Volatile var active: Updater? = null
    }
}
