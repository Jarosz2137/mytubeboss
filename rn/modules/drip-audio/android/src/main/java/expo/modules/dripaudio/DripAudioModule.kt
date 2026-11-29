package expo.modules.dripaudio

import android.media.AudioManager
import android.content.Context
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

// Dripring native audio engine (Android).
// Step 1 of docs/NATIVE-PLAN.md: the module exists and loads. Playback (Media3 + MediaSessionService,
// EQ, Automix) arrives with the Android audio step.
class DripAudioModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("DripAudio")

    Events("onState")

    Function("info") {
      val am = appContext.reactContext?.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
      val rate = am?.getProperty(AudioManager.PROPERTY_OUTPUT_SAMPLE_RATE)?.toDoubleOrNull() ?: 0.0
      mapOf(
        "engine" to "Media3",
        "platform" to "android",
        "moduleVersion" to 1,
        "sampleRate" to rate
      )
    }

    AsyncFunction("prepareSession") {
      sendEvent("onState", mapOf("state" to "sessionReady"))
      true
    }
  }
}
