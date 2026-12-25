package com.petdragon.app

import android.content.Context
import android.webkit.WebResourceResponse
import androidx.webkit.WebViewAssetLoader
import java.io.IOException

/**
 * Serves files from the app's assets/ folder with correct MIME types.
 * The stock AssetsPathHandler doesn't know ".wasm" (needed for streaming
 * compile) or reliably return "text/javascript" for ES modules.
 */
class MimeAssetsHandler(private val context: Context) : WebViewAssetLoader.PathHandler {

    /** Set once the WebView has allowed shared memory for this origin (DECISIONS.md 87). */
    @Volatile
    var isolate = false

    override fun handle(path: String): WebResourceResponse? {
        val clean = path.trimStart('/').ifEmpty { "index.html" }
        if (clean.contains("..")) return null
        val stream = try {
            context.assets.open(clean)
        } catch (e: IOException) {
            return null
        }
        val ext = clean.substringAfterLast('.', "").lowercase()
        val mime = when (ext) {
            "html", "htm" -> "text/html"
            "js", "mjs" -> "text/javascript"
            "css" -> "text/css"
            "json" -> "application/json"
            "wasm" -> "application/wasm"
            "woff2" -> "font/woff2"
            "woff" -> "font/woff"
            "png" -> "image/png"
            "jpg", "jpeg" -> "image/jpeg"
            "svg" -> "image/svg+xml"
            "txt" -> "text/plain"
            else -> "application/octet-stream"
        }
        val encoding = if (mime.startsWith("text/") || mime == "application/json") "utf-8" else null
        val response = WebResourceResponse(mime, encoding, stream)
        if (isolate) response.responseHeaders = mapOf("Document-Isolation-Policy" to "isolate-and-require-corp")
        return response
    }
}
