package expo.modules.dripaudio

import android.content.Context
import android.os.Handler
import android.os.Looper
import androidx.annotation.OptIn
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.ForwardingPlayer
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.DefaultRenderersFactory
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.common.audio.AudioProcessor
import androidx.media3.exoplayer.audio.AudioSink
import androidx.media3.exoplayer.audio.DefaultAudioSink
import androidx.media3.exoplayer.audio.TeeAudioProcessor

// The one ExoPlayer of the app (Android side of the iOS AVAudioEngine graph). Shared by the JS module
// and the MediaSessionService that shows the notification / lock screen controls. Main thread only.
@OptIn(UnstableApi::class)
object DripPlayer {
  private var exo: ExoPlayer? = null
  private var wrapped: Player? = null
  val levels = LevelMeter()

  // Snapshot for getPosition(), which JS calls synchronously from its own thread.
  @Volatile var position = 0.0
  @Volatile var duration = 0.0
  @Volatile var playing = false

  // Lock screen / notification / headset buttons that JS decides (the queue lives in JS).
  var onNext: (() -> Unit)? = null
  var onPrevious: (() -> Unit)? = null
  var onSeek: ((Double) -> Unit)? = null
  // The current JS runtime's player listener (replaced when a new runtime starts).
  var moduleListener: Player.Listener? = null

  private val main = Handler(Looper.getMainLooper())
  private val tick = object : Runnable {
    override fun run() {
      snapshot()
      if (playing) main.postDelayed(this, 250)
    }
  }

  fun get(ctx: Context): ExoPlayer {
    exo?.let { return it }
    val app = ctx.applicationContext
    // Audio goes through a tee so the 8 band levels can be read for the visuals (only while asked for).
    val renderers = object : DefaultRenderersFactory(app) {
      override fun buildAudioSink(context: Context, enableFloatOutput: Boolean, enableAudioTrackPlaybackParams: Boolean): AudioSink =
        DefaultAudioSink.Builder(context).setAudioProcessors(arrayOf<AudioProcessor>(TeeAudioProcessor(levels))).build()
    }
    val p = ExoPlayer.Builder(app, renderers)
      .setAudioAttributes(AudioAttributes.Builder().setUsage(C.USAGE_MEDIA).setContentType(C.AUDIO_CONTENT_TYPE_MUSIC).build(), true)
      .setHandleAudioBecomingNoisy(true) // headphones out: pause, like every music app
      .setWakeMode(C.WAKE_MODE_LOCAL)
      .build()
    p.addListener(object : Player.Listener {
      override fun onIsPlayingChanged(isPlaying: Boolean) {
        snapshot()
        main.removeCallbacks(tick)
        if (isPlaying) main.post(tick)
      }
      override fun onPositionDiscontinuity(oldPosition: Player.PositionInfo, newPosition: Player.PositionInfo, reason: Int) { snapshot() }
      override fun onPlaybackStateChanged(state: Int) { snapshot() }
    })
    exo = p
    return p
  }

  /** What the media session controls: the player, with next/previous handed to JS. */
  fun sessionPlayer(ctx: Context): Player {
    wrapped?.let { return it }
    val w = object : ForwardingPlayer(get(ctx)) {
      override fun getAvailableCommands(): Player.Commands = super.getAvailableCommands().buildUpon()
        .add(Player.COMMAND_SEEK_TO_NEXT).add(Player.COMMAND_SEEK_TO_NEXT_MEDIA_ITEM)
        .add(Player.COMMAND_SEEK_TO_PREVIOUS).add(Player.COMMAND_SEEK_TO_PREVIOUS_MEDIA_ITEM)
        .build()
      override fun isCommandAvailable(command: Int): Boolean = availableCommands.contains(command)
      override fun seekToNext() { onNext?.invoke() }
      override fun seekToNextMediaItem() { onNext?.invoke() }
      override fun seekToPrevious() { onPrevious?.invoke() }
      override fun seekToPreviousMediaItem() { onPrevious?.invoke() }
      override fun seekTo(positionMs: Long) { super.seekTo(positionMs); onSeek?.invoke(positionMs / 1000.0) }
    }
    wrapped = w
    return w
  }

  /** Drops whatever the player holds (used when JS starts fresh). */
  fun reset() {
    val p = exo ?: return
    p.stop()
    p.clearMediaItems()
    snapshot()
  }

  fun snapshot() {
    val p = exo ?: return
    position = p.currentPosition.coerceAtLeast(0) / 1000.0
    val d = p.duration
    if (d != C.TIME_UNSET && d > 0) duration = d / 1000.0
    playing = p.isPlaying
  }
}
