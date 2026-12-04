# JS bridge methods are looked up by reflection from the WebView.
-keepclassmembers class com.petdragon.app.AndroidBridge {
    @android.webkit.JavascriptInterface <methods>;
}
