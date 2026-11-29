import ExpoModulesCore
import AVFoundation

// Dripring native audio engine (iOS).
// Step 1 of docs/NATIVE-PLAN.md: the module exists and loads. Playback (AVAudioEngine,
// EQ, Automix, lock screen) arrives in step 3.
public class DripAudioModule: Module {
  public func definition() -> ModuleDefinition {
    Name("DripAudio")

    Events("onState")

    // Lets the JS side confirm the native engine is linked into the build.
    Function("info") { () -> [String: Any] in
      return [
        "engine": "AVAudioEngine",
        "platform": "ios",
        "moduleVersion": 1,
        "sampleRate": AVAudioSession.sharedInstance().sampleRate
      ]
    }

    // Background-capable playback session; real playback comes in step 3.
    AsyncFunction("prepareSession") { () -> Bool in
      let session = AVAudioSession.sharedInstance()
      try session.setCategory(.playback, mode: .default)
      try session.setActive(true)
      self.sendEvent("onState", ["state": "sessionReady"])
      return true
    }
  }
}
