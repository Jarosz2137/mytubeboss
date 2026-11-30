export type DripAudioInfo = {
  engine: 'AVAudioEngine' | 'Media3' | 'web';
  platform: 'ios' | 'android' | 'web';
  moduleVersion: number;
  sampleRate: number;
};

export type DripAudioState = 'sessionReady' | 'ready' | 'playing' | 'paused' | 'ended' | 'stopped';

export type NowPlayingMeta = { title?: string; artist?: string; album?: string; artwork?: string };

export type DripAudioModuleEvents = {
  onState: (params: { state: DripAudioState; position: number; duration: number }) => void;
  /** Lock screen, headphones and interruptions. Play/pause/seek were already applied natively. */
  onRemote: (params: { command: 'play' | 'pause' | 'next' | 'previous' | 'seek' | 'interrupted' | 'resumeAllowed'; position?: number }) => void;
};
