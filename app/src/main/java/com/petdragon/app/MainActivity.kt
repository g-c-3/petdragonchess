package com.petdragon.app

import android.annotation.SuppressLint
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.graphics.Color
import android.os.Bundle
import android.view.View
import android.view.ViewGroup
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.webkit.WebViewAssetLoader
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import kotlin.concurrent.thread

class MainActivity : ComponentActivity() {

    private var webView: WebView? = null

    val updater by lazy { Updater(this) }

    fun runJs(js: String) {
        runOnUiThread { webView?.evaluateJavascript(js, null) }
    }

    // Import: the person picks one file in the system picker; only its text is handed to the page.
    private val picker = registerForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) thread {
            val text = runCatching {
                contentResolver.openInputStream(uri)?.use { input ->
                    val out = ByteArrayOutputStream()
                    val part = ByteArray(65536)
                    while (true) {
                        val n = input.read(part)
                        if (n < 0) break
                        out.write(part, 0, n)
                        check(out.size() <= MAX_BACKUP)
                    }
                    out.toString("UTF-8")
                }
            }.getOrNull()
            val arg = if (text == null) "null" else JSONObject.quote(text)
            runJs("window.pdBackup&&window.pdBackup.received($arg)")
        }
    }

    fun pickBackup() {
        runOnUiThread {
            runCatching { picker.launch(arrayOf("*/*")) }
                .onFailure { runJs("window.pdBackup&&window.pdBackup.received(null)") }
        }
    }

    // Everything is served from this virtual https origin, so ES-module import(),
    // WebAssembly streaming and Blob workers behave exactly as on a real website.
    private val host = "appassets.androidplatform.net"
    private val startUrl = "https://$host/assets/index.html"

    // Back is the page's to handle (window.pdBack); when it answers "leave" the app goes to the
    // background with its screen kept, instead of closing (DECISIONS.md 88, 89).
    private val backCallback = object : OnBackPressedCallback(true) {
        override fun handleOnBackPressed() {
            val view = webView
            if (view == null) {
                moveTaskToBack(true)
                return
            }
            view.evaluateJavascript("window.pdBack ? window.pdBack() : 'leave'") { answer ->
                if (answer == "\"leave\"") moveTaskToBack(true)
            }
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        val bg = Color.parseColor("#1A1A2E")
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.dark(Color.TRANSPARENT),
            navigationBarStyle = SystemBarStyle.dark(Color.TRANSPARENT)
        )
        super.onCreate(savedInstanceState)

        val root = FrameLayout(this).apply { setBackgroundColor(bg) }
        setContentView(root)
        ViewCompat.setOnApplyWindowInsetsListener(root) { v, insets ->
            val bars = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()
            )
            val ime = insets.getInsets(WindowInsetsCompat.Type.ime())
            v.setPadding(bars.left, bars.top, bars.right, maxOf(bars.bottom, ime.bottom))
            WindowInsetsCompat.CONSUMED
        }

        createWebView(bg).also {
            webView = it
            root.addView(it, ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
            it.loadUrl(startUrl)
        }
        onBackPressedDispatcher.addCallback(this, backCallback)
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun createWebView(bg: Int): WebView {
        val debuggable = (applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE) != 0
        WebView.setWebContentsDebuggingEnabled(debuggable)

        val assetFiles = MimeAssetsHandler(this)
        val loader = WebViewAssetLoader.Builder()
            .setDomain(host)
            .addPathHandler("/assets/", assetFiles)
            .build()

        return WebView(this).apply {
            setBackgroundColor(bg)
            overScrollMode = View.OVER_SCROLL_NEVER
            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true          // localStorage (console dashboard prefs)
                allowFileAccess = false
                allowContentAccess = false
                mediaPlaybackRequiresUserGesture = false
                setSupportZoom(false)
                builtInZoomControls = false
                textZoom = 100                    // keep layout identical regardless of system font size
                cacheMode = WebSettings.LOAD_DEFAULT
            }
            assetFiles.isolate = allowSharedMemory(this)
            // The page bridge is served to the asset origin only (DECISIONS.md 25).
            if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
                val bridge = AndroidBridge(this@MainActivity, host)
                WebViewCompat.addWebMessageListener(
                    this, "AndroidBridge", setOf("https://$host"),
                    WebViewCompat.WebMessageListener { _, message, origin, isMainFrame, _ ->
                        bridge.onMessage(message.data, origin, isMainFrame)
                    }
                )
            }

            webViewClient = object : WebViewClient() {
                override fun shouldInterceptRequest(
                    view: WebView, request: WebResourceRequest
                ): WebResourceResponse? = loader.shouldInterceptRequest(request.url)

                override fun shouldOverrideUrlLoading(
                    view: WebView, request: WebResourceRequest
                ): Boolean {
                    if (request.url.host == host) return false
                    runCatching { startActivity(Intent(Intent.ACTION_VIEW, request.url)) }
                    return true
                }

                override fun onRenderProcessGone(
                    view: WebView, detail: RenderProcessGoneDetail
                ): Boolean {
                    // Renderer died (e.g. low memory): rebuild the view instead of crashing.
                    recreate()
                    return true
                }
            }
        }
    }

    // Shared memory for the app's own origin only, where the installed WebView offers the switch
    // (DECISIONS.md 87). True when it was set; the pages then ask for isolation by response header.
    private fun allowSharedMemory(view: WebView): Boolean {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE) ||
            !WebViewFeature.isFeatureSupported(WebViewFeature.CROSS_ORIGIN_ISOLATED_ALLOWLIST)
        ) return false
        return runCatching {
            WebViewCompat.getProfile(view).setCrossOriginIsolatedAllowlist(setOf("https://$host"))
        }.isSuccess
    }

    private companion object {
        const val MAX_BACKUP = 8 * 1024 * 1024
    }

    override fun onResume() { super.onResume(); webView?.onResume() }
    override fun onPause() { webView?.onPause(); super.onPause() }

    override fun onDestroy() {
        Updater.active = null
        webView?.apply {
            (parent as? ViewGroup)?.removeView(this)
            destroy()
        }
        webView = null
        super.onDestroy()
    }
}
