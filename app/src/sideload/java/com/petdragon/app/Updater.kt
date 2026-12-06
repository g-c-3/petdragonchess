package com.petdragon.app

import android.app.PendingIntent
import android.content.Intent
import android.content.pm.PackageInstaller
import android.net.Uri
import android.os.Build
import android.provider.Settings
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import kotlin.concurrent.thread

/** In-app update (DECISIONS.md 22): read the latest release, download its APK, hand it to the system installer. */
class Updater(private val activity: MainActivity) {

    private class Release(val version: String, val url: String, val sha256: String, val size: Long)

    private class DamagedDownload : IOException()

    val version: String = readVersion()

    /** The page shows the Update card only when this is true. */
    val enabled = true

    @Volatile private var latest: Release? = null
    @Volatile private var busy = false

    init {
        active = this
    }

    /** Asks GitHub for the latest release; the result reaches the page through [emit]. */
    fun check() {
        if (busy) return
        busy = true
        emit("checking")
        thread(name = "update-check") {
            try {
                val conn = open(API, "application/vnd.github+json")
                try {
                    when (val code = conn.responseCode) {
                        200 -> readRelease(conn.inputStream.bufferedReader().use { it.readText() })
                        404 -> emit("none")
                        else -> emit("error", "message" to "GitHub answered $code")
                    }
                } finally {
                    conn.disconnect()
                }
            } catch (e: Exception) {
                emit("error", "message" to "No connection")
            } finally {
                busy = false
            }
        }
    }

    /** Downloads the release found by [check] and opens the system install screen. */
    fun install() {
        val rel = latest
        if (rel == null) {
            emit("error", "message" to "Check for an update first")
            return
        }
        if (busy) return
        if (!activity.packageManager.canRequestPackageInstalls()) {
            emit("permission")
            activity.runOnUiThread {
                runCatching {
                    activity.startActivity(
                        Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${activity.packageName}"))
                    )
                }
            }
            return
        }
        busy = true
        thread(name = "update-install") {
            try {
                stage(rel)
            } catch (e: DamagedDownload) {
                emit("error", "message" to "Download is damaged")
            } catch (e: Exception) {
                emit("error", "message" to "Download failed")
            } finally {
                busy = false
            }
        }
    }

    fun emit(state: String, vararg extra: Pair<String, Any>) {
        val json = JSONObject().put("state", state)
        extra.forEach { (k, v) -> json.put(k, v) }
        activity.runJs("window.pdUpdate&&window.pdUpdate($json)")
    }

    private fun readRelease(body: String) {
        val j = JSONObject(body)
        val tag = j.getString("tag_name").removePrefix("v")
        if (!VERSION.matches(tag)) {
            emit("error", "message" to "Unreadable release")
            return
        }
        if (!isNewer(tag, version)) {
            latest = null
            emit("uptodate")
            return
        }
        var url: String? = null
        var size = 0L
        val assets = j.getJSONArray("assets")
        for (i in 0 until assets.length()) {
            val a = assets.getJSONObject(i)
            if (a.getString("name") == "PetDragon-$tag.apk") {
                url = a.getString("browser_download_url")
                size = a.optLong("size")
                break
            }
        }
        val sha = SHA_LINE.find(j.optString("body"))?.groupValues?.get(1)
        if (url == null || !url.startsWith(ASSET_PREFIX) || sha == null) {
            emit("error", "message" to "Release is incomplete")
            return
        }
        latest = Release(tag, url, sha, size)
        emit("available", "current" to version, "latest" to tag)
    }

    private fun stage(rel: Release) {
        val installer = activity.packageManager.packageInstaller
        val id = installer.createSession(PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL))
        val session = installer.openSession(id)
        try {
            val md = MessageDigest.getInstance("SHA-256")
            val conn = open(rel.url, "application/octet-stream")
            try {
                if (conn.responseCode != 200) throw IOException("HTTP ${conn.responseCode}")
                val total = conn.contentLengthLong.takeIf { it > 0 } ?: rel.size
                conn.inputStream.use { input ->
                    session.openWrite("PetDragon.apk", 0, -1).use { out ->
                        val buf = ByteArray(64 * 1024)
                        var done = 0L
                        var last = -1
                        while (true) {
                            val n = input.read(buf)
                            if (n < 0) break
                            out.write(buf, 0, n)
                            md.update(buf, 0, n)
                            done += n
                            if (total > 0) {
                                val pct = minOf(100L, done * 100 / total).toInt()
                                if (pct != last) {
                                    last = pct
                                    emit("downloading", "percent" to pct)
                                }
                            }
                        }
                        session.fsync(out)
                    }
                }
            } finally {
                conn.disconnect()
            }
            val hex = md.digest().joinToString("") { "%02x".format(it) }
            if (!hex.equals(rel.sha256, ignoreCase = true)) throw DamagedDownload()

            // The status broadcast must come from a mutable PendingIntent (commit throws otherwise).
            val flags = PendingIntent.FLAG_UPDATE_CURRENT or
                (if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0)
            val pending = PendingIntent.getBroadcast(
                activity, id, Intent(activity, InstallStatusReceiver::class.java), flags
            )
            session.commit(pending.intentSender)
            emit("installing")
        } catch (e: Exception) {
            runCatching { session.abandon() }
            throw e
        } finally {
            runCatching { session.close() }
        }
    }

    private fun open(url: String, accept: String): HttpURLConnection =
        (URL(url).openConnection() as HttpURLConnection).apply {
            connectTimeout = 15_000
            readTimeout = 30_000
            setRequestProperty("User-Agent", "PetDragon/$version")
            setRequestProperty("Accept", accept)
        }

    @Suppress("DEPRECATION")
    private fun readVersion(): String =
        runCatching { activity.packageManager.getPackageInfo(activity.packageName, 0).versionName }
            .getOrNull() ?: "0.0.0"

    /** Number by number, never as text (DECISIONS.md 11). */
    private fun isNewer(a: String, b: String): Boolean {
        val x = a.split('.').map { it.toIntOrNull() ?: 0 }
        val y = b.split('.').map { it.toIntOrNull() ?: 0 }
        for (i in 0 until maxOf(x.size, y.size)) {
            val d = x.getOrElse(i) { 0 } - y.getOrElse(i) { 0 }
            if (d != 0) return d > 0
        }
        return false
    }

    companion object {
        const val API = "https://api.github.com/repos/g-c-3/petdragonchess/releases/latest"
        const val ASSET_PREFIX = "https://github.com/g-c-3/petdragonchess/releases/download/"
        private val VERSION = Regex("\\d+\\.\\d+\\.\\d+")
        private val SHA_LINE = Regex("APK SHA-256:\\s*([0-9a-fA-F]{64})")

        /** The updater of the running activity; the install receiver reports through it. */
        @Volatile var active: Updater? = null
    }
}
