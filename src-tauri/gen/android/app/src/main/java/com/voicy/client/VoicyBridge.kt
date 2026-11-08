package com.voicy.client

import android.content.Context
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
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
        initTts()
    }

    private fun initTts() {
        try {
            tts = TextToSpeech(context.applicationContext) { status ->
                if (status == TextToSpeech.SUCCESS) {
                    val langResult = tts?.setLanguage(Locale.US)
                    if (langResult == TextToSpeech.LANG_MISSING_DATA || langResult == TextToSpeech.LANG_NOT_SUPPORTED) {
                        tts?.setLanguage(Locale.getDefault())
                    }
                    tts?.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
                        override fun onStart(utteranceId: String?) {
                            webView.post {
                                webView.evaluateJavascript("window.onVoicyTtsStart && window.onVoicyTtsStart()", null)
                            }
                        }

                        override fun onDone(utteranceId: String?) {
                            webView.post {
                                webView.evaluateJavascript("window.onVoicyTtsEnd && window.onVoicyTtsEnd()", null)
                            }
                        }

                        override fun onError(utteranceId: String?) {
                            webView.post {
                                webView.evaluateJavascript("window.onVoicyTtsEnd && window.onVoicyTtsEnd()", null)
                            }
                        }
                    })
                    isTtsReady = true
                }
            }
        } catch (e: Throwable) {
            e.printStackTrace()
        }
    }

    private suspend fun copyAssetWithProgress(assetPath: String, outFile: File, expectedBytes: Long, progressStart: Int, progressEnd: Int) {
        if (outFile.exists() && outFile.length() >= expectedBytes && expectedBytes > 0) {
            notifyProgress(progressEnd, "Loaded " + outFile.name)
            delay(80)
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
                            notifyProgress(pct, "Extracting " + outFile.name)
                        }
                    }
                }
            }
        }
        notifyProgress(progressEnd, "Extracted " + outFile.name)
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
                copyAssetWithProgress("models/sherpa-onnx/distil-small.en-tokens.txt", tokensFile, 835554L, 2, 10)
                copyAssetWithProgress("models/sherpa-onnx/distil-small.en-encoder.int8.onnx", encoderFile, 102961431L, 10, 48)
                copyAssetWithProgress("models/sherpa-onnx/distil-small.en-decoder.int8.onnx", decoderFile, 195079097L, 48, 88)

                notifyProgress(90, "Loading neural weights into memory...")
                delay(120)
                notifyProgress(95, "Initializing Sherpa Whisper engine...")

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
        if (text.isBlank()) return
        webView.post {
            try {
                if (!isTtsReady || tts == null) {
                    initTts()
                }
                tts?.let { engine ->
                    engine.setSpeechRate(rate.coerceIn(0.5f, 2.0f))
                    engine.setPitch(pitch.coerceIn(0.5f, 2.0f))
                    if (voiceName.isNotBlank() && engine.voices != null) {
                        val voice = engine.voices.find { it.name.contains(voiceName, ignoreCase = true) }
                        if (voice != null) {
                            engine.voice = voice
                        }
                    }
                    val utteranceId = "voicy_${System.currentTimeMillis()}"
                    val result = engine.speak(text, TextToSpeech.QUEUE_FLUSH, null, utteranceId)
                    if (result != TextToSpeech.SUCCESS) {
                        webView.evaluateJavascript("window.onVoicyTtsEnd && window.onVoicyTtsEnd()", null)
                    }
                }
            } catch (e: Throwable) {
                e.printStackTrace()
                webView.evaluateJavascript("window.onVoicyTtsEnd && window.onVoicyTtsEnd()", null)
            }
        }
    }

    @JavascriptInterface
    fun stopSpeak() {
        webView.post {
            try {
                tts?.stop()
                webView.evaluateJavascript("window.onVoicyTtsEnd && window.onVoicyTtsEnd()", null)
            } catch (e: Throwable) {
                e.printStackTrace()
            }
        }
    }

    @JavascriptInterface
    fun transcribeAudioBase64(base64Pcm: String, sampleRate: Int) {
        scope.launch {
            try {
                val currentRecognizer = recognizer
                if (currentRecognizer == null) {
                    webView.post {
                        webView.evaluateJavascript("window.onVoicyModelError && window.onVoicyModelError('Model not loaded yet')", null)
                    }
                    return@launch
                }

                val pcmBytes = android.util.Base64.decode(base64Pcm, android.util.Base64.DEFAULT)
                val sampleCount = pcmBytes.size / 2
                val floatSamples = FloatArray(sampleCount)
                for (i in 0 until sampleCount) {
                    val low = pcmBytes[i * 2].toInt() and 0xFF
                    val high = pcmBytes[i * 2 + 1].toInt()
                    val sample16 = (high shl 8) or low
                    floatSamples[i] = sample16.toFloat() / 32768.0f
                }

                val stream = currentRecognizer.createStream()
                stream.acceptWaveform(floatSamples, sampleRate)
                currentRecognizer.decode(stream)
                val result = currentRecognizer.getResult(stream)
                stream.release()

                val text = result.text.trim()
                val safeText = text.replace("\\", "\\\\").replace("'", "\\'").replace("\n", " ")

                webView.post {
                    webView.evaluateJavascript("window.onVoicyTranscript && window.onVoicyTranscript('$safeText')", null)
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
