package com.voicy.client

import android.content.Context
import android.speech.tts.TextToSpeech
import android.webkit.JavascriptInterface
import android.webkit.WebView
import com.k2fsa.sherpa.onnx.*
import kotlinx.coroutines.*
import java.io.File
import java.io.FileOutputStream
import java.util.Locale

class VoicyBridge(private val context: Context, private val webView: WebView) {
    private var recognizer: OfflineRecognizer? = null
    private val scope = CoroutineScope(Dispatchers.IO + SupervisorJob())
    private var isInitialized = false
    private var isLoading = false
    private var tts: TextToSpeech? = null
    private var isTtsReady = false

    init {
        tts = TextToSpeech(context) { status ->
            if (status == TextToSpeech.SUCCESS) {
                tts?.language = Locale.US
                isTtsReady = true
            }
        }
    }

    private fun copyAssetWithProgress(assetPath: String, outFile: File, expectedBytes: Long, progressStart: Int, progressEnd: Int) {
        if (outFile.exists() && outFile.length() >= expectedBytes && expectedBytes > 0) {
            notifyProgress(progressEnd, "Ready " + outFile.name)
            return
        }
        outFile.parentFile?.mkdirs()
        context.assets.open(assetPath).use { input ->
            FileOutputStream(outFile).use { output ->
                val buffer = ByteArray(65536)
                var bytesCopied = 0L
                var read: Int
                var lastReportedPct = -1
                while (input.read(buffer).also { read = it } >= 0) {
                    output.write(buffer, 0, read)
                    bytesCopied += read
                    if (expectedBytes > 0) {
                        val pct = progressStart + ((bytesCopied.toFloat() / expectedBytes) * (progressEnd - progressStart)).toInt()
                        if (pct != lastReportedPct) {
                            lastReportedPct = pct
                            notifyProgress(pct, "Loading " + outFile.name)
                        }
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
                notifyProgress(2, "Preparing on-device storage...")
                val modelsDir = File(context.filesDir, "models/sherpa-onnx")
                modelsDir.mkdirs()

                val encoderFile = File(modelsDir, "distil-small.en-encoder.int8.onnx")
                val decoderFile = File(modelsDir, "distil-small.en-decoder.int8.onnx")
                val tokensFile = File(modelsDir, "distil-small.en-tokens.txt")

                // Total sizes: tokens ~0.8MB, encoder ~103MB, decoder ~195MB
                copyAssetWithProgress("models/sherpa-onnx/distil-small.en-tokens.txt", tokensFile, 835554L, 2, 8)
                copyAssetWithProgress("models/sherpa-onnx/distil-small.en-encoder.int8.onnx", encoderFile, 102961431L, 8, 42)
                copyAssetWithProgress("models/sherpa-onnx/distil-small.en-decoder.int8.onnx", decoderFile, 195079097L, 42, 92)

                notifyProgress(95, "Initializing neural engine...")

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
    fun speak(text: String, voiceName: String, rate: Float, pitch: Float) {
        if (!isTtsReady || text.isBlank()) return
        tts?.setSpeechRate(rate)
        tts?.setPitch(pitch)
        val selectedVoice = tts?.voices?.find { it.name.contains(voiceName, ignoreCase = true) }
        if (selectedVoice != null) {
            tts?.voice = selectedVoice
        }
        tts?.speak(text, TextToSpeech.QUEUE_FLUSH, null, "voicy_utterance")
    }

    @JavascriptInterface
    fun stopSpeak() {
        tts?.stop()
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
