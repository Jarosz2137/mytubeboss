import ExpoModulesCore
import AVFoundation
import MediaPlayer
import UIKit

// Dripring native audio engine (iOS), step 3 of docs/NATIVE-PLAN.md.
// AVAudioEngine + AVAudioPlayerNode playing local files (the engine downloads whole tracks),
// background playback, lock screen / Control Center, headphones and interruptions.
// EQ, Automix and the BEAT tap hang off this same graph in later steps.
public class DripAudioModule: Module {
  private let engine = AVAudioEngine()
  private let node = AVAudioPlayerNode()
  private var file: AVAudioFile?
  private var sampleRate: Double = 44100
  private var lengthFrames: AVAudioFramePosition = 0
  private var segmentStart: AVAudioFramePosition = 0   // frame where the current segment began
  private var pausedAt: AVAudioFramePosition = 0       // position kept while paused
  private var generation = 0                           // ignores completions of replaced segments
  private var wired = false
  private var observersAdded = false
  private var remoteAdded = false
  private var nowPlaying: [String: Any] = [:]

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

    Function("info") { () -> [String: Any] in
      return [
        "engine": "AVAudioEngine",
        "platform": "ios",
        "moduleVersion": 2,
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
          self.generation += 1
          self.node.stop()
          self.file = f
          self.sampleRate = f.processingFormat.sampleRate
          self.lengthFrames = f.length
          self.segmentStart = 0
          self.pausedAt = 0
          self.engine.disconnectNodeOutput(self.node)
          self.engine.connect(self.node, to: self.engine.mainMixerNode, format: f.processingFormat)
          if !self.engine.isRunning { try self.engine.start() }
          self.schedule(from: 0)
          if let meta = meta { self.setNowPlayingInfo(meta) }
          self.updateNowPlayingTime(rate: 0)
          self.emit("ready")
        } catch { failure = error }
      }
      if let failure = failure { throw failure }
      return self.duration
    }

    AsyncFunction("play") { () -> Void in
      guard self.file != nil else { return }
      try self.activateSession()
      if !self.engine.isRunning { try self.engine.start() }
      if self.position >= self.duration - 0.05 { self.seekTo(0) }
      self.node.play()
      self.updateNowPlayingTime(rate: 1)
      self.emit("playing")
    }.runOnQueue(.main)

    AsyncFunction("pause") { () -> Void in
      self.pauseInternal()
    }.runOnQueue(.main)

    AsyncFunction("seek") { (seconds: Double) -> Void in
      self.seekTo(seconds)
    }.runOnQueue(.main)

    AsyncFunction("stop") { () -> Void in
      self.generation += 1
      self.node.stop()
      self.file = nil
      self.updateNowPlayingTime(rate: 0)
      self.emit("stopped")
    }.runOnQueue(.main)

    Function("getPosition") { () -> [String: Double] in
      return ["position": self.position, "duration": self.duration, "playing": self.node.isPlaying ? 1 : 0]
    }

    AsyncFunction("setNowPlaying") { (meta: [String: Any]) -> Void in
      self.setNowPlayingInfo(meta)
    }.runOnQueue(.main)

    OnCreate {
      self.addObservers()
      self.addRemoteCommands()
    }
  }

  // MARK: - Session and graph

  private func activateSession() throws {
    let s = AVAudioSession.sharedInstance()
    if s.category != .playback { try s.setCategory(.playback, mode: .default, policy: .longFormAudio, options: []) }
    try s.setActive(true)
  }

  private func wireEngine() {
    if wired { return }
    engine.attach(node)
    wired = true
  }

  // AVAudioFile reads plain m4a/mp3/caf. SABR downloads are fragmented MP4, which it may refuse:
  // then decode once with AVAssetReader into a 16-bit CAF next to the source and play that.
  private func openReadable(_ url: URL) throws -> AVAudioFile {
    if let f = try? AVAudioFile(forReading: url), f.length > 0 { return f }
    let out = url.deletingPathExtension().appendingPathExtension("pcm.caf")
    if FileManager.default.fileExists(atPath: out.path), let f = try? AVAudioFile(forReading: out), f.length > 0 { return f }
    try transcode(url, to: out)
    return try AVAudioFile(forReading: out)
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
        guard let self = self, gen == self.generation else { return }
        self.node.stop()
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
      return min(duration, Double(segmentStart + pt.sampleTime) / sampleRate)
    }
    return Double(pausedAt) / sampleRate
  }

  private func pauseInternal() {
    guard file != nil else { return }
    let pos = position
    let wasPlaying = node.isPlaying
    // Stop + reschedule from the same frame keeps position exact and avoids drift.
    generation += 1
    node.stop()
    pausedAt = AVAudioFramePosition(pos * sampleRate)
    schedule(from: pausedAt)
    updateNowPlayingTime(rate: 0)
    if wasPlaying { emit("paused") }
  }

  private func seekTo(_ seconds: Double) {
    guard file != nil else { return }
    let wasPlaying = node.isPlaying
    generation += 1
    node.stop()
    pausedAt = AVAudioFramePosition(max(0, min(seconds, duration)) * sampleRate)
    schedule(from: pausedAt)
    if wasPlaying { node.play() }
    updateNowPlayingTime(rate: wasPlaying ? 1 : 0)
    emit(wasPlaying ? "playing" : "paused")
  }

  private func emit(_ state: String, _ extra: [String: Any] = [:]) {
    var body: [String: Any] = ["state": state, "position": position, "duration": duration]
    extra.forEach { body[$0.key] = $0.value }
    sendEvent("onState", body)
  }

  // MARK: - Lock screen / Control Center

  private func setNowPlayingInfo(_ meta: [String: Any]) {
    var info: [String: Any] = [:]
    if let t = meta["title"] as? String { info[MPMediaItemPropertyTitle] = t }
    if let a = meta["artist"] as? String { info[MPMediaItemPropertyArtist] = a }
    if let al = meta["album"] as? String { info[MPMediaItemPropertyAlbumTitle] = al }
    info[MPMediaItemPropertyPlaybackDuration] = duration
    nowPlaying = info
    MPNowPlayingInfoCenter.default().nowPlayingInfo = info
    if let s = meta["artwork"] as? String, let url = URL(string: s) {
      URLSession.shared.dataTask(with: url) { [weak self] data, _, _ in
        guard let self = self, let data = data, let img = UIImage(data: data) else { return }
        let art = MPMediaItemArtwork(boundsSize: img.size) { _ in img }
        DispatchQueue.main.async {
          self.nowPlaying[MPMediaItemPropertyArtwork] = art
          var cur = MPNowPlayingInfoCenter.default().nowPlayingInfo ?? [:]
          cur[MPMediaItemPropertyArtwork] = art
          MPNowPlayingInfoCenter.default().nowPlayingInfo = cur
        }
      }.resume()
    }
  }

  private func updateNowPlayingTime(rate: Double) {
    var info = MPNowPlayingInfoCenter.default().nowPlayingInfo ?? nowPlaying
    info[MPNowPlayingInfoPropertyElapsedPlaybackTime] = position
    info[MPMediaItemPropertyPlaybackDuration] = duration
    info[MPNowPlayingInfoPropertyPlaybackRate] = rate
    MPNowPlayingInfoCenter.default().nowPlayingInfo = info
  }

  private func addRemoteCommands() {
    if remoteAdded { return }
    remoteAdded = true
    let c = MPRemoteCommandCenter.shared()
    let send: (String, [String: Any]) -> MPRemoteCommandHandlerStatus = { [weak self] cmd, extra in
      var body: [String: Any] = ["command": cmd]
      extra.forEach { body[$0.key] = $0.value }
      self?.sendEvent("onRemote", body)
      return .success
    }
    // Play/pause act natively at once (works with the JS thread asleep), then JS is told.
    c.playCommand.addTarget { [weak self] _ in
      guard let self = self, self.file != nil else { return .noActionableNowPlayingItem }
      try? self.activateSession()
      if !self.engine.isRunning { try? self.engine.start() }
      self.node.play(); self.updateNowPlayingTime(rate: 1); self.emit("playing")
      return send("play", [:])
    }
    c.pauseCommand.addTarget { [weak self] _ in
      self?.pauseInternal()
      return send("pause", [:])
    }
    c.togglePlayPauseCommand.addTarget { [weak self] _ in
      guard let self = self, self.file != nil else { return .noActionableNowPlayingItem }
      if self.node.isPlaying { self.pauseInternal(); return send("pause", [:]) }
      try? self.activateSession()
      if !self.engine.isRunning { try? self.engine.start() }
      self.node.play(); self.updateNowPlayingTime(rate: 1); self.emit("playing")
      return send("play", [:])
    }
    c.nextTrackCommand.addTarget { _ in send("next", [:]) }
    c.previousTrackCommand.addTarget { _ in send("previous", [:]) }
    c.changePlaybackPositionCommand.addTarget { [weak self] e in
      guard let e = e as? MPChangePlaybackPositionCommandEvent else { return .commandFailed }
      self?.seekTo(e.positionTime)
      return send("seek", ["position": e.positionTime])
    }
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
        self.pauseInternal()
        self.sendEvent("onRemote", ["command": "interrupted"])
      } else if let o = n.userInfo?[AVAudioSessionInterruptionOptionKey] as? UInt,
                AVAudioSession.InterruptionOptions(rawValue: o).contains(.shouldResume) {
        self.sendEvent("onRemote", ["command": "resumeAllowed"])
      }
    }
    nc.addObserver(forName: AVAudioSession.routeChangeNotification, object: nil, queue: .main) { [weak self] n in
      guard let self = self, let raw = n.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt,
            let reason = AVAudioSession.RouteChangeReason(rawValue: raw) else { return }
      // Headphones / Bluetooth gone: pause, like every music app.
      if reason == .oldDeviceUnavailable { self.pauseInternal(); self.sendEvent("onRemote", ["command": "pause"]) }
    }
    nc.addObserver(forName: .AVAudioEngineConfigurationChange, object: engine, queue: .main) { [weak self] _ in
      guard let self = self, self.file != nil else { return }
      // The engine stopped itself (route/format change): resume where we were.
      let pos = self.position, wasPlaying = self.node.isPlaying
      try? self.engine.start()
      self.seekTo(pos)
      if wasPlaying { self.node.play(); self.updateNowPlayingTime(rate: 1) }
    }
  }
}
