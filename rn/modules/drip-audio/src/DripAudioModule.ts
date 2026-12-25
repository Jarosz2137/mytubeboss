import { NativeModule, requireNativeModule } from 'expo';

import { CrossPlan, DripAudioInfo, DripAudioModuleEvents, Fx, NowPlayingMeta } from './DripAudio.types';

declare class DripAudioModule extends NativeModule<DripAudioModuleEvents> {
  info(): DripAudioInfo;
  /** Hardware for the graphics class. Android now; iOS after its next native build. */
  /** Hermes sampling profiler: 'start', then 'stop' returns the trace file path ('' = not available). Android. */
  jsProfile?(cmd: 'start' | 'stop'): string;
  deviceInfo?(): { ramGB: number; cores: number; maxGHz: number; perfClass: number; lowRam: boolean; model: string; sdk?: number };
  prepareSession(): Promise<boolean>;
  /** Loads a local file:// track, ready from the start. Resolves with its duration in seconds. */
  load(uri: string, meta?: NowPlayingMeta): Promise<number>;
  play(): Promise<void>;
  pause(): Promise<void>;
  /** iOS: pause for a track switch, with the audio engine kept alive in the background. */
  hold?(): Promise<void>;
  seek(seconds: number): Promise<void>;
  stop(): Promise<void>;
  /** latency: seconds between rendering and hearing (Bluetooth), iOS. */
  getPosition(): { position: number; duration: number; playing: number; latency?: number };
  setNowPlaying(meta: NowPlayingMeta): Promise<void>;
  otaInfo(): { current: string; bad: string; runtime: string; build: string; boots: number };
  otaSet(build: string, runtime: string): void;
  otaGood(): void;
  /** Android: cap the app window's display rate (0 = the phone's maximum). Not on iOS. */
  setFrameRate?(hz: number): void;
  setRate(rate: number): Promise<void>;
  /** iOS (module 3+): live effects, amounts 0..1, speed with the key like a record; glide in seconds; vinyl 1 = pause runs down. */
  setFx?(fx: Fx): Promise<void>;
  /** iOS (module 3+): fade from the playing track into this file. Resolves with its duration, 0 = didn't happen. */
  crossTo?(uri: string, meta: NowPlayingMeta, o: CrossPlan): Promise<number>;
  /** iOS (module 3+): one thud in the hand, 0..1. */
  thump?(intensity: number, sharpness: number): void;
  /** iOS, from the IPA after 25.12.2026: thuds ahead of time, [seconds from now, intensity, sharpness]; an empty list calls off what waits. */
  thumps?(hits: number[][]): void;
  /** iOS, same IPA: radio. The lock screen says live and has only play and pause. */
  setLive?(on: boolean): void;
  getLevels(): number[];
  listen(): Promise<{ status: string; phrase?: string }>;
  analyseBeat(path: string): Promise<{ drop: number | null; bpm: number | null; structure: { duration: number; sections: { kind: string; start: number; end: number }[] } | null; env: string; bands: string[] } | null>;
  extractPlayer?(playerUrl: string, extractor: string): Promise<string | null>;
  prepare?(uri: string): Promise<boolean>;
  diag(): Promise<{ cpu: number; wall: number; mem: number; battery: number; charging: boolean; thermal: number; lowPower: boolean; foreground: boolean }>;
  stopListening(): Promise<void>;
  /** Android only: the WebView cookie jar (iOS uses @react-native-cookies). */
  cookieGet?(url: string): Promise<string>;
  cookieSet?(url: string, cookie: string): Promise<boolean>;
  cookieClear?(): Promise<boolean>;
}

export default requireNativeModule<DripAudioModule>('DripAudio');
