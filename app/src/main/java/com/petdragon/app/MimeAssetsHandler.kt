package com.petdragon.app

import android.content.Context
import android.webkit.WebResourceResponse
import androidx.webkit.WebViewAssetLoader
import java.io.IOException

/**
 * Serves files from the app's assets/ folder with correct MIME types.
 * The stock AssetsPathHandler doesn't know ".wasm" (needed for streaming
 * compile) or reliably return "text/javascript" for ES modules.
 *
 * Every answer also carries the two headers that make the page cross-origin isolated
 * (DECISIONS.md 80). The Nightwing engine runs several threads and needs that; the
 * headers only tighten the page (nothing from another origin may load into it), and
 * the app loads nothing from another origin.
 */
class MimeAssetsHandler(private val context: Context) : WebViewAssetLoader.PathHandler {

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
        return WebResourceResponse(mime, encoding, stream).apply { responseHeaders = ISOLATION_HEADERS }
    }

    private companion object {
        val ISOLATION_HEADERS = mapOf(
            "Cross-Origin-Opener-Policy" to "same-origin",
            "Cross-Origin-Embedder-Policy" to "require-corp",
            "Cross-Origin-Resource-Policy" to "same-origin",
        )
    }
}
