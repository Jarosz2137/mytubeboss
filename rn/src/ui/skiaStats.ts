// Shared with the UI thread: frames recorded by the Skia scenes (Scene, Wave) and the time spent
// building them, and the minimum time between scene frames set by the render budget (src/store/frameRate.ts).
import { makeMutable } from 'react-native-reanimated';

export const skiaStats = makeMutable({ frames: 0, ms: 0 });
/** ms between visualisation frames: 16 (60 fps), 33 (30 fps). */
export const visualFrameMs = makeMutable(33);
