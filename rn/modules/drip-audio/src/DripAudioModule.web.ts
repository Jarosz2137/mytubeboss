import { registerWebModule, NativeModule } from 'expo';

import { DripAudioInfo, DripAudioModuleEvents } from './DripAudio.types';

class DripAudioModule extends NativeModule<DripAudioModuleEvents> {
  info(): DripAudioInfo {
    return { engine: 'web', platform: 'web', moduleVersion: 1, sampleRate: 0 };
  }
  async prepareSession(): Promise<boolean> {
    return false;
  }
}

export default registerWebModule(DripAudioModule, 'DripAudioModule');
