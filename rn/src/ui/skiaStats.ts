// Frames recorded by the Skia scenes (Scene, Wave) and the time spent building them, shared with the
// UI thread so the worklets can count and the diagnostics can read.
import { makeMutable } from 'react-native-reanimated';

export const skiaStats = makeMutable({ frames: 0, ms: 0 });
