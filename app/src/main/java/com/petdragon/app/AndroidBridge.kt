package com.petdragon.app

import android.animation.ValueAnimator
import android.content.ContentValues
import android.content.Intent
import android.net.Uri
import android.os.Environment
import android.provider.MediaStore
import android.util.Base64
import android.util.Log
import android.view.WindowManager
import android.widget.Toast
import androidx.core.content.FileProvider
import org.json.JSONObject
import java.io.File
import java.net.URLDecoder
import kotlin.concurrent.thread

/**
 * Native side of the page bridge (DECISIONS.md 25). The page posts one text message per call to
 * window.AndroidBridge.postMessage: operation name, then its fields separated by newlines. Text fields
 * are URI-encoded; a file's base64 payload is always the last field. Only the asset origin is served.
 */
class AndroidBridge(private val activity: MainActivity, private val host: String) {

    fun onMessage(data: String?, origin: Uri, isMainFrame: Boolean) {
        if (data == null || !isMainFrame || origin.scheme != "https" || origin.host != host) return
        if (data.length > MAX_MESSAGE) return
        val op = data.substringBefore('\n')
        when (op) {
            "saveFile" -> fields(data, 4)?.let { f -> thread { saveFile(dec(f[1]), dec(f[2]), f[3]) } }
            "shareFile" -> fields(data, 5)?.let { f -> thread { shareFile(dec(f[1]), dec(f[2]), dec(f[3]), f[4]) } }
            "shareText" -> fields(data, 3)?.let { f -> shareText(dec(f[1]), dec(f[2])) }
            "keepScreenOn" -> fields(data, 2)?.let { f -> keepScreenOn(f[1] == "1") }
            "version" -> activity.runJs("window.pdStill=" + !ValueAnimator.areAnimatorsEnabled() + ";window.pdVersion&&window.pdVersion(" + JSONObject.quote(activity.updater.version) + "," + activity.updater.enabled + ")")
            "checkUpdate" -> activity.updater.check()
            "installUpdate" -> activity.updater.install()
            "importFile" -> activity.pickBackup()
        }
    }

    private fun fields(data: String, count: Int): List<String>? =
        data.split('\n', limit = count).takeIf { it.size == count }

    private fun dec(s: String): String = URLDecoder.decode(s.replace("+", "%2B"), "UTF-8")

    private fun saveFile(name: String, mime: String, base64: String) {
        try {
            val bytes = Base64.decode(base64, Base64.DEFAULT)
            val isImage = mime.startsWith("image/")
            val collection = if (isImage) {
                MediaStore.Images.Media.EXTERNAL_CONTENT_URI
            } else {
                MediaStore.Downloads.EXTERNAL_CONTENT_URI
            }
            val folder = if (isImage) Environment.DIRECTORY_PICTURES else Environment.DIRECTORY_DOWNLOADS
            val values = ContentValues().apply {
                put(MediaStore.MediaColumns.DISPLAY_NAME, name)
                put(MediaStore.MediaColumns.MIME_TYPE, mime)
                put(MediaStore.MediaColumns.RELATIVE_PATH, "$folder/PetDragon")
                put(MediaStore.MediaColumns.IS_PENDING, 1)
            }
            val resolver = activity.contentResolver
            val uri = resolver.insert(collection, values) ?: throw IllegalStateException("insert failed")
            resolver.openOutputStream(uri)?.use { it.write(bytes) }
            values.clear()
            values.put(MediaStore.MediaColumns.IS_PENDING, 0)
            resolver.update(uri, values, null, null)
            toast("Saved to $folder/PetDragon")
        } catch (e: Exception) {
            Log.e("PetDragon", "saveFile failed", e)
            toast("Couldn't save file")
        }
    }

    private fun shareFile(name: String, mime: String, text: String, base64: String) {
        try {
            val bytes = Base64.decode(base64, Base64.DEFAULT)
            val dir = File(activity.cacheDir, "shared").apply { mkdirs() }
            val safeName = name.replace(Regex("[^A-Za-z0-9._-]"), "_").ifEmpty { "share" }
            val file = File(dir, safeName).apply { writeBytes(bytes) }
            val uri = FileProvider.getUriForFile(activity, "${activity.packageName}.fileprovider", file)
            val send = Intent(Intent.ACTION_SEND).apply {
                type = mime
                putExtra(Intent.EXTRA_STREAM, uri)
                if (text.isNotEmpty()) putExtra(Intent.EXTRA_TEXT, text)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            activity.runOnUiThread { activity.startActivity(Intent.createChooser(send, null)) }
        } catch (e: Exception) {
            Log.e("PetDragon", "shareFile failed", e)
            toast("Couldn't share file")
        }
    }

    private fun shareText(title: String, text: String) {
        val send = Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"
            if (title.isNotEmpty()) putExtra(Intent.EXTRA_SUBJECT, title)
            putExtra(Intent.EXTRA_TEXT, text)
        }
        activity.runOnUiThread { activity.startActivity(Intent.createChooser(send, null)) }
    }

    private fun keepScreenOn(on: Boolean) {
        activity.runOnUiThread {
            if (on) activity.window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            else activity.window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        }
    }

    private fun toast(msg: String) {
        activity.runOnUiThread { Toast.makeText(activity, msg, Toast.LENGTH_SHORT).show() }
    }

    private companion object {
        const val MAX_MESSAGE = 64 * 1024 * 1024
    }
}
