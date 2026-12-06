package expo.modules.dripaudio

import android.app.PendingIntent
import android.content.Intent
import androidx.annotation.OptIn
import androidx.media3.common.util.UnstableApi
import androidx.media3.session.MediaSession
import androidx.media3.session.MediaSessionService

// Keeps playback alive in the background and gives Android the media notification, lock screen and
// headset / Bluetooth / Android Auto-style controls. Media3 moves it in and out of the foreground
// by itself as playback starts and stops.
@OptIn(UnstableApi::class)
class DripPlaybackService : MediaSessionService() {
  private var session: MediaSession? = null

  override fun onCreate() {
    super.onCreate()
    val open = packageManager.getLaunchIntentForPackage(packageName)?.let {
      PendingIntent.getActivity(this, 0, it, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    }
    val b = MediaSession.Builder(this, DripPlayer.sessionPlayer(this)).setId("dripring")
    if (open != null) b.setSessionActivity(open)
    session = b.build()
  }

  override fun onGetSession(controllerInfo: MediaSession.ControllerInfo): MediaSession? = session

  // Swiped away from recents: playback stops and the notification goes, like the iOS app. Playing on
  // without the app left a process the next start couldn't take over (stale "playing" notification,
  // play refused) since the queue lives in JS.
  override fun onTaskRemoved(rootIntent: Intent?) {
    session?.player?.let { it.pause(); it.stop() }
    stopSelf()
  }

  override fun onDestroy() {
    // The player itself is shared with the JS module and stays; only the session goes.
    session?.release()
    session = null
    super.onDestroy()
  }
}
