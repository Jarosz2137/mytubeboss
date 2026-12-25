import ExpoModulesCore
import JavaScriptCore
import AVFoundation
import MediaPlayer
import UIKit
import Accelerate
import AVKit
import QuartzCore
import Speech

// Dripring native audio engine (iOS), step 3 of docs/NATIVE-PLAN.md.
// AVAudioEngine + AVAudioPlayerNode playing local files (the engine downloads whole tracks),
// background playback, lock screen / Control Center, headphones and interruptions.
// EQ, Automix and the BEAT tap hang off this same graph in later steps.
public class DripAudioModule: Module {
  // Replaced as a whole when iOS resets media services or the graph won't start (rebuildEngine).
  private var engine = AVAudioEngine()
  private var rack = Rack()
  private var deck = Deck()                    // the current track; a crossfade's old one is in `cross`
  private var node: AVAudioPlayerNode { deck.node }
  // Effects: where they are now and where they are going (moved by `ticker`, 60 times a second, only when needed).
  private var fx = FxValues(), fxTo = FxValues()
  private var fxGlide = 0.3
  private var spinPhase = 0.0
  private var cross: Crossfade?
  private var tempoGlide = 0.0
  private var ticker: DispatchSourceTimer?
  private var lastTick = 0.0
  private var slowTicks = false
  // Vinyl: pause lets the record run down, play spins it up again. `disc` 1 = full speed, 0 = stopped.
  private var vinyl = false
  private var disc = 1.0, discDir = 0.0
  private var stoppedByHand = false
  private let thumper = Thumper()
  private var live = false
  private var rate: Float = 1
  private let levels = LevelMeter()
  private let voice = VoiceSession()
  private var file: AVAudioFile?
  private var sampleRate: Double = 44100
  private var lengthFrames: AVAudioFramePosition = 0
  private var segmentStart: AVAudioFramePosition = 0   // frame where the current segment began
  private var pausedAt: AVAudioFramePosition = 0       // position kept while paused
  // Last position read while audio was really rendering. When iOS stops the engine (route change:
  // AirPods, speaker, CarPlay) the render time is gone before we can read it; this is used instead
  // of the stale pausedAt, which made pause/resume restart tracks at 0:00.
  private var lastGoodPos: Double = 0
  private var lockTimer: DispatchSourceTimer?
  private var generation = 0                           // ignores completions of replaced segments
  private var wired = false
  private var observersAdded = false
  private var remoteAdded = false
  private var nowPlaying: [String: Any] = [:]
  private var artworkURL = ""
  // What the user wants: true from play until pause/stop/end. When iOS stops the engine by itself
  // (AirPods connecting, session reset) playback goes on by this, not by the node's state at that moment.
  private var wantPlaying = false
  private var resumeAfterInterruption = false
  private var idleStop: DispatchWorkItem?
  private var latency: Double = 0                      // output delay (Bluetooth ~0.2 s), for the visuals

  public func definition() -> ModuleDefinition {
    Name("DripAudio")

    Events("onState", "onRemote")

    // OTA bookkeeping read by DripOTA.bundleURL() in AppDelegate (injected by plugins/withDripOta.js).
    Function("otaInfo") { () -> [String: Any] in
      let d = UserDefaults.standard
      return [
        "current": d.string(forKey: "dripOta.current") ?? "",
        "bad": d.string(forKey: "dripOta.bad") ?? "",
        "runtime": Bundle.main.object(forInfoDictionaryKey: "DripRuntime") as? String ?? "",
        "build": Bundle.main.object(forInfoDictionaryKey: "DripBuild") as? String ?? "",
        "boots": d.integer(forKey: "dripOta.boots")
      ]
    }
    // Next cold start runs this downloaded build (folder Documents/ota/<build>).
    Function("otaSet") { (build: String, runtime: String) in
      let d = UserDefaults.standard
      d.set(build, forKey: "dripOta.current")
      d.set(runtime, forKey: "dripOta.runtime")
      d.set(0, forKey: "dripOta.boots")
    }
    // The running JS got far enough: clear the crash counter.
    Function("otaGood") { () in
      UserDefaults.standard.set(0, forKey: "dripOta.boots")
    }

    // Hardware for the graphics class (src/store/quality.ts). iOS doesn't expose core clocks; RAM tells
    // the generations apart well enough (4 GB iPhone 11 = medium, 8 GB Pro = high).
    Function("deviceInfo") { () -> [String: Any] in
      var u = utsname(); uname(&u)
      let model = withUnsafePointer(to: &u.machine) { $0.withMemoryRebound(to: CChar.self, capacity: 1) { String(cString: $0) } }
      return ["ramGB": Double(ProcessInfo.processInfo.physicalMemory) / 1073741824.0,
              "cores": ProcessInfo.processInfo.activeProcessorCount,
              "maxGHz": 3.0, "perfClass": 0, "lowRam": false, "model": "Apple " + model]
    }

    Function("info") { () -> [String: Any] in
      return [
        "engine": "AVAudioEngine",
        "platform": "ios",
        "moduleVersion": 3,
        "sampleRate": AVAudioSession.sharedInstance().sampleRate
      ]
    }

    AsyncFunction("prepareSession") { () -> Bool in
      try self.activateSession()
      self.emit("sessionReady")
      return true
    }.runOnQueue(.main)

    // Loads a local file (file:// URI) and prepares it from the start. Returns the duration in seconds.
    AsyncFunction("load") { (uri: String, meta: [String: Any]?) -> Double in
      guard let url = URL(string: uri), url.isFileURL else { throw Exception(name: "BadUri", description: "Not a file URI: \(uri)") }
      // Opening (and maybe decoding) the file runs off the main thread; the graph is touched on main.
      let f = try self.openReadable(url)
      var failure: Error?
      DispatchQueue.main.sync {
        do {
          try self.activateSession()
          self.wireEngine()
          self.wantPlaying = false
          self.generation += 1
          self.finishCross()
          self.resetDisc()
          self.stoppedByHand = false
          self.node.stop()
          self.file = f
          self.sampleRate = f.processingFormat.sampleRate
          self.lengthFrames = f.length
          self.segmentStart = 0
          self.pausedAt = 0
          self.lastGoodPos = 0
          self.deck.tempo = 1
          self.fx = self.fxTo   // a new track starts with its own effects, no glide into them
          self.deck.wire(self.engine, f.processingFormat)
          self.applyFx()
          self.schedule(from: 0)
          do { try self.startEngine() } catch { self.rebuildEngine(at: 0); try self.startEngine() }
          self.stopEngineWhenIdle()
          if let meta = meta { self.setNowPlayingInfo(meta) }
          self.updateNowPlayingTime(rate: 0)
          self.emit("ready")
        } catch { failure = error }
      }
      if let failure = failure { throw failure }
      return self.duration
    }

    // Make a downloaded file ready to play ahead of time (prefetch), so switching to it is instant.
    AsyncFunction("prepare") { (uri: String) -> Bool in
      guard let url = URL(string: uri), url.isFileURL else { return false }
      return (try? self.openReadable(url)) != nil
    }

    AsyncFunction("play") { () -> Void in
      guard self.file != nil else { return }
      if !self.playInternal() { throw Exception(name: "AudioStart", description: "Audio engine could not start") }
    }.runOnQueue(.main)

    // Pause for a track switch: the engine keeps running, so iOS doesn't suspend the app in the background
    // while the next track downloads.
    AsyncFunction("hold") { () -> Void in
      self.pauseInternal(keepEngine: true)
    }.runOnQueue(.main)

    AsyncFunction("pause") { () -> Void in
      self.pauseByHand()
    }.runOnQueue(.main)

    AsyncFunction("seek") { (seconds: Double) -> Void in
      self.seekTo(seconds)
    }.runOnQueue(.main)

    AsyncFunction("stop") { () -> Void in
      self.generation += 1
      self.wantPlaying = false
      self.finishCross()
      self.resetDisc()
      self.node.stop()
      self.engine.pause()
      self.file = nil
      self.updateNowPlayingTime(rate: 0)
      self.emit("stopped")
    }.runOnQueue(.main)

    Function("getPosition") { () -> [String: Double] in
      return ["position": self.position, "duration": self.duration, "playing": self.isOn ? 1 : 0, "latency": self.latency]
    }

    // Playback speed (0.5 to 2), key kept by AVAudioUnitTimePitch.
    AsyncFunction("setRate") { (r: Double) -> Void in
      self.rate = Float(max(0.5, min(2, r)))
      self.applyFx()
      self.updateNowPlayingTime(rate: self.isOn ? 1 : 0)
    }.runOnQueue(.main)

    // Live effects: speed (with the key, like a record), reverb, bass, muffle (through the wall), spin (8D),
    // glide = seconds to get there, vinyl = pause and play run the record down and up.
    AsyncFunction("setFx") { (o: [String: Double]) -> Void in
      self.fxTo = FxValues(o)
      self.fxGlide = max(0.05, min(6, o["glide"] ?? 0.3))
      self.vinyl = (o["vinyl"] ?? 0) > 0
      if self.node.isPlaying { self.startTicker() } else { self.fx = self.fxTo; self.applyFx() }
    }.runOnQueue(.main)

    // Fades from the playing track into another downloaded file. seconds = length of the fade; at = position in
    // the playing track where it starts (now if past); startAt = where the new one begins; tempo = its speed
    // while mixing (key kept), back to 1 over `glide` seconds; swapBass = 1 lets only one bass play at a time.
    // Resolves with the new duration, or 0 when it didn't happen (paused, skipped or moved meanwhile).
    // JS learns about the switch from the "crossed" state, in the moment it happens.
    AsyncFunction("crossTo") { (uri: String, meta: [String: Any]?, o: [String: Double], promise: Promise) in
      guard let url = URL(string: uri), url.isFileURL, let f = try? self.openReadable(url) else { promise.resolve(0.0); return }
      DispatchQueue.main.async {
        guard self.isOn else { promise.resolve(0.0); return }
        let gen = self.generation
        let go: () -> Void = {
          guard gen == self.generation, self.isOn, self.engine.isRunning else { promise.resolve(0.0); return }
          self.startCross(f, meta, o)
          promise.resolve(self.duration)
        }
        let speed = Double(self.rate) * self.fx.speed
        let wait = ((o["at"] ?? 0) - self.position) / max(0.1, speed)
        if wait > 0.002 { DispatchQueue.main.asyncAfter(deadline: .now() + wait, execute: go) } else { go() }
      }
    }

    // One thud in the hand (bass kick), strength and sharpness 0...1.
    Function("thump") { (intensity: Double, sharpness: Double) in
      self.thumper.hit(intensity, sharpness)
    }
    // Thuds ahead of time: [seconds from now, strength, sharpness]. An empty list calls off the waiting ones.
    Function("thumps") { (hits: [[Double]]) in
      self.thumper.plan(hits)
    }

    // Radio: nothing to skip or wind. The lock screen says live and keeps play and pause only.
    Function("setLive") { (on: Bool) in
      DispatchQueue.main.async {
        self.live = on
        self.showSkips()
        self.updateNowPlayingTime(rate: self.isOn ? 1 : 0)
      }
    }

    // 8 band levels 0..1 (bass to highs) of what is playing right now, for beat-reactive visuals.
    // The FFT tap runs only while levels are being read (fallback before BEAT analysis exists);
    // it removes itself after 3 s without reads.
    Function("getLevels") { () -> [Double] in
      self.levels.touch(self.engine.mainMixerNode)
      return self.node.isPlaying ? self.levels.read() : [Double](repeating: 0, count: 8)
    }

    // One bounded Polish speech session for car mode (Boss MTBVoice): on request only, ~6 s.
    AsyncFunction("listen") { (promise: Promise) in
      self.voice.listen { status, phrase in
        var r: [String: Any] = ["status": status]
        if let phrase = phrase { r["phrase"] = phrase }
        promise.resolve(r)
      }
    }.runOnQueue(.main)
    AsyncFunction("stopListening") { () -> Void in
      self.voice.finish("cancelled")
    }.runOnQueue(.main)

    // Power diagnostics: process CPU time (user+system, this app's process; the engine WebView runs
    // in its own WebKit process), memory footprint, battery level/state, thermal state, low power.
    // BEAT like Boss (beatCompute.js / beatGrid.js / beatStructure.js), natively: decode the cached file
    // to 8 kHz mono, then the same filters, curves, drop, beat grid and energy sections. Off the main thread.
    AsyncFunction("analyseBeat") { (path: String) -> [String: Any]? in
      return BeatAnalyser.analyse(path: path)
    }

    // YouTube player analysis in a throwaway JavaScriptCore context (JIT, memory freed with the context),
    // instead of a multi-MB parse inside the app's Hermes heap. Downloads the player script itself.
    AsyncFunction("extractPlayer") { (playerUrl: String, extractor: String, promise: Promise) in
      guard let url = URL(string: playerUrl) else { promise.resolve(nil); return }
      var req = URLRequest(url: url)
      req.setValue("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15", forHTTPHeaderField: "User-Agent")
      URLSession.shared.dataTask(with: req) { data, _, _ in
        guard let data = data, let js = String(data: data, encoding: .utf8) else { promise.resolve(nil); return }
        var out: String? = nil
        var fail: String? = nil
        autoreleasepool {
          guard let ctx = JSContext() else { return }
          ctx.evaluateScript(extractor)
          let r = ctx.objectForKeyedSubscript("__extract")?.call(withArguments: [js])
          if let ex = ctx.exception { fail = ex.toString() } else { out = r?.toString() }
        }
        if let fail = fail { promise.reject("E_EXTRACT", fail) } else { promise.resolve(out) }
      }.resume()
    }

    AsyncFunction("diag") { () -> [String: Any] in
      UIDevice.current.isBatteryMonitoringEnabled = true
      var u = rusage()
      getrusage(RUSAGE_SELF, &u)
      let cpu = Double(u.ru_utime.tv_sec) + Double(u.ru_utime.tv_usec) / 1e6 + Double(u.ru_stime.tv_sec) + Double(u.ru_stime.tv_usec) / 1e6
      var info = task_vm_info_data_t()
      var count = mach_msg_type_number_t(MemoryLayout<task_vm_info_data_t>.size / MemoryLayout<integer_t>.size)
      let kr = withUnsafeMutablePointer(to: &info) {
        $0.withMemoryRebound(to: integer_t.self, capacity: Int(count)) { task_info(mach_task_self_, task_flavor_t(TASK_VM_INFO), $0, &count) }
      }
      let st = UIDevice.current.batteryState
      return [
        "cpu": cpu,
        "wall": ProcessInfo.processInfo.systemUptime,
        "mem": kr == KERN_SUCCESS ? Double(info.phys_footprint) / 1048576 : 0,
        // Parts of that footprint: GPU/graphics (Skia, layers, images on the GPU) and media (audio/video).
        "gfx": kr == KERN_SUCCESS ? Double(info.ledger_tag_graphics_footprint) / 1048576 : 0,
        "media": kr == KERN_SUCCESS ? Double(info.ledger_tag_media_footprint) / 1048576 : 0,
        "battery": Double(UIDevice.current.batteryLevel),
        "charging": st == .charging || st == .full,
        "thermal": ProcessInfo.processInfo.thermalState.rawValue,
        "lowPower": ProcessInfo.processInfo.isLowPowerModeEnabled,
        "foreground": UIApplication.shared.applicationState == .active,
      ]
    }.runOnQueue(.main)

    // AirPlay / Bluetooth output picker button.
    View(DripRouteView.self) {
      Prop("tint") { (view: DripRouteView, color: UIColor) in
        view.picker.tintColor = color
        view.picker.activeTintColor = color
      }
    }

    AsyncFunction("setNowPlaying") { (meta: [String: Any]) -> Void in
      self.addRemoteCommands()
      self.setNowPlayingInfo(meta)
      self.updateNowPlayingTime(rate: self.isOn ? 1 : 0)
    }.runOnQueue(.main)

    OnCreate {
      self.addObservers()
      self.addRemoteCommands()
    }
  }

  // MARK: - Session and graph

  private func activateSession() throws {
    let s = AVAudioSession.sharedInstance()
    if s.category != .playback {
      try s.setCategory(.playback, mode: .default, policy: .longFormAudio, options: [])
    } else if !s.categoryOptions.isDisjoint(with: [.mixWithOthers, .duckOthers]) {
      // expo-video switches the shared session to "mix with others" when its player is silent, and iOS then
      // drops the app from the lock screen. Only that option is taken back: the mode (expo-video sets movie
      // playback) is left alone, since switching it back and forth restarts the engine (audible gaps).
      try s.setCategory(.playback, mode: s.mode, options: s.categoryOptions.subtracting([.mixWithOthers, .duckOthers]))
    }
    try s.setActive(true)
  }

  private func wireEngine() {
    if wired { return }
    rack.attach(to: engine)
    deck.attach(to: engine, bus: rack.bus, format: rack.format)
    applyFx()
    wired = true
  }

  private func startEngine() throws {
    try activateSession()
    if !engine.isRunning { engine.prepare(); try engine.start() }
    latency = AVAudioSession.sharedInstance().outputLatency
  }

  /// New engine and nodes for the current file, positioned at `seconds`.
  private func rebuildEngine(at seconds: Double) {
    generation += 1
    engine.stop()
    cross = nil   // its nodes belong to the old engine
    disc = 1; discDir = 0
    engine = AVAudioEngine(); rack = Rack(); deck = Deck()
    wired = false
    wireEngine()
    guard let f = file else { return }
    deck.wire(engine, f.processingFormat)
    pausedAt = AVAudioFramePosition(max(0, min(seconds, duration)) * sampleRate)
    lastGoodPos = Double(pausedAt) / sampleRate
    schedule(from: pausedAt)
  }

  /// The one way to start sound (app, lock screen, headphones, after a call). Playing a node whose engine
  /// didn't start is a crash, so a dead graph is rebuilt once, and false means nothing plays.
  @discardableResult
  private func playInternal() -> Bool {
    guard file != nil else { return false }
    idleStop?.cancel()
    resumeAfterInterruption = false
    if discDir < 0, node.isPlaying, engine.isRunning {   // still running down: spin it up again from there
      discDir = 1
      wantPlaying = true
      updateNowPlayingTime(rate: 1)
      emit("playing")
      return true
    }
    let at = position
    do { try startEngine() } catch {
      rebuildEngine(at: at)
      do { try startEngine() } catch { wantPlaying = false; updateNowPlayingTime(rate: 0); emit("paused"); return false }
    }
    if at >= duration - 0.05 { seekTo(0) }
    wantPlaying = true
    if !node.isPlaying {
      if vinyl && stoppedByHand { disc = 0; discDir = 1; applyFx() }
      node.play()
    }
    stoppedByHand = false
    startTicker()
    updateNowPlayingTime(rate: 1)
    emit("playing")
    return true
  }

  /// Sounding and meant to: a record running down after pause already counts as paused.
  private var isOn: Bool { node.isPlaying && discDir >= 0 }

  // MARK: - Effects, vinyl, crossfade

  private func applyFx() {
    let speed = Float(max(0.25, min(4, fx.speed * max(0.05, disc))))
    for d in [deck, cross?.out].compactMap({ $0 }) {
      d.vari.rate = speed
      d.vari.bypass = abs(speed - 1) < 0.0005
      let keyed = max(0.25, min(4, rate * d.tempo))
      d.pitch.rate = keyed
      d.pitch.bypass = abs(keyed - 1) < 0.001
    }
    rack.apply(fx)
    rack.bus.outputVolume = Float(min(1, disc / 0.4))
    rack.out.pan = Float(sin(spinPhase) * 0.9 * fx.spin)
  }

  /// Runs only while something moves: an effect on its way, 8D, the record, a fade.
  private func startTicker() {
    guard ticker == nil else { return }
    if fx == fxTo && fx.spin == 0 && discDir == 0 && cross == nil && tempoGlide == 0 { return }
    lastTick = CACurrentMediaTime()
    let t = DispatchSource.makeTimerSource(queue: .main)
    t.schedule(deadline: .now(), repeating: 1.0 / 60, leeway: .milliseconds(2))
    t.setEventHandler { [weak self] in self?.tick() }
    ticker = t
    t.resume()
  }

  private func tick() {
    let now = CACurrentMediaTime(), dt = min(0.1, max(0, now - lastTick))
    lastTick = now
    if fx == fxTo && fx.spin > 0 && discDir == 0 && cross == nil && tempoGlide == 0 {
      // Only 8D left, for minutes on end: just the panner, at a third of the rate (battery).
      guard node.isPlaying else { stopTicker(); return }
      spinPhase = (spinPhase + dt * 2 * .pi / 8).truncatingRemainder(dividingBy: 2 * .pi)
      rack.out.pan = Float(sin(spinPhase) * 0.9 * fx.spin)
      if !slowTicks { slowTicks = true; ticker?.schedule(deadline: .now() + 0.05, repeating: 0.05, leeway: .milliseconds(5)) }
      return
    }
    if slowTicks { slowTicks = false; ticker?.schedule(deadline: .now(), repeating: 1.0 / 60, leeway: .milliseconds(2)) }
    let moving = fx != fxTo
    let there = moving ? fx.ease(to: fxTo, 1 - exp(-dt * 4 / fxGlide)) : true
    if fx.spin > 0 { spinPhase = (spinPhase + dt * 2 * .pi / 8).truncatingRemainder(dividingBy: 2 * .pi) }
    if discDir < 0 {
      disc -= dt / 0.75
      if disc <= 0 { pauseInternal(); stoppedByHand = true; stopTicker(); return }
    } else if discDir > 0 {
      disc = min(1, disc + dt / 0.5)
      if disc >= 1 { discDir = 0 }
    }
    if var c = cross {
      c.t += dt
      cross = c
      let p = min(1, c.t / c.seconds)
      c.out.mix.outputVolume = Float(cos(p * .pi / 2))
      deck.mix.outputVolume = Float(sin(p * .pi / 2))
      if c.swapBass {
        let s = Float(max(0, min(1, (p - 0.45) * 10)))
        deck.setBass(-24 * (1 - s))
        c.out.setBass(-24 * s)
      }
      if p >= 1 { tempoGlide = c.glide; finishCross() }
    } else if tempoGlide > 0 {
      let left = deck.tempo - 1
      deck.tempo -= left * Float(min(1, dt / tempoGlide))
      tempoGlide -= dt
      if tempoGlide <= 0 || abs(left) < 0.0005 { deck.tempo = 1; tempoGlide = 0 }
    }
    applyFx()
    if moving && there && file != nil { writeNowPlayingTime(rate: isOn ? 1 : 0) }   // the lock screen's clock runs at the new speed
    let idle = there && fx.spin == 0 && discDir == 0 && cross == nil && tempoGlide == 0
    if idle || !node.isPlaying { stopTicker() }
  }
  private func stopTicker() { ticker?.cancel(); ticker = nil; slowTicks = false }

  /// Pause asked for by the user: with vinyl on the record runs down first (it counts as paused at once).
  private func pauseByHand() {
    guard vinyl, isOn, engine.isRunning else { if discDir >= 0 { pauseInternal() }; return }
    wantPlaying = false
    discDir = -1
    startTicker()
    updateNowPlayingTime(rate: 0)
    emit("paused")
  }
  private func resetDisc() {
    if disc == 1 && discDir == 0 { return }
    disc = 1; discDir = 0
    applyFx()
  }

  private func startCross(_ f: AVAudioFile, _ meta: [String: Any]?, _ o: [String: Double]) {
    finishCross()
    let old = deck, d = Deck()
    generation += 1                    // the old track's end is no longer the end of playback
    d.attach(to: engine, bus: rack.bus, format: rack.format)
    d.wire(engine, f.processingFormat)
    d.mix.outputVolume = 0
    d.tempo = Float(max(0.7, min(1.4, o["tempo"] ?? 1)))
    let swap = (o["swapBass"] ?? 0) > 0
    if swap { d.setBass(-24) }
    deck = d
    file = f
    sampleRate = f.processingFormat.sampleRate
    lengthFrames = f.length
    pausedAt = AVAudioFramePosition(max(0, min(o["startAt"] ?? 0, max(0, duration - 1))) * sampleRate)
    lastGoodPos = Double(pausedAt) / sampleRate
    let from = lastGoodPos
    schedule(from: pausedAt)
    tempoGlide = 0
    cross = Crossfade(out: old, seconds: max(0.02, min(20, o["seconds"] ?? 6)), swapBass: swap, glide: max(0, min(30, o["glide"] ?? 0)))
    applyFx()
    d.node.play()
    startTicker()
    if let meta = meta { setNowPlayingInfo(meta) }
    updateNowPlayingTime(rate: 1, at: from)
    emit("crossed", ["position": from])
  }

  /// Ends a crossfade now: the old track goes, the new one is at full level.
  private func finishCross() {
    guard let c = cross else { return }
    cross = nil
    c.out.detach(from: engine)
    deck.mix.outputVolume = 1
    deck.setBass(0)
    if tempoGlide == 0 { deck.tempo = 1 }
    applyFx()
  }

  /// Nothing plays and nothing is about to: after a while the engine stops, so iOS can put the app to sleep.
  private func stopEngineWhenIdle() {
    idleStop?.cancel()
    let w = DispatchWorkItem { [weak self] in
      guard let self = self, !self.wantPlaying, !self.node.isPlaying else { return }
      self.engine.pause()
    }
    idleStop = w
    DispatchQueue.main.asyncAfter(deadline: .now() + 90, execute: w)
  }

  // AVAudioFile reads plain m4a/mp3/caf. SABR downloads are fragmented MP4, which it may refuse:
  // then decode once with AVAssetReader into a 16-bit CAF next to the source and play that.
  private func openReadable(_ url: URL) throws -> AVAudioFile {
    if let f = try? AVAudioFile(forReading: url), f.length > 0 { return f }
    // SABR gives fragmented MP4 (init + segments), which AVAudioFile can't open. Re-wrap it as a plain
    // .m4a without re-encoding (passthrough, ~0.1 s, same size) instead of decoding the whole track to
    // PCM (seconds, ~30 MB file, hundreds of MB of decoder memory) on every track switch.
    let remux = url.deletingPathExtension().appendingPathExtension("plain.m4a")
    if FileManager.default.fileExists(atPath: remux.path), let f = try? AVAudioFile(forReading: remux), f.length > 0 { return f }
    if remuxPassthrough(url, to: remux), let f = try? AVAudioFile(forReading: remux), f.length > 0 { return f }
    let out = url.deletingPathExtension().appendingPathExtension("pcm.caf")
    if FileManager.default.fileExists(atPath: out.path), let f = try? AVAudioFile(forReading: out), f.length > 0 { return f }
    try transcode(url, to: out)
    return try AVAudioFile(forReading: out)
  }

  private func remuxPassthrough(_ src: URL, to dst: URL) -> Bool {
    try? FileManager.default.removeItem(at: dst)
    guard let export = AVAssetExportSession(asset: AVURLAsset(url: src), presetName: AVAssetExportPresetPassthrough) else { return false }
    export.outputURL = dst
    export.outputFileType = .m4a
    let done = DispatchSemaphore(value: 0)
    export.exportAsynchronously { done.signal() }
    if done.wait(timeout: .now() + 15) == .timedOut { export.cancelExport(); return false }
    return export.status == .completed
  }

  private func transcode(_ src: URL, to dst: URL) throws {
    try? FileManager.default.removeItem(at: dst)
    let asset = AVURLAsset(url: src)
    guard let track = asset.tracks(withMediaType: .audio).first else {
      throw Exception(name: "NoAudio", description: "No audio track in \(src.lastPathComponent)")
    }
    let reader = try AVAssetReader(asset: asset)
    let settings: [String: Any] = [
      AVFormatIDKey: kAudioFormatLinearPCM,
      AVLinearPCMBitDepthKey: 16,
      AVLinearPCMIsFloatKey: false,
      AVLinearPCMIsBigEndianKey: false,
      AVLinearPCMIsNonInterleaved: false,
    ]
    let output = AVAssetReaderTrackOutput(track: track, outputSettings: settings)
    reader.add(output)
    guard reader.startReading() else { throw reader.error ?? Exception(name: "Decode", description: "Cannot read audio") }
    var outFile: AVAudioFile?
    while let sample = output.copyNextSampleBuffer() {
      guard let desc = CMSampleBufferGetFormatDescription(sample),
            let asbdPtr = CMAudioFormatDescriptionGetStreamBasicDescription(desc) else { continue }
      var asbd = asbdPtr.pointee
      guard let format = AVAudioFormat(streamDescription: &asbd) else { continue }
      if outFile == nil {
        outFile = try AVAudioFile(forWriting: dst, settings: format.settings, commonFormat: .pcmFormatInt16, interleaved: true)
      }
      let frames = AVAudioFrameCount(CMSampleBufferGetNumSamples(sample))
      guard frames > 0, let buf = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: frames) else { continue }
      buf.frameLength = frames
      let status = CMSampleBufferCopyPCMDataIntoAudioBufferList(sample, at: 0, frameCount: Int32(frames), into: buf.mutableAudioBufferList)
      if status == noErr { try outFile?.write(from: buf) }
    }
    if reader.status == .failed { throw reader.error ?? Exception(name: "Decode", description: "Decoding failed") }
    if outFile == nil { throw Exception(name: "Decode", description: "No audio decoded") }
  }

  private func schedule(from frame: AVAudioFramePosition) {
    guard let f = file else { return }
    let start = max(0, min(frame, lengthFrames))
    let count = AVAudioFrameCount(max(0, lengthFrames - start))
    segmentStart = start
    generation += 1
    let gen = generation
    if count == 0 { return }
    node.scheduleSegment(f, startingFrame: start, frameCount: count, at: nil, completionCallbackType: .dataPlayedBack) { [weak self] _ in
      DispatchQueue.main.async {
        guard let self = self, gen == self.generation, self.discDir >= 0 else { return }
        // iOS also calls this when it stops the engine (route change, session reset): not an end.
        if !self.engine.isRunning || self.lastGoodPos < self.duration - 2 - 8 * max(1, Double(self.rate) * self.fx.speed) {
          let at = AVAudioFramePosition(self.lastGoodPos * self.sampleRate)
          self.generation += 1
          self.node.stop()
          self.pausedAt = at
          self.schedule(from: at)
          self.updateNowPlayingTime(rate: 0)
          self.emit("paused")
          // Not asked for: go on once iOS is done (the configuration-change handler usually does it first;
          // an interruption clears wantPlaying).
          DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) { [weak self] in
            guard let self = self, self.wantPlaying, !self.node.isPlaying else { return }
            self.playInternal()
          }
          return
        }
        self.wantPlaying = false
        self.node.stop()
        self.stopEngineWhenIdle()
        self.pausedAt = self.lengthFrames
        self.updateNowPlayingTime(rate: 0)
        self.emit("ended")
      }
    }
  }

  private var duration: Double { lengthFrames > 0 ? Double(lengthFrames) / sampleRate : 0 }

  private var position: Double {
    guard file != nil else { return 0 }
    if node.isPlaying, let nt = node.lastRenderTime, let pt = node.playerTime(forNodeTime: nt) {
      // Right after a seek the last render time is older than the new start: never before the segment.
      let p = min(duration, Double(segmentStart + max(0, pt.sampleTime)) / sampleRate)
      lastGoodPos = p
      return p
    }
    if node.isPlaying || !engine.isRunning, lastGoodPos > 0 { return lastGoodPos }
    return Double(pausedAt) / sampleRate
  }

  private func pauseInternal(keepEngine: Bool = false) {
    guard file != nil else { return }
    let pos = position
    let wasPlaying = node.isPlaying || wantPlaying
    wantPlaying = false
    finishCross()
    // Stop + reschedule from the same frame keeps position exact and avoids drift.
    generation += 1
    node.stop()
    pausedAt = AVAudioFramePosition(pos * sampleRate)
    lastGoodPos = pos
    schedule(from: pausedAt)
    resetDisc()
    stoppedByHand = false
    // iOS takes play/pause on the lock screen from whether the app makes sound: with the engine still
    // running (silence) the button could stay on "playing".
    if keepEngine { stopEngineWhenIdle() } else { idleStop?.cancel(); engine.pause() }
    updateNowPlayingTime(rate: 0)
    if wasPlaying { emit("paused") }
  }

  private func seekTo(_ seconds: Double) {
    guard file != nil else { return }
    let wasPlaying = isOn && engine.isRunning
    generation += 1
    finishCross()
    resetDisc()
    node.stop()
    pausedAt = AVAudioFramePosition(max(0, min(seconds, duration)) * sampleRate)
    lastGoodPos = Double(pausedAt) / sampleRate
    let to = lastGoodPos
    schedule(from: pausedAt)
    if wasPlaying { node.play(); startTicker() } else { stopEngineWhenIdle() }
    updateNowPlayingTime(rate: wasPlaying ? 1 : 0, at: to)
    emit(wasPlaying ? "playing" : "paused", ["position": to])
  }

  private func emit(_ state: String, _ extra: [String: Any] = [:]) {
    var body: [String: Any] = ["state": state, "position": position, "duration": duration]
    extra.forEach { body[$0.key] = $0.value }
    sendEvent("onState", body)
  }

  // MARK: - Lock screen / Control Center

  // Our own copy (`nowPlaying`) is the only source and is always written whole. Reading the shared info back
  // and adding to it kept whatever another player (expo-video) had left there: no time, wrong state.
  private func setNowPlayingInfo(_ meta: [String: Any]) {
    var info: [String: Any] = [MPNowPlayingInfoPropertyMediaType: MPNowPlayingInfoMediaType.audio.rawValue]
    if let t = meta["title"] as? String { info[MPMediaItemPropertyTitle] = t }
    if let a = meta["artist"] as? String { info[MPMediaItemPropertyArtist] = a }
    if let al = meta["album"] as? String { info[MPMediaItemPropertyAlbumTitle] = al }
    let art = meta["artwork"] as? String ?? ""
    let sameArt = !art.isEmpty && art == artworkURL ? nowPlaying[MPMediaItemPropertyArtwork] : nil
    if let sameArt = sameArt { info[MPMediaItemPropertyArtwork] = sameArt }
    artworkURL = art
    nowPlaying = info
    writeNowPlayingTime(rate: isOn ? 1 : 0)
    guard sameArt == nil, let url = URL(string: art) else { return }
    URLSession.shared.dataTask(with: url) { [weak self] data, _, _ in
      guard let data = data, let img = UIImage(data: data) else { return }
      let cover = MPMediaItemArtwork(boundsSize: img.size) { _ in img }
      DispatchQueue.main.async {
        guard let self = self, self.artworkURL == art else { return }   // the track changed meanwhile
        self.nowPlaying[MPMediaItemPropertyArtwork] = cover
        self.writeNowPlayingTime(rate: self.isOn ? 1 : 0)
      }
    }.resume()
  }

  // While playing, the lock screen's time and rate are rewritten every 5 s, so nothing (artwork arriving
  // late, another player touching Now Playing) can leave it frozen on pause.
  private func startLockTimer() {
    if lockTimer != nil { return }
    let t = DispatchSource.makeTimerSource(queue: .main)
    t.schedule(deadline: .now() + 5, repeating: 5, leeway: .seconds(1))
    t.setEventHandler { [weak self] in
      guard let self = self, self.file != nil else { return }
      if self.isOn { try? self.activateSession(); self.writeNowPlayingTime(rate: 1) } else { self.stopLockTimer() }
    }
    lockTimer = t
    t.resume()
  }
  private func stopLockTimer() { lockTimer?.cancel(); lockTimer = nil }

  private func updateNowPlayingTime(rate: Double, at: Double? = nil) {
    writeNowPlayingTime(rate: rate, at: at)
    if rate > 0 { startLockTimer() } else { stopLockTimer() }
    // Once more after it settled: the engine's clock right after a seek or start, and anything another
    // player wrote in the same moment. While paused there is no timer to repair it.
    DispatchQueue.main.asyncAfter(deadline: .now() + 0.7) { [weak self] in
      guard let self = self, self.file != nil else { return }
      self.writeNowPlayingTime(rate: self.isOn ? 1 : 0)
    }
  }
  private func writeNowPlayingTime(rate: Double, at: Double? = nil) {
    guard !nowPlaying.isEmpty else { return }
    var info = nowPlaying
    info[MPNowPlayingInfoPropertyIsLiveStream] = live
    info[MPNowPlayingInfoPropertyElapsedPlaybackTime] = at ?? position
    info[MPMediaItemPropertyPlaybackDuration] = duration
    info[MPNowPlayingInfoPropertyPlaybackRate] = rate * Double(self.rate) * fx.speed
    info[MPNowPlayingInfoPropertyDefaultPlaybackRate] = Double(self.rate) * fx.speed
    let c = MPNowPlayingInfoCenter.default()
    c.nowPlayingInfo = info
    c.playbackState = rate > 0 ? .playing : .paused
  }

  private var remoteTokens: [(MPRemoteCommand, Any)] = []
  /// Registers the lock screen / Control Center commands. Called again after other modules tear theirs down:
  /// expo-video, releasing its last player, calls removeTarget(nil) on the shared command center, which drops
  /// every target in the app, ours included (the player then vanished from the lock screen).
  private func addRemoteCommands() {
    remoteAdded = true
    let c = MPRemoteCommandCenter.shared()
    remoteTokens.forEach { $0.0.removeTarget($0.1) }
    remoteTokens = []
    func add(_ cmd: MPRemoteCommand, _ h: @escaping (MPRemoteCommandEvent) -> MPRemoteCommandHandlerStatus) {
      remoteTokens.append((cmd, cmd.addTarget(handler: h)))
      cmd.isEnabled = true
    }
    let send: (String, [String: Any]) -> MPRemoteCommandHandlerStatus = { [weak self] cmd, extra in
      var body: [String: Any] = ["command": cmd]
      extra.forEach { body[$0.key] = $0.value }
      self?.sendEvent("onRemote", body)
      return .success
    }
    // Play/pause act natively at once (works with the JS thread asleep), then JS is told.
    add(c.playCommand) { [weak self] _ in
      guard let self = self, self.file != nil else { return .noActionableNowPlayingItem }
      return self.playInternal() ? send("play", [:]) : .commandFailed
    }
    add(c.pauseCommand) { [weak self] _ in
      self?.pauseByHand()
      return send("pause", [:])
    }
    add(c.togglePlayPauseCommand) { [weak self] _ in
      guard let self = self, self.file != nil else { return .noActionableNowPlayingItem }
      if self.isOn { self.pauseByHand(); return send("pause", [:]) }
      return self.playInternal() ? send("play", [:]) : .commandFailed
    }
    add(c.nextTrackCommand) { _ in send("next", [:]) }
    add(c.previousTrackCommand) { _ in send("previous", [:]) }
    add(c.changePlaybackPositionCommand) { [weak self] e in
      guard let e = e as? MPChangePlaybackPositionCommandEvent, self?.live != true else { return .commandFailed }
      self?.seekTo(e.positionTime)
      return send("seek", ["position": e.positionTime])
    }
    showSkips()
  }
  private func showSkips() {
    let c = MPRemoteCommandCenter.shared()
    for cmd in [c.nextTrackCommand, c.previousTrackCommand, c.changePlaybackPositionCommand] as [MPRemoteCommand] { cmd.isEnabled = !live }
  }

  // MARK: - Interruptions, route changes, engine resets

  private func addObservers() {
    if observersAdded { return }
    observersAdded = true
    let nc = NotificationCenter.default
    nc.addObserver(forName: AVAudioSession.interruptionNotification, object: nil, queue: .main) { [weak self] n in
      guard let self = self, let raw = n.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt,
            let type = AVAudioSession.InterruptionType(rawValue: raw) else { return }
      if type == .began {
        let was = self.wantPlaying
        self.pauseInternal()
        self.resumeAfterInterruption = was || self.resumeAfterInterruption
        self.sendEvent("onRemote", ["command": "interrupted"])
      } else if let o = n.userInfo?[AVAudioSessionInterruptionOptionKey] as? UInt,
                AVAudioSession.InterruptionOptions(rawValue: o).contains(.shouldResume) {
        if self.resumeAfterInterruption { self.resumeAfterInterruption = false; self.playInternal() }
        self.sendEvent("onRemote", ["command": "resumeAllowed"])
      } else {
        self.resumeAfterInterruption = false
        self.updateNowPlayingTime(rate: 0)
      }
    }
    nc.addObserver(forName: AVAudioSession.routeChangeNotification, object: nil, queue: .main) { [weak self] n in
      guard let self = self, let raw = n.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt,
            let reason = AVAudioSession.RouteChangeReason(rawValue: raw) else { return }
      self.latency = AVAudioSession.sharedInstance().outputLatency
      // Headphones / Bluetooth gone: pause, like every music app.
      if reason == .oldDeviceUnavailable { self.pauseInternal(); self.sendEvent("onRemote", ["command": "pause"]) }
    }
    nc.addObserver(forName: .AVAudioEngineConfigurationChange, object: nil, queue: .main) { [weak self] n in
      guard let self = self, self.file != nil, (n.object as? AVAudioEngine) === self.engine else { return }
      // The engine stopped itself (route/format change): same place, and on again if we were playing.
      let pos = self.position, go = self.wantPlaying
      self.generation += 1
      self.finishCross()
      self.resetDisc()
      self.node.stop()
      self.pausedAt = AVAudioFramePosition(pos * self.sampleRate)
      self.lastGoodPos = pos
      self.schedule(from: self.pausedAt)
      if go { self.playInternal() }
    }
    // iOS restarted its audio services: every audio object is dead, the lock screen controls with them.
    nc.addObserver(forName: AVAudioSession.mediaServicesWereResetNotification, object: nil, queue: .main) { [weak self] _ in
      guard let self = self else { return }
      let pos = self.lastGoodPos, go = self.wantPlaying
      self.rebuildEngine(at: pos)
      self.addRemoteCommands()
      if go { self.playInternal() } else { self.updateNowPlayingTime(rate: 0) }
    }
    // Going out of the app and back: whatever happened to the lock screen meanwhile, it shows our state again.
    for name in [UIApplication.didEnterBackgroundNotification, UIApplication.willEnterForegroundNotification] {
      nc.addObserver(forName: name, object: nil, queue: .main) { [weak self] _ in
        guard let self = self, self.file != nil else { return }
        self.addRemoteCommands()
        self.updateNowPlayingTime(rate: self.isOn ? 1 : 0)
      }
    }
  }
}


// System AirPlay / Bluetooth picker (AVRoutePickerView) as a React Native view.
class DripRouteView: ExpoView {
  let picker = AVRoutePickerView()
  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    picker.tintColor = .white
    picker.activeTintColor = .white
    picker.prioritizesVideoDevices = false
    addSubview(picker)
  }
  override func layoutSubviews() {
    super.layoutSubviews()
    picker.frame = bounds
  }
}

// Mixer tap -> FFT -> 8 log-spaced bands, smoothed. Read from JS a few dozen times a second.
final class LevelMeter {
  private let size = 1024
  private var setup: FFTSetup?
  private var window: [Float]
  private var bands = [Double](repeating: 0, count: 8)
  private let lock = NSLock()
  private weak var tapped: AVAudioMixerNode?

  init() {
    window = [Float](repeating: 0, count: size)
    vDSP_hann_window(&window, vDSP_Length(size), Int32(vDSP_HANN_NORM))
    setup = vDSP_create_fftsetup(vDSP_Length(log2(Float(size))), FFTRadix(kFFTRadix2))
  }

  func install(on mixer: AVAudioMixerNode) {
    if tapped === mixer { return }
    mixer.installTap(onBus: 0, bufferSize: AVAudioFrameCount(size), format: nil) { [weak self] buf, _ in self?.process(buf) }
    tapped = mixer
  }

  func read() -> [Double] { lock.lock(); defer { lock.unlock() }; return bands }

  private var lastRead = Date.distantPast
  private var idleTimer: Timer?
  func touch(_ mixer: AVAudioMixerNode) {
    lastRead = Date()
    if tapped !== mixer {
      DispatchQueue.main.async {
        if self.tapped !== mixer { self.install(on: mixer) }
        self.idleTimer?.invalidate()
        self.idleTimer = Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { [weak self] t in
          guard let self = self else { t.invalidate(); return }
          if Date().timeIntervalSince(self.lastRead) > 3, let m = self.tapped {
            m.removeTap(onBus: 0); self.tapped = nil; t.invalidate()
            self.lock.lock(); self.bands = [Double](repeating: 0, count: 8); self.lock.unlock()
          }
        }
      }
    }
  }

  private func process(_ buf: AVAudioPCMBuffer) {
    guard let setup = setup, let ch = buf.floatChannelData, Int(buf.frameLength) >= size else { return }
    var samples = [Float](repeating: 0, count: size)
    vDSP_vmul(ch[0], 1, window, 1, &samples, 1, vDSP_Length(size))
    var real = [Float](repeating: 0, count: size / 2), imag = [Float](repeating: 0, count: size / 2)
    var mags = [Float](repeating: 0, count: size / 2)
    real.withUnsafeMutableBufferPointer { rp in
      imag.withUnsafeMutableBufferPointer { ip in
        var split = DSPSplitComplex(realp: rp.baseAddress!, imagp: ip.baseAddress!)
        samples.withUnsafeBufferPointer { sp in
          sp.baseAddress!.withMemoryRebound(to: DSPComplex.self, capacity: size / 2) { vDSP_ctoz($0, 2, &split, 1, vDSP_Length(size / 2)) }
        }
        vDSP_fft_zrip(setup, &split, 1, vDSP_Length(log2(Float(size))), FFTDirection(FFT_FORWARD))
        vDSP_zvmags(&split, 1, &mags, 1, vDSP_Length(size / 2))
      }
    }
    // Band edges in FFT bins (44.1/48 kHz, 1024 points): ~40 Hz .. ~16 kHz, log spaced.
    let edges = [1, 2, 4, 8, 16, 32, 64, 160, 340]
    var out = [Double](repeating: 0, count: 8)
    for b in 0..<8 {
      var sum: Float = 0
      let lo = edges[b], hi = max(edges[b] + 1, edges[b + 1])
      vDSP_sve(Array(mags[lo..<min(hi, mags.count)]), 1, &sum, vDSP_Length(min(hi, mags.count) - lo))
      let avg = sum / Float(hi - lo)
      let db = 10 * log10(max(avg, 1e-12))       // power in dB
      out[b] = Double(max(0, min(1, (db + 20) / 60)))  // ~-20..40 dB -> 0..1
    }
    lock.lock()
    for b in 0..<8 { bands[b] = out[b] > bands[b] ? out[b] : bands[b] * 0.85 + out[b] * 0.15 }
    lock.unlock()
  }
}


// Speech for car commands, ported from Boss's MTBVoice plugin. Restores the audio session afterwards.
final class VoiceSession {
  private var done: ((String, String?) -> Void)?
  private var engine: AVAudioEngine?
  private var request: SFSpeechAudioBufferRecognitionRequest?
  private var task: SFSpeechRecognitionTask?
  private var recognizer: SFSpeechRecognizer?
  private var deadline: DispatchWorkItem?
  private var hardDeadline: DispatchWorkItem?
  private var tapInstalled = false
  private var previous: (AVAudioSession.Category, AVAudioSession.Mode, AVAudioSession.CategoryOptions)?

  func listen(_ callback: @escaping (String, String?) -> Void) {
    if done != nil { callback("busy", nil); return }
    if UIApplication.shared.applicationState == .background { callback("cancelled", nil); return }
    done = callback
    SFSpeechRecognizer.requestAuthorization { status in
      DispatchQueue.main.async {
        guard self.done != nil else { return }
        guard status == .authorized else { self.finish("speech-denied"); return }
        AVAudioSession.sharedInstance().requestRecordPermission { allowed in
          DispatchQueue.main.async {
            guard self.done != nil else { return }
            guard allowed else { self.finish("mic-denied"); return }
            self.begin()
          }
        }
      }
    }
  }

  private func begin() {
    guard let speech = SFSpeechRecognizer(locale: Locale(identifier: "pl-PL")), speech.isAvailable else { finish("unavailable"); return }
    let audio = AVAudioSession.sharedInstance()
    previous = (audio.category, audio.mode, audio.categoryOptions)
    do {
      try audio.setCategory(.playAndRecord, mode: .default, options: [.defaultToSpeaker, .allowBluetooth, .allowBluetoothA2DP])
      try audio.setActive(true)
      let input = AVAudioEngine()
      engine = input
      let format = input.inputNode.outputFormat(forBus: 0)
      guard format.sampleRate > 0, format.channelCount > 0 else { finish("unavailable"); return }
      let buffer = SFSpeechAudioBufferRecognitionRequest()
      buffer.shouldReportPartialResults = true
      buffer.taskHint = .confirmation
      if speech.supportsOnDeviceRecognition { buffer.requiresOnDeviceRecognition = true }
      request = buffer
      recognizer = speech
      input.inputNode.installTap(onBus: 0, bufferSize: 1024, format: format) { pcm, _ in buffer.append(pcm) }
      tapInstalled = true
      task = speech.recognitionTask(with: buffer) { [weak self] result, error in
        DispatchQueue.main.async {
          guard let self = self, self.done != nil else { return }
          if let result = result, result.isFinal { self.finish("ok", phrase: result.bestTranscription.formattedString) }
          else if error != nil { self.finish("recognition-error") }
        }
      }
      input.prepare()
      try input.start()
      let endInput = DispatchWorkItem { [weak self] in self?.stopInput(); self?.request?.endAudio() }
      deadline = endInput
      DispatchQueue.main.asyncAfter(deadline: .now() + 6, execute: endInput)
      let timeout = DispatchWorkItem { [weak self] in self?.finish("timeout") }
      hardDeadline = timeout
      DispatchQueue.main.asyncAfter(deadline: .now() + 8, execute: timeout)
    } catch { finish("audio-error") }
  }

  private func stopInput() {
    engine?.stop()
    if tapInstalled { engine?.inputNode.removeTap(onBus: 0); tapInstalled = false }
    engine = nil
  }

  func finish(_ status: String, phrase: String? = nil) {
    guard let cb = done else { return }
    done = nil
    deadline?.cancel(); deadline = nil
    hardDeadline?.cancel(); hardDeadline = nil
    stopInput()
    request?.endAudio(); request = nil
    task?.cancel(); task = nil; recognizer = nil
    if let old = previous {
      previous = nil
      let audio = AVAudioSession.sharedInstance()
      try? audio.setCategory(old.0, mode: old.1, options: old.2)
      try? audio.setActive(true)
    }
    cb(status, phrase)
  }
}


// Port of Boss's computeBeat (src/beatCompute.js + beatGrid.js + beatStructure.js), same constants.
enum BeatAnalyser {
  static let bandHz: [Double] = [55, 110, 220, 440, 880, 1600, 2800, 3700]

  static func decode(_ path: String) -> [Float]? {
    let url = path.hasPrefix("file://") ? URL(string: path)! : URL(fileURLWithPath: path)
    guard let file = try? AVAudioFile(forReading: url),
          let out = AVAudioFormat(commonFormat: .pcmFormatFloat32, sampleRate: 8000, channels: 1, interleaved: false),
          let conv = AVAudioConverter(from: file.processingFormat, to: out) else { return nil }
    let inCap: AVAudioFrameCount = 32768
    guard let inBuf = AVAudioPCMBuffer(pcmFormat: file.processingFormat, frameCapacity: inCap) else { return nil }
    var pcm = [Float](); pcm.reserveCapacity(Int(Double(file.length) * 8000 / file.processingFormat.sampleRate) + 1024)
    var done = false
    while true {
      guard let outBuf = AVAudioPCMBuffer(pcmFormat: out, frameCapacity: 8192) else { return nil }
      var err: NSError?
      let st = conv.convert(to: outBuf, error: &err) { _, status in
        if done { status.pointee = .endOfStream; return nil }
        do { try file.read(into: inBuf, frameCount: inCap) } catch { done = true; status.pointee = .endOfStream; return nil }
        if inBuf.frameLength == 0 { done = true; status.pointee = .endOfStream; return nil }
        status.pointee = .haveData; return inBuf
      }
      if let ch = outBuf.floatChannelData, outBuf.frameLength > 0 { pcm.append(contentsOf: UnsafeBufferPointer(start: ch[0], count: Int(outBuf.frameLength))) }
      if st == .endOfStream || st == .error || (outBuf.frameLength == 0 && done) { break }
    }
    return pcm.isEmpty ? nil : pcm
  }

  // biquad (WebAudio formulas, as Boss) -> RMS per 20 ms frame
  static func filterRms(_ x: [Float], rate: Double, type: String, hz: Double, q: Double = 1) -> [Float] {
    let frame = max(1, Int((rate * 0.02).rounded()))
    let omega = 2 * Double.pi * min(hz, rate * 0.499) / rate, c = cos(omega), sn = sin(omega)
    let alpha = sn / (2 * (type == "bandpass" ? q : pow(10, q / 20)))
    let a0 = 1 + alpha, a1 = -2 * c / a0, a2 = (1 - alpha) / a0
    let b0 = (type == "lowpass" ? (1 - c) / 2 : type == "highpass" ? (1 + c) / 2 : alpha) / a0
    let b1 = type == "bandpass" ? 0 : (type == "lowpass" ? 2 * b0 : -2 * b0), b2 = type == "bandpass" ? -b0 : b0
    let n = x.count / frame
    var out = [Float](repeating: 0, count: n)
    var z1 = 0.0, z2 = 0.0
    x.withUnsafeBufferPointer { p in
      for i in 0..<n {
        var sum = 0.0
        var j = i * frame
        let end = j + frame
        while j < end {
          let v = Double(p[j])
          let y = b0 * v + z1; z1 = b1 * v - a1 * y + z2; z2 = b2 * v - a2 * y; sum += y * y
          j += 1
        }
        out[i] = Float((sum / Double(frame)).squareRoot())
      }
    }
    return out
  }

  static func pct(_ a: [Float], _ q: Double) -> Float {
    let s = a.sorted(); let i = Int(floor(Double(s.count) * q))
    return i < s.count && s[i] != 0 ? s[i] : 1e-6
  }

  static func grid(_ env: [Float], hz: Double = 50) -> [String: Double]? {
    let n = env.count
    if n < Int(hz * 12) { return nil }
    let length = min(n, Int((hz * 32).rounded()))
    let start = min(Int(floor(Double(n) * 0.12)), n - length)
    var x = [Double](repeating: 0, count: length); var mean = 0.0
    for i in 0..<length { x[i] = max(0, Double(env[start + i])); mean += x[i] }
    mean /= Double(length); if mean < 0.001 { return nil }
    for i in 0..<length { x[i] -= mean }
    let minLag = Int(ceil(hz * 60 / 175)), maxLag = Int(floor(hz * 60 / 75))
    var scores = [Int: Double]()
    for lag in minLag...maxLag {
      var sum = 0.0, a = 0.0, b = 0.0
      for i in lag..<length { let u = x[i], v = x[i - lag]; sum += u * v; a += u * u; b += v * v }
      let d = (a * b).squareRoot(); scores[lag] = sum / (d == 0 ? 1 : d)
    }
    var bestLag = 0, best = -Double.infinity
    for lag in minLag...maxLag { let v = scores[lag]!; let score = v + 0.015 * (1 - abs(120 - hz * 60 / Double(lag)) / 60); if score > best { best = score; bestLag = lag } }
    let confidence = scores[bestLag] ?? 0
    if confidence < 0.25 { return nil }
    var shift = 0.0
    if let l = scores[bestLag - 1], let r = scores[bestLag + 1], abs(l - 2 * confidence + r) > 1e-6 { shift = max(-0.5, min(0.5, 0.5 * (l - r) / (l - 2 * confidence + r))) }
    let period = (Double(bestLag) + shift) / hz
    let bins = max(8, Int((period * hz).rounded()))
    var phases = [Double](repeating: 0, count: bins)
    for i in 0..<length {
      let v = max(0, x[i]); let pos = (Double(start + i) / hz).truncatingRemainder(dividingBy: period) / period
      phases[min(bins - 1, Int(floor(pos * Double(bins))))] += v
    }
    var peak = 0; for i in 1..<bins where phases[i] > phases[peak] { peak = i }
    let all = phases.reduce(0, +)
    if all == 0 || phases[peak] / all < 1.6 / Double(bins) { return nil }
    return ["bpm": 60 / period, "period": period, "confidence": confidence]
  }

  static func structure(_ bands: [[Float]], _ env: [Float], hz: Double = 50) -> [String: Any]? {
    let n = min(env.count, bands.map { $0.count }.min() ?? 0)
    if n < Int(hz * 10) { return nil }
    let step = max(Int(hz.rounded()), Int(ceil(Double(n) / 1200))), count = Int(ceil(Double(n) / Double(step)))
    var energy = [Double](repeating: 0, count: count)
    for k in 0..<count {
      let start = k * step, end = min(n, start + step)
      var sum = 0.0, samples = 0, i = start
      while i < end { var e = 0.0; for b in bands { e += Double(b[i]) }; sum += e / Double(bands.count); samples += 1; i += 2 }
      energy[k] = sum / Double(max(1, samples))
    }
    var sm = [Double](repeating: 0, count: count)
    for i in 0..<count { let v = energy[i]; sm[i] = (v * 2 + (i > 0 ? energy[i - 1] : v) + (i < count - 1 ? energy[i + 1] : v)) / 4 }
    let sorted = sm.sorted()
    let lo = sorted[Int(floor(Double(count - 1) * 0.15))], hi = sorted[Int(floor(Double(count - 1) * 0.85))]
    let spread = hi - lo, relative = spread >= 0.09
    let level = sm.map { max(0, min(1, relative ? ($0 - lo) / spread : $0)) }
    let total = Double(n) / hz, edge = min(12, total * 0.16)
    var labels = [String]()
    for i in 0..<count {
      let e = level[i], rise = sm[min(count - 1, i + 2)] - sm[max(0, i - 2)]
      var label = "steady"
      if relative {
        if e < 0.28 { label = Double(i * step) / hz < edge ? "intro" : Double((count - i) * step) / hz < edge ? "outro" : "break" }
        else if rise > max(0.06, spread * 0.24) && e < 0.83 { label = "build" }
        else if e > 0.75 { label = "peak" }
      }
      labels.append(label)
    }
    if count > 2 { for i in 1..<(count - 1) where labels[i - 1] == labels[i + 1] && labels[i] != labels[i - 1] { labels[i] = labels[i - 1] } }
    var sections = [[String: Any]]()
    for i in 0..<count {
      let end = Double(min(n, (i + 1) * step)) / hz
      if let last = sections.last, (last["kind"] as? String) == labels[i] { sections[sections.count - 1]["end"] = end }
      else { sections.append(["kind": labels[i], "start": Double(i * step) / hz, "end": end]) }
    }
    return ["duration": total, "sections": sections]
  }

  static func q8(_ a: [Float]) -> String {
    Data(a.map { UInt8(max(0, min(255, ($0 * 255).rounded()))) }).base64EncodedString()
  }

  static func analyse(path: String) -> [String: Any]? {
    guard let pcm = decode(path) else { return nil }
    let rate = 8000.0
    let bass = filterRms(pcm, rate: rate, type: "lowpass", hz: 150)
    var bands = [[Float]]()
    for hz in bandHz {
      var e = filterRms(pcm, rate: rate, type: hz < 100 ? "lowpass" : hz > 3500 ? "highpass" : "bandpass", hz: hz, q: 1.1)
      let p = pct(e, 0.985)
      for i in 0..<e.count { e[i] = min(1, powf(e[i] / p, 0.8)) }
      bands.append(e)
    }
    let n = bass.count, W = 200
    var pre = [Double](repeating: 0, count: n + 1)
    for i in 0..<n { var e = 0.0; for b in bands { e += Double(b[i]) }; pre[i + 1] = pre[i] + e }
    func avg(_ a: Int, _ b: Int) -> Double { let lo = max(0, a), hi = min(n, b); return (pre[hi] - pre[lo]) / Double(max(1, hi - lo)) }
    var best = -1.0, bestI = -1
    var i = Int(floor(Double(n) * 0.12))
    while Double(i) < Double(n) * 0.85 { let jump = avg(i, i + W) - avg(i - W, i), score = jump + avg(i, i + W) * 0.25; if score > best { best = score; bestI = i }; i += 10 }
    let drop: Any = bestI > 0 ? Double(bestI) / 50 : NSNull()
    var env = [Float](repeating: 0, count: n); var a = Double(bass.first ?? 0)
    for k in 0..<n { a = a * 0.96 + Double(bass[k]) * 0.04; env[k] = Float(max(0, Double(bass[k]) - a * 1.08)) }
    let p = pct(env, 0.97)
    for k in 0..<n { env[k] = min(1, env[k] / p) }
    let g = grid(env)
    let bpm: Any = (g?["bpm"]).map { $0 as Any } ?? NSNull()
    let st: Any = structure(bands, env).map { $0 as Any } ?? NSNull()
    return ["drop": drop, "bpm": bpm, "structure": st, "env": q8(env), "bands": bands.map { q8($0) }]
  }
}
