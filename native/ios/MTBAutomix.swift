import Foundation
import AVFoundation
import Capacitor
import UIKit

// Experimental native audio route. The web player remains the default.
@objc(MTBAutomixPlugin)
public class MTBAutomixPlugin: CAPPlugin, CAPBridgedPlugin, AVAudioPlayerDelegate {
    public let identifier = "MTBAutomixPlugin"
    public let jsName = "MTBAutomix"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "prepare", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "control", returnType: CAPPluginReturnPromise)
    ]
    private struct Grid {
        let period: Double
        let phase: Double
        let confidence: Double
    }
    private final class Deck {
        let id: String
        let url: URL
        let player: AVAudioPlayer
        let intro: Grid?
        let outro: Grid?
        init(id: String, url: URL, player: AVAudioPlayer, intro: Grid?, outro: Grid?) {
            self.id = id; self.url = url; self.player = player; self.intro = intro; self.outro = outro
        }
        deinit { player.stop(); try? FileManager.default.removeItem(at: url) }
    }
    private let worker = DispatchQueue(label: "mtb.automix.prepare", qos: .userInitiated)
    private var primary: Deck?
    private var standby: Deck?
    private var session = ""
    private var prepareRevision = 0
    private var ticker: Timer?
    private var fadeStart: Double?
    private var fadeDuration = 2.0
    private var plan: (start: Double, rate: Float, synced: Bool)?
    private var lastReport: TimeInterval = 0
    private var observers: [NSObjectProtocol] = []

    public override func load() {
        let center = NotificationCenter.default
        observers.append(center.addObserver(forName: AVAudioSession.interruptionNotification, object: nil, queue: .main) { [weak self] note in
            guard let self = self, let raw = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt,
                  raw == AVAudioSession.InterruptionType.began.rawValue else { return }
            self.cancelFade()
            self.primary?.player.pause()
            self.ticker?.invalidate(); self.ticker=nil
            self.emit("pause")
        })
        observers.append(center.addObserver(forName: AVAudioSession.routeChangeNotification, object: nil, queue: .main) { [weak self] _ in
            self?.cancelFade()
        })
        observers.append(center.addObserver(forName: UIApplication.didEnterBackgroundNotification, object: nil, queue: .main) { [weak self] _ in
            self?.cancelFade()
        })
        observers.append(center.addObserver(forName: ProcessInfo.thermalStateDidChangeNotification, object: nil, queue: .main) { [weak self] _ in
            if ProcessInfo.processInfo.thermalState.rawValue >= ProcessInfo.ThermalState.serious.rawValue { self?.cancelFade() }
        })
    }
    deinit {
        ticker?.invalidate()
        for o in observers { NotificationCenter.default.removeObserver(o) }
    }

    // Decode at most 18 seconds at either end for tempo/phase. Use all channels' absolute energy.
    // Confidence is deliberately conservative; uncertain pairs use an ordinary 2s fade.
    private func grid(_ url: URL, tail: Bool) -> Grid? {
        guard let file = try? AVAudioFile(forReading: url) else { return nil }
        let format = file.processingFormat
        let rate = format.sampleRate
        guard rate.isFinite, rate > 0, rate <= 192000, format.channelCount > 0, format.channelCount <= 8 else { return nil }
        let step = max(1, Int(rate / 50))
        let count = min(Int64(rate * 18), file.length)
        guard count >= Int64(rate * 9) else { return nil }
        let offset = tail ? file.length - count : 0
        file.framePosition = offset
        guard let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(step * 10)) else { return nil }
        var energies = [Double]()
        var filtered = Array(repeating: 0.0, count: Int(format.channelCount))
        let alpha = 1 - exp(-2 * Double.pi * 150 / rate)
        var remaining = count
        while remaining >= Int64(step) {
            let frames = min(Int64(step * 10), remaining)
            do { try file.read(into: buffer, frameCount: AVAudioFrameCount(frames)) } catch { return nil }
            guard let channels = buffer.floatChannelData, buffer.frameLength > 0 else { return nil }
            let actual = Int(buffer.frameLength)
            for start in stride(from: 0, to: actual - step + 1, by: step) {
                var sum = 0.0
                for c in 0..<Int(format.channelCount) {
                    var v = filtered[c]
                    for i in start..<(start + step) {
                        v += alpha * (Double(channels[c][i]) - v)
                        sum += v*v
                    }
                    filtered[c] = v
                }
                energies.append(sqrt(sum / Double(step * Int(format.channelCount))))
            }
            remaining -= Int64(actual)
        }
        guard energies.count >= 400 else { return nil }
        var onset = [Double](), avg = energies[0]
        for e in energies {
            avg = avg * 0.96 + e * 0.04
            onset.append(max(0, e - avg * 1.08))
        }
        let mean = onset.reduce(0,+) / Double(onset.count)
        guard mean > 0.0001 else { return nil }
        let x = onset.map { $0 - mean }
        var bestLag = 0, bestScore = -Double.infinity, bestCorr = 0.0
        var correlations = [Int: Double]()
        for lag in 18...40 {
            var xy = 0.0, xx = 0.0, yy = 0.0
            for i in lag..<x.count { let a = x[i], b = x[i-lag]; xy += a*b; xx += a*a; yy += b*b }
            let corr = xy / max(1e-12, sqrt(xx*yy))
            correlations[lag] = corr
            let score = corr + 0.015 * (1 - abs(120 - 3000/Double(lag))/60)
            if score > bestScore { bestScore = score; bestLag = lag; bestCorr = corr }
        }
        guard bestLag > 0, bestCorr >= 0.38 else { return nil }
        var shift = 0.0
        if let l = correlations[bestLag-1], let rr = correlations[bestLag+1] {
            let den = l - 2*bestCorr + rr
            if abs(den) > 1e-6 { shift = max(-0.5,min(0.5,0.5*(l-rr)/den)) }
        }
        let period = (Double(bestLag)+shift)*Double(step)/rate
        let bins = max(8,bestLag)
        var phases = Array(repeating: 0.0, count: bins)
        for i in onset.indices {
            let time = (Double(offset)+Double(i*step))/rate
            let phase = time.truncatingRemainder(dividingBy: period)/period
            phases[min(bins-1,Int(phase*Double(bins)))] += onset[i]
        }
        guard let peak = phases.indices.max(by: { phases[$0] < phases[$1] }) else { return nil }
        let total = phases.reduce(0,+)
        guard total > 0, phases[peak]/total > 1.5/Double(bins) else { return nil }
        return Grid(period: period, phase: (Double(peak)+0.5)*period/Double(bins), confidence: bestCorr)
    }

    private func makeDeck(_ id: String, _ encoded: String) throws -> Deck {
        guard encoded.count <= 12 * 1024 * 1024, let data = Data(base64Encoded: encoded), data.count > 0, data.count <= 8*1024*1024 else {
            throw NSError(domain:"MTBAutomix",code:1,userInfo:[NSLocalizedDescriptionKey:"Invalid or oversized audio"])
        }
        let url = FileManager.default.temporaryDirectory.appendingPathComponent("mtb-mix-"+UUID().uuidString+".m4a")
        do {
            try data.write(to: url, options: .atomic)
            let player = try AVAudioPlayer(contentsOf: url)
            guard player.duration.isFinite, player.duration >= 5 else { throw NSError(domain:"MTBAutomix",code:2,userInfo:nil) }
            player.enableRate = true; player.volume = 1
            guard player.prepareToPlay() else { throw NSError(domain:"MTBAutomix",code:3,userInfo:nil) }
            let intro = self.grid(url,tail:false), outro = self.grid(url,tail:true)
            return Deck(id:id,url:url,player:player,intro:intro,outro:outro)
        } catch { try? FileManager.default.removeItem(at:url); throw error }
    }

    @objc func start(_ call: CAPPluginCall) {
        guard let token=call.getString("session"), let id=call.getString("id"), let data=call.getString("audio") else { call.reject("Missing audio"); return }
        let position = max(0,call.getDouble("position") ?? 0)
        DispatchQueue.main.async {
            self.stopAll()
            self.session = token
            self.worker.async {
                do {
                    let deck = try self.makeDeck(id,data)
                    DispatchQueue.main.async {
                        guard self.session == token else { call.reject("Cancelled"); return }
                        do { try AVAudioSession.sharedInstance().setActive(true) } catch { call.reject("Audio session unavailable"); return }
                        deck.player.delegate=self
                        deck.player.currentTime=min(position,max(0,deck.player.duration-0.05))
                        self.primary=deck
                        guard deck.player.play() else { self.stopAll(); call.reject("Native playback failed"); return }
                        self.startTicker(); self.emit("playing")
                        call.resolve(self.snapshot())
                    }
                } catch { DispatchQueue.main.async { if self.session==token { self.stopAll() }; call.reject(error.localizedDescription) } }
            }
        }
    }

    @objc func prepare(_ call: CAPPluginCall) {
        guard let token=call.getString("session"), let id=call.getString("id"), let data=call.getString("audio") else { call.reject("Missing audio"); return }
        DispatchQueue.main.async {
            guard self.session==token, self.primary != nil else { call.reject("Inactive session"); return }
            self.clearNext()
            let revision=self.prepareRevision
            self.worker.async {
                do {
                    let deck=try self.makeDeck(id,data)
                    DispatchQueue.main.async {
                        guard self.session==token,self.prepareRevision==revision,self.primary != nil else { call.reject("Cancelled"); return }
                        deck.player.delegate=self; self.standby=deck; self.plan=self.makePlan()
                        call.resolve(["duration":deck.player.duration,"synced":self.plan?.synced ?? false])
                    }
                } catch { DispatchQueue.main.async { call.reject(error.localizedDescription) } }
            }
        }
    }

    private func makePlan() -> (start: Double, rate: Float, synced: Bool)? {
        guard let a=primary, let b=standby, a.player.duration>=8, b.player.duration>=8 else { return nil }
        let end=a.player.duration
        if let x=a.outro, let y=b.intro {
            let ratio=y.period/x.period
            if abs(ratio-1)<=0.06 {
                let desired=end-2
                let beat=x.phase+round((desired-x.phase)/x.period)*x.period
                let start=beat-y.phase/ratio
                if end-start>=1.4 && end-start<=2.6 {
                    return (start,Float(ratio),true)
                }
            }
        }
        return (end-2,1,false)
    }

    private func canOverlap() -> Bool {
        guard UIApplication.shared.applicationState == .active else { return false }
        let info=ProcessInfo.processInfo
        guard info.thermalState.rawValue < ProcessInfo.ThermalState.serious.rawValue, !info.isLowPowerModeEnabled else { return false }
        return !AVAudioSession.sharedInstance().currentRoute.outputs.contains(where: { $0.portType == .airPlay })
    }

    private func startTicker() {
        ticker?.invalidate()
        let timer=Timer(timeInterval:0.05,repeats:true) { [weak self] _ in self?.tick() }
        RunLoop.main.add(timer,forMode:.common); ticker=timer
    }
    private func tick() {
        guard let a=primary else { return }
        if let start=fadeStart, let b=standby {
            if !canOverlap() { cancelFade() }
            else {
                let p=max(0,min(1,(a.player.deviceCurrentTime-start)/fadeDuration))
                a.player.volume=Float(cos(p * Double.pi/2)) * 0.82
                b.player.volume=Float(sin(p * Double.pi/2)) * 0.82
                if p>=1 { promote() }
            }
        } else if a.player.isPlaying, let b=standby, let p=plan, canOverlap(), a.player.currentTime>=p.start-0.10, a.player.currentTime<=p.start+0.12 {
            let delay=max(0.035,p.start-a.player.currentTime)
            let start=a.player.deviceCurrentTime+delay
            fadeDuration=max(0.3,a.player.duration-a.player.currentTime-delay)
            b.player.currentTime=0; b.player.rate=p.rate; b.player.volume=0
            if b.player.play(atTime:start) { fadeStart=start; emit("mix",extra:["overlap":fadeDuration,"synced":p.synced,"rate":Double(p.rate)]) }
        }
        let now=ProcessInfo.processInfo.systemUptime
        if now-lastReport>=0.25 { lastReport=now; emit("time") }
    }
    private func cancelFade() {
        if fadeStart != nil {
            standby?.player.stop(); standby?.player.currentTime=0; standby?.player.rate=1; standby?.player.volume=1
            primary?.player.volume=1; fadeStart=nil
        }
    }
    private func clearNext() {
        cancelFade(); prepareRevision+=1; standby=nil; plan=nil
    }
    private func promote() {
        guard let b=standby else { return }
        primary?.player.stop()
        primary=b; standby=nil; plan=nil; fadeStart=nil; prepareRevision+=1
        b.player.rate=1; b.player.setVolume(1,fadeDuration:0.08)
        emit("advance")
    }
    public func audioPlayerDidFinishPlaying(_ player: AVAudioPlayer, successfully flag: Bool) {
        guard primary?.player === player else { return }
        if let b=standby, flag {
            if fadeStart != nil { promote() }
            else {
                b.player.currentTime=0;b.player.rate=1;b.player.volume=1
                if b.player.play() { promote() } else { emit("ended") }
            }
        } else { ticker?.invalidate();ticker=nil;emit(flag ? "ended" : "error") }
    }
    private func snapshot() -> [String:Any] {
        let p=primary?.player
        return ["session":session,"id":primary?.id ?? "", "position":p?.currentTime ?? 0,"duration":p?.duration ?? 0,"playing":p?.isPlaying ?? false]
    }
    private func emit(_ kind: String,extra:[String:Any]=[:]) {
        guard !session.isEmpty else { return }
        var value=snapshot(); value["event"]=kind
        for (k,v) in extra { value[k]=v }
        notifyListeners("state",data:value)
    }
    private func stopAll() {
        clearNext();primary=nil;ticker?.invalidate();ticker=nil;session=""
    }
    @objc func control(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard self.session==call.getString("session"), !self.session.isEmpty else { call.resolve();return }
            switch call.getString("action") ?? "" {
            case "stop": self.stopAll()
            case "clearNext": self.clearNext()
            case "pause": self.cancelFade();self.primary?.player.pause();self.ticker?.invalidate();self.ticker=nil;self.emit("pause")
            case "play": if self.primary?.player.play()==true {self.startTicker();self.emit("playing")}
            case "rate":
                self.clearNext()
                if let p=self.primary?.player {p.rate=Float(max(0.5,min(2,call.getDouble("position") ?? 1)))}
            case "seek":
                self.cancelFade()
                if let p=self.primary?.player {p.currentTime=max(0,min(p.duration,call.getDouble("position") ?? 0));self.emit("seeked")}
            case "status": break
            default: call.reject("Unknown action");return
            }
            call.resolve(self.snapshot())
        }
    }
}
