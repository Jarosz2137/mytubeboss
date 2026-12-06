package expo.modules.dripaudio

import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer

// Car mode voice commands (the iOS VoiceSession / Boss MTBVoice): one bounded Polish recognition,
// ~6 s of listening, on request only. Main thread.
class VoiceSession(private val ctx: Context) {
  private var done: ((String, String?) -> Unit)? = null
  private var rec: SpeechRecognizer? = null
  private val main = Handler(Looper.getMainLooper())
  private val timeout = Runnable { finish("timeout") }

  fun listen(callback: (String, String?) -> Unit) {
    if (done != null) { callback("busy", null); return }
    if (!SpeechRecognizer.isRecognitionAvailable(ctx)) { callback("unavailable", null); return }
    done = callback
    val r = SpeechRecognizer.createSpeechRecognizer(ctx)
    rec = r
    r.setRecognitionListener(object : RecognitionListener {
      override fun onResults(results: Bundle?) {
        val phrase = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()
        if (phrase.isNullOrBlank()) finish("recognition-error") else finish("ok", phrase)
      }
      override fun onError(error: Int) {
        finish(when (error) {
          SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> "mic-denied"
          SpeechRecognizer.ERROR_NO_MATCH, SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> "timeout"
          else -> "recognition-error"
        })
      }
      override fun onReadyForSpeech(params: Bundle?) {}
      override fun onBeginningOfSpeech() {}
      override fun onRmsChanged(rmsdB: Float) {}
      override fun onBufferReceived(buffer: ByteArray?) {}
      override fun onEndOfSpeech() {}
      override fun onPartialResults(partialResults: Bundle?) {}
      override fun onEvent(eventType: Int, params: Bundle?) {}
    })
    val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
      .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
      .putExtra(RecognizerIntent.EXTRA_LANGUAGE, "pl-PL")
      .putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
      .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
    r.startListening(intent)
    main.postDelayed({ rec?.stopListening() }, 6000)
    main.postDelayed(timeout, 8000)
  }

  fun finish(status: String, phrase: String? = null) {
    val cb = done ?: return
    done = null
    main.removeCallbacks(timeout)
    try { rec?.destroy() } catch (_: Exception) {}
    rec = null
    cb(status, phrase)
  }
}
