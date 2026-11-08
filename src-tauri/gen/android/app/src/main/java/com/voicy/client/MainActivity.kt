package com.voicy.client

import android.os.Bundle
import android.webkit.WebView
import androidx.activity.enableEdgeToEdge

class MainActivity : TauriActivity() {
  private var voicyBridge: VoicyBridge? = null

  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
  }

  override fun onWebViewCreate(webView: WebView) {
    super.onWebViewCreate(webView)
    voicyBridge = VoicyBridge(this, webView)
    webView.addJavascriptInterface(voicyBridge!!, "AndroidVoicy")
  }
}
