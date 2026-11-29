export type DripAudioInfo = {
  engine: 'AVAudioEngine' | 'Media3' | 'web';
  platform: 'ios' | 'android' | 'web';
  moduleVersion: number;
  sampleRate: number;
};

export type DripAudioState = 'sessionReady';

export type DripAudioModuleEvents = {
  onState: (params: { state: DripAudioState }) => void;
};
