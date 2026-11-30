// Boss tap(): a light haptic tick on presses (medium for play/pause and seeks).
import * as Haptics from 'expo-haptics';

export const tap = (strong = false) => { void Haptics.impactAsync(strong ? Haptics.ImpactFeedbackStyle.Medium : Haptics.ImpactFeedbackStyle.Light).catch(() => {}); };
