// One shared 1x1 empty Skia picture. Scene and Wave used to record a new one on every React render
// (every position tick while playing), and none of them was ever freed.
import { Skia, type SkPicture } from '@shopify/react-native-skia';

let empty: SkPicture | null = null;
export function emptyPicture(): SkPicture {
  if (!empty) { const r = Skia.PictureRecorder(); r.beginRecording(Skia.XYWHRect(0, 0, 1, 1)); empty = r.finishRecordingAsPicture(); }
  return empty;
}
