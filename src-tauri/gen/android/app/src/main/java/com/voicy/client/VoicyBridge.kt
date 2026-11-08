package com.voicy.client

import android.content.Context
import android.webkit.JavascriptInterface
import android.webkit.WebView
import com.k2fsa.sherpa.onnx.*
import kotlinx.coroutines.*
import java.io.File
import java.io.FileOutputStream

class VoicyBridge(private val context: Context, private val webView: WebView) {
    private var recognizer: OfflineRecognizer? = null
    private val scope = CoroutineScope(Dispatchers.IO + SupervisorJob())
    private var isInitialized = false
    private var isLoading = false

    private fun copyAssetWithProgress(assetPath: String, outFile: File, progressStart: Int, progressEnd: Int) {
        if (outFile.exists() && outFile.length() > 0) {
            notifyProgress(progressEnd, "Loaded " + outFile.name)
            return
        }
        outFile.parentFile?.mkdirs()
        context.assets.open(assetPath).use { input ->
            val totalBytes = input.available().toLong()
            FileOutputStream(outFile).use { output ->
                val buffer = ByteArray(65536)
                var bytesCopied = 0L
                var read: Int
                while (input.read(buffer).also { read = it } >= 0) {
                    output.write(buffer, 0, read)
                    bytesCopied += read
                    if (totalBytes > 0) {
                        val pct = progressStart + ((bytesCopied.toFloat() / totalBytes) * (progressEnd - progressStart)).toInt()
                        notifyProgress(pct, "Extracting " + outFile.name)
                    }
                }
            }
        }
    }

    private fun notifyProgress(percent: Int, status: String) {
        val safeStatus = status.replace("'", "\\'")
        webView.post {
            webView.evaluateJavascript("window.onVoicyModelProgress && window.onVoicyModelProgress($percent, '$safeStatus')", null)
        }
    }

    @JavascriptInterface
    fun isModelLoaded(): Boolean {
        return isInitialized
    }

    @JavascriptInterface
    fun isModelLoading(): Boolean {
        return isLoading
    }

    @JavascriptInterface
    fun loadModel() {
        if (isInitialized || isLoading) return
        isLoading = true

        scope.launch {
            try {
                notifyProgress(5, "Preparing storage...")
                val modelsDir = File(context.filesDir, "models/sherpa-onnx")
                modelsDir.mkdirs()

                val encoderFile = File(modelsDir, "distil-small.en-encoder.int8.onnx")
                val decoderFile = File(modelsDir, "distil-small.en-decoder.int8.onnx")
                val tokensFile = File(modelsDir, "distil-small.en-tokens.txt")

                copyAssetWithProgress("models/sherpa-onnx/distil-small.en-tokens.txt", tokensFile, 5, 20)
                copyAssetWithProgress("models/sherpa-onnx/distil-small.en-encoder.int8.onnx", encoderFile, 20, 55)
                copyAssetWithProgress("models/sherpa-onnx/distil-small.en-decoder.int8.onnx", decoderFile, 55, 90)

                notifyProgress(92, "Initializing neural runtime...")

                val config = OfflineRecognizerConfig(
                    featConfig = FeatureConfig(sampleRate = 16000, featureDim = 80),
                    modelConfig = OfflineModelConfig(
                        whisper = OfflineWhisperModelConfig(
                            encoder = encoderFile.absolutePath,
                            decoder = decoderFile.absolutePath,
                            language = "en",
                            task = "transcribe"
                        ),
                        tokens = tokensFile.absolutePath,
                        numThreads = 4,
                        debug = false
                    )
                )

                // Pass null for assetManager since files are on filesystem, avoiding SIGABRT in AssetManager lookup
                recognizer = OfflineRecognizer(assetManager = null, config = config)
                isInitialized = true
                isLoading = false

                notifyProgress(100, "Model ready")
                webView.post {
                    webView.evaluateJavascript("window.onVoicyModelReady && window.onVoicyModelReady('sherpa-whisper')", null)
                }
            } catch (e: Throwable) {
                e.printStackTrace()
                isLoading = false
                val msg = e.message?.replace("'", "\\'") ?: "Init error"
                webView.post {
                    webView.evaluateJavascript("window.onVoicyModelError && window.onVoicyModelError('$msg')", null)
                }
            }
        }
    }

    @JavascriptInterface
    fun transcribeAudioBase64(base64Pcm: String, sampleRate: Int) {
        scope.launch {
            val rec = recognizer
            if (rec == null || !isInitialized) {
                webView.post {
                    webView.evaluateJavascript("window.onVoicyModelError && window.onVoicyModelError('Load the model first')", null)
                }
                return@launch
            }

            try {
                val bytes = android.util.Base64.decode(base64Pcm, android.util.Base64.DEFAULT)
                val floats = FloatArray(bytes.size / 2)
                val buffer = java.nio.ByteBuffer.wrap(bytes).order(java.nio.ByteOrder.LITTLE_ENDIAN)
                for (i in floats.indices) {
                    floats[i] = buffer.short.toFloat() / 32768.0f
                }

                val stream = rec.createStream()
                stream.acceptWaveform(floats, sampleRate)
                rec.decode(stream)
                val result = rec.getResult(stream)
                stream.release()

                val text = result.text.trim().replace("\\", "\\\\").replace("'", "\\'").replace("\n", " ")
                webView.post {
                    webView.evaluateJavascript("window.onVoicyTranscript && window.onVoicyTranscript('$text')", null)
                }
            } catch (e: Throwable) {
                e.printStackTrace()
                val msg = e.message?.replace("'", "\\'") ?: "Decode error"
                webView.post {
                    webView.evaluateJavascript("window.onVoicyModelError && window.onVoicyModelError('$msg')", null)
                }
            }
        }
    }
}
