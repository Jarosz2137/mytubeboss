import Foundation
import UIKit
import AVFoundation
import Speech
import Capacitor

// One explicitly requested, bounded speech session. No background listening.
@objc(MTBVoicePlugin)
public class MTBVoicePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "MTBVoicePlugin"
    public let jsName = "MTBVoice"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "listen", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stop", returnType: CAPPluginReturnPromise)
    ]
    private var call: CAPPluginCall?
    private var token: String?
    private var engine: AVAudioEngine?
    private var request: SFSpeechAudioBufferRecognitionRequest?
    private var task: SFSpeechRecognitionTask?
    private var recognizer: SFSpeechRecognizer?
    private var deadline: DispatchWorkItem?
    private var hardDeadline: DispatchWorkItem?
    private var tapInstalled = false
    private var previousSession: (AVAudioSession.Category, AVAudioSession.Mode, AVAudioSession.CategoryOptions)?
    private var observers: [NSObjectProtocol] = []

    public override func load() {
        let center = NotificationCenter.default
        observers.append(center.addObserver(forName: UIApplication.didEnterBackgroundNotification, object: nil, queue: .main) { [weak self] _ in
            self?.finish("cancelled")
        })
        observers.append(center.addObserver(forName: AVAudioSession.interruptionNotification, object: nil, queue: .main) { [weak self] note in
            if (note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt) == AVAudioSession.InterruptionType.began.rawValue {
                self?.finish("interrupted")
            }
        })
    }

    deinit { for observer in observers { NotificationCenter.default.removeObserver(observer) } }

    private func valid(_ id: String) -> Bool { token == id && call != nil }

    @objc func listen(_ incoming: CAPPluginCall) {
        guard let id = incoming.getString("token"), !id.isEmpty else { incoming.reject("Missing session"); return }
        DispatchQueue.main.async {
            guard self.call == nil else { incoming.resolve(["status":"busy"]); return }
            guard UIApplication.shared.applicationState != .background else { incoming.resolve(["status":"cancelled"]); return }
            self.call = incoming
            self.token = id
            // Permission dialogs can make the app briefly inactive. Only backgrounding cancels.
            SFSpeechRecognizer.requestAuthorization { status in
                DispatchQueue.main.async {
                    guard self.valid(id) else { return }
                    guard status == .authorized else { self.finish("speech-denied"); return }
                    AVAudioSession.sharedInstance().requestRecordPermission { allowed in
                        DispatchQueue.main.async {
                            guard self.valid(id) else { return }
                            guard allowed else { self.finish("mic-denied"); return }
                            self.begin(id)
                        }
                    }
                }
            }
        }
    }

    private func begin(_ id: String) {
        guard valid(id), UIApplication.shared.applicationState != .background else { finish("cancelled"); return }
        guard let speech = SFSpeechRecognizer(locale: Locale(identifier: "pl-PL")), speech.isAvailable else { finish("unavailable"); return }
        let audio = AVAudioSession.sharedInstance()
        previousSession = (audio.category, audio.mode, audio.categoryOptions)
        do {
            // Keep playback allowed while using the microphone. Restore the exact previous category afterwards.
            try audio.setCategory(.playAndRecord, mode: .default, options: [.defaultToSpeaker, .allowBluetooth, .allowBluetoothA2DP])
            try audio.setActive(true)
            let inputEngine = AVAudioEngine()
            engine = inputEngine
            let input = inputEngine.inputNode
            let format = input.outputFormat(forBus: 0)
            guard format.sampleRate > 0, format.channelCount > 0 else { finish("unavailable"); return }
            let buffer = SFSpeechAudioBufferRecognitionRequest()
            buffer.shouldReportPartialResults = true
            buffer.taskHint = .confirmation
            if speech.supportsOnDeviceRecognition { buffer.requiresOnDeviceRecognition = true }
            request = buffer
            recognizer = speech
            input.installTap(onBus: 0, bufferSize: 1024, format: format) { pcm, _ in buffer.append(pcm) }
            tapInstalled = true
            task = speech.recognitionTask(with: buffer) { [weak self] result, error in
                DispatchQueue.main.async {
                    guard let self = self, self.valid(id) else { return }
                    if let result = result, result.isFinal {
                        self.finish("ok", phrase: result.bestTranscription.formattedString)
                    } else if error != nil { self.finish("recognition-error") }
                }
            }
            inputEngine.prepare()
            try inputEngine.start()
            // End input at six seconds, allow up to two seconds for a final transcription.
            let endInput = DispatchWorkItem { [weak self] in
                guard let self = self, self.valid(id) else { return }
                self.stopInput()
                self.request?.endAudio()
            }
            deadline = endInput
            DispatchQueue.main.asyncAfter(deadline: .now()+6, execute: endInput)
            let timeout = DispatchWorkItem { [weak self] in
                guard let self = self, self.valid(id) else { return }
                self.finish("timeout")
            }
            hardDeadline = timeout
            DispatchQueue.main.asyncAfter(deadline: .now()+8, execute: timeout)
        } catch { finish("audio-error") }
    }

    private func stopInput() {
        engine?.stop()
        if tapInstalled { engine?.inputNode.removeTap(onBus: 0); tapInstalled = false }
        engine = nil
    }

    private func finish(_ status: String, phrase: String? = nil) {
        guard let pending = call else { return }
        call = nil; token = nil
        deadline?.cancel(); deadline = nil
        hardDeadline?.cancel(); hardDeadline = nil
        stopInput()
        request?.endAudio(); request = nil
        task?.cancel(); task = nil; recognizer = nil
        if let old = previousSession {
            previousSession = nil
            let audio = AVAudioSession.sharedInstance()
            do {
                try audio.setCategory(old.0, mode: old.1, options: old.2)
                try audio.setActive(true)
            } catch { NSLog("[MTBVoice] Could not restore audio session") }
        }
        var result: [String:Any] = ["status":status]
        if let phrase = phrase { result["phrase"] = phrase }
        pending.resolve(result)
    }

    @objc func stop(_ incoming: CAPPluginCall) {
        DispatchQueue.main.async {
            if let id = incoming.getString("token"), self.valid(id) { self.finish("cancelled") }
            incoming.resolve()
        }
    }
}
