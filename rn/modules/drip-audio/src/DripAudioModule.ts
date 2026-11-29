import { NativeModule, requireNativeModule } from 'expo';

import { DripAudioInfo, DripAudioModuleEvents } from './DripAudio.types';

declare class DripAudioModule extends NativeModule<DripAudioModuleEvents> {
  info(): DripAudioInfo;
  prepareSession(): Promise<boolean>;
}

export default requireNativeModule<DripAudioModule>('DripAudio');
