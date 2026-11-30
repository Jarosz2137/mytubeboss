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

    Events("onState", "onRemote")

    // OTA is iOS-only for now.
    Function("otaInfo") { mapOf("current" to "", "bad" to "", "runtime" to "", "build" to "", "boots" to 0) }
    Function("otaSet") { _: String, _: String -> }
    Function("otaGood") { }
    AsyncFunction("setRate") { _: Double -> }
    Function("getLevels") { List(8) { 0.0 } }
    AsyncFunction("listen") { mapOf("status" to "unavailable") }
    AsyncFunction("stopListening") { }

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

    // Playback API mirrors iOS; Media3 + MediaSessionService come with the Android audio step.
    val notYet = "Android playback: coming with the Media3 step"
    AsyncFunction("load") { _: String, _: Map<String, Any?>? -> throw Exception(notYet) }
    AsyncFunction("play") { throw Exception(notYet) }
    AsyncFunction("pause") { throw Exception(notYet) }
    AsyncFunction("seek") { _: Double -> throw Exception(notYet) }
    AsyncFunction("stop") { }
    Function("getPosition") { mapOf("position" to 0.0, "duration" to 0.0, "playing" to 0.0) }
    AsyncFunction("setNowPlaying") { _: Map<String, Any?> -> }
  }
}
