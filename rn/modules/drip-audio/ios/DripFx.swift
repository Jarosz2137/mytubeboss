import AVFoundation
import CoreHaptics
import QuartzCore

/// One playing track ("a turntable"): player -> varispeed (speed and key together, like a record) ->
/// time-pitch (speed with the key kept) -> bass cut (for mixing) -> its own volume. Two exist during a crossfade.
final class Deck {
  let node = AVAudioPlayerNode()
  let vari = AVAudioUnitVarispeed()
  let pitch = AVAudioUnitTimePitch()
  let low = AVAudioUnitEQ(numberOfBands: 1)
  let mix = AVAudioMixerNode()
  var tempo: Float = 1            // beat-matched mixing: extra speed (key kept), glides back to 1

  init() {
    vari.bypass = true; pitch.bypass = true; low.bypass = true
    let b = low.bands[0]
    b.filterType = .lowShelf; b.frequency = 180; b.gain = 0; b.bypass = false
  }
  private var units: [AVAudioNode] { [node, vari, pitch, low] }

  func attach(to engine: AVAudioEngine, bus: AVAudioMixerNode, format: AVAudioFormat) {
    units.forEach { engine.attach($0) }
    engine.attach(mix)
    engine.connect(mix, to: bus, fromBus: 0, toBus: bus.nextAvailableInputBus, format: format)
  }
  /// (Re)connects the chain for a file; the mixer at its end converts to the shared format.
  func wire(_ engine: AVAudioEngine, _ format: AVAudioFormat) {
    units.forEach { engine.disconnectNodeOutput($0) }
    engine.connect(node, to: vari, format: format)
    engine.connect(vari, to: pitch, format: format)
    engine.connect(pitch, to: low, format: format)
    engine.connect(low, to: mix, format: format)
  }
  func detach(from engine: AVAudioEngine) {
    node.stop()
    units.forEach { engine.detach($0) }
    engine.detach(mix)
  }
  func setBass(_ db: Float) { low.bands[0].gain = db; low.bypass = abs(db) < 0.1 }
}

/// What both decks go through: sum -> EQ (bass boost, "through the wall" low-pass) -> reverb -> panner -> output.
/// Everything unused is bypassed, so plain playback does no extra DSP.
final class Rack {
  let bus = AVAudioMixerNode()
  let eq = AVAudioUnitEQ(numberOfBands: 2)
  let reverb = AVAudioUnitReverb()
  let out = AVAudioMixerNode()
  let format = AVAudioFormat(standardFormatWithSampleRate: 48000, channels: 2)!

  init() {
    eq.bands[0].filterType = .lowShelf; eq.bands[0].frequency = 110; eq.bands[0].gain = 0; eq.bands[0].bypass = true
    eq.bands[1].filterType = .lowPass; eq.bands[1].frequency = 20000; eq.bands[1].bypass = true
    eq.bypass = true
    reverb.loadFactoryPreset(.largeHall2)
    reverb.wetDryMix = 0
    reverb.bypass = true
  }
  func attach(to engine: AVAudioEngine) {
    let all: [AVAudioNode] = [bus, eq, reverb, out]
    all.forEach { engine.attach($0) }
    engine.connect(bus, to: eq, format: format)
    engine.connect(eq, to: reverb, format: format)
    engine.connect(reverb, to: out, format: format)
    engine.connect(out, to: engine.mainMixerNode, format: format)
  }
  func apply(_ f: FxValues) {
    let b = Float(f.bass), m = Float(f.muffle), r = Float(f.reverb)
    eq.bands[0].gain = 9 * b
    eq.bands[0].bypass = b < 0.005
    eq.bands[1].frequency = 20000 * powf(260 / 20000, m)
    eq.bands[1].bypass = m < 0.005
    eq.globalGain = 3 * m - 4.5 * b     // room for the boosted bass, some level back behind the wall
    eq.bypass = b < 0.005 && m < 0.005
    reverb.wetDryMix = 55 * r
    reverb.bypass = r < 0.005
  }
}

/// Sound effects as amounts 0...1; speed as a factor (0.5...1.6).
struct FxValues: Equatable {
  var speed = 1.0, reverb = 0.0, bass = 0.0, muffle = 0.0, spin = 0.0

  init() {}
  init(_ o: [String: Double]) {
    func amount(_ k: String) -> Double { max(0, min(1, o[k] ?? 0)) }
    speed = max(0.5, min(1.6, o["speed"] ?? 1))
    reverb = amount("reverb"); bass = amount("bass"); muffle = amount("muffle"); spin = amount("spin")
  }
  /// One step towards `t`; true once it is there.
  mutating func ease(to t: FxValues, _ k: Double) -> Bool {
    func near(_ a: Double, _ b: Double) -> Double { abs(b - a) < 0.002 ? b : a + (b - a) * k }
    speed = near(speed, t.speed); reverb = near(reverb, t.reverb); bass = near(bass, t.bass)
    muffle = near(muffle, t.muffle); spin = near(spin, t.spin)
    return self == t
  }
}

/// The outgoing side of a crossfade.
struct Crossfade {
  let out: Deck
  let seconds: Double
  let swapBass: Bool   // one bass line at a time: the new track gets it halfway
  let glide: Double    // seconds for the new track's tempo to go back to normal afterwards
  var t = 0.0
}

/// Bass in the hand: a short thud per kick (Core Haptics), started and stopped by iOS as needed.
final class Thumper {
  private let queue = DispatchQueue(label: "drip.thump", qos: .userInteractive)
  private let supported = CHHapticEngine.capabilitiesForHardware().supportsHaptics
  private var engine: CHHapticEngine?
  private var running = false

  func hit(_ intensity: Double, _ sharpness: Double) {
    guard supported else { return }
    let i = Float(max(0, min(1, intensity))), s = Float(max(0, min(1, sharpness)))
    queue.async { [weak self] in self?.play(i, s, 0) }
  }

  private var waiting: [(at: Double, player: CHHapticPatternPlayer)] = []
  /// Thuds known ahead, started by the haptic engine's own clock. The time spent getting here is taken off.
  func plan(_ hits: [[Double]]) {
    guard supported else { return }
    let asked = CACurrentMediaTime()
    queue.async { [weak self] in
      guard let self = self else { return }
      if hits.isEmpty {
        self.waiting.forEach { try? $0.player.cancel() }
        self.waiting = []
        return
      }
      let late = CACurrentMediaTime() - asked
      for h in hits where h.count >= 3 {
        self.play(Float(max(0, min(1, h[1]))), Float(max(0, min(1, h[2]))), max(0, h[0] - late))
      }
    }
  }

  private func play(_ intensity: Float, _ sharpness: Float, _ wait: Double) {
    do {
      if engine == nil {
        let e = try CHHapticEngine()
        e.playsHapticsOnly = true
        e.isAutoShutdownEnabled = true
        e.stoppedHandler = { [weak self] _ in self?.queue.async { self?.running = false } }
        e.resetHandler = { [weak self] in self?.queue.async { self?.running = false; self?.engine = nil } }
        engine = e
      }
      guard let e = engine else { return }
      if !running { try e.start(); running = true }
      let hit = CHHapticEvent(eventType: .hapticTransient, parameters: [
        CHHapticEventParameter(parameterID: .hapticIntensity, value: intensity),
        CHHapticEventParameter(parameterID: .hapticSharpness, value: sharpness)], relativeTime: 0)
      let body = CHHapticEvent(eventType: .hapticContinuous, parameters: [
        CHHapticEventParameter(parameterID: .hapticIntensity, value: intensity * 0.7),
        CHHapticEventParameter(parameterID: .hapticSharpness, value: 0.05)], relativeTime: 0, duration: 0.07)
      let player = try e.makePlayer(with: CHHapticPattern(events: [hit, body], parameters: []))
      try player.start(atTime: wait > 0.002 ? e.currentTime + wait : CHHapticTimeImmediate)
      // Kept until played: a thud still waiting can be called off (pause, seek).
      let now = CACurrentMediaTime()
      waiting.removeAll { $0.at < now - 0.2 }
      waiting.append((at: now + wait, player: player))
    } catch { running = false; engine = nil }
  }
}
