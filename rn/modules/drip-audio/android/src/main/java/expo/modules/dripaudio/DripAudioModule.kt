package expo.modules.dripaudio

import android.Manifest
import android.app.ActivityManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.media.AudioManager
import android.net.Uri
import android.os.BatteryManager
import android.os.Build
import android.os.Debug
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.os.Process
import android.os.SystemClock
import android.webkit.CookieManager
import androidx.annotation.OptIn
import androidx.javascriptengine.JavaScriptSandbox
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.PlaybackException
import androidx.media3.common.PlaybackParameters
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.session.MediaController
import androidx.media3.session.SessionToken
import com.google.common.util.concurrent.ListenableFuture
import expo.modules.interfaces.permissions.PermissionsStatus
import expo.modules.kotlin.Promise
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.TimeUnit
import kotlin.concurrent.thread

// Dripring native audio engine (Android): the same API as the iOS module (AVAudioEngine there,
// Media3 ExoPlayer here). Plays the downloaded local files, background playback with the media
// notification and lock screen (DripPlaybackService), speed with the key kept, 8 band levels for
// the visuals, BEAT analysis, power diagnostics, OTA bookkeeping and car-mode voice commands.
@OptIn(UnstableApi::class)
class DripAudioModule : Module() {
  private val main = Handler(Looper.getMainLooper())
  private val ctx: Context get() = appContext.reactContext?.applicationContext ?: throw IllegalStateException("no context")
  private var controller: ListenableFuture<MediaController>? = null
  private var pendingLoad: Promise? = null
  private var loadTimeout: Runnable? = null
  private var voice: VoiceSession? = null
  private var listenerAdded = false

  private fun player() = DripPlayer.get(ctx)

  // The player outlives the JS runtime (an OTA reload or a reopened app starts a new one in the same
  // process). An event sent through a module of a runtime that is gone throws, and that came back as
  // "DripAudio.play rejected"; so sends never throw, and each new module replaces the old one's listener.
  private fun send(name: String, body: Map<String, Any?>) {
    try { sendEvent(name, body) } catch (e: Exception) { android.util.Log.w("DripAudio", "event $name dropped: ${e.message}") }
  }

  private fun emit(state: String) {
    DripPlayer.snapshot()
    send("onState", mapOf("state" to state, "position" to DripPlayer.position, "duration" to DripPlayer.duration))
  }

  // Binding a controller starts the MediaSessionService: notification + lock screen while playing.
  private fun ensureSession() {
    if (controller != null) return
    // A failure here must not stop playback itself (only the notification would be missing).
    try {
      val token = SessionToken(ctx, ComponentName(ctx, DripPlaybackService::class.java))
      controller = MediaController.Builder(ctx, token).buildAsync()
    } catch (e: Exception) {
      android.util.Log.w("DripAudio", "media session: ${e.message}")
    }
  }

  private fun addListener() {
    if (listenerAdded) return
    listenerAdded = true
    DripPlayer.onNext = { send("onRemote", mapOf("command" to "next")) }
    DripPlayer.onPrevious = { send("onRemote", mapOf("command" to "previous")) }
    DripPlayer.onSeek = { s -> send("onRemote", mapOf("command" to "seek", "position" to s)) }
    DripPlayer.moduleListener?.let { player().removeListener(it) }
    val l = object : Player.Listener {
      override fun onPlaybackStateChanged(state: Int) {
        when (state) {
          Player.STATE_READY -> pendingLoad?.let { p ->
            pendingLoad = null
            loadTimeout?.let { main.removeCallbacks(it) }
            DripPlayer.snapshot()
            emit("ready")
            p.resolve(DripPlayer.duration)
          }
          Player.STATE_ENDED -> {
            DripPlayer.snapshot()
            DripPlayer.position = DripPlayer.duration
            send("onState", mapOf("state" to "ended", "position" to DripPlayer.duration, "duration" to DripPlayer.duration))
          }
          else -> {}
        }
      }
      override fun onIsPlayingChanged(isPlaying: Boolean) {
        val p = player()
        // Buffering keeps playWhenReady: only report a real pause.
        if (isPlaying) emit("playing") else if (!p.playWhenReady && p.playbackState != Player.STATE_ENDED) emit("paused")
      }
      override fun onPlayerError(error: PlaybackException) {
        pendingLoad?.let { p ->
          pendingLoad = null
          loadTimeout?.let { main.removeCallbacks(it) }
          p.reject("E_LOAD", error.message ?: "playback error", error)
          return
        }
        emit("paused")
      }
    }
    DripPlayer.moduleListener = l
    player().addListener(l)
  }

  private fun meta(m: Map<String, Any?>?): MediaMetadata {
    val b = MediaMetadata.Builder()
    (m?.get("title") as? String)?.let { b.setTitle(it) }
    (m?.get("artist") as? String)?.let { b.setArtist(it) }
    (m?.get("album") as? String)?.let { b.setAlbumTitle(it) }
    (m?.get("artwork") as? String)?.takeIf { it.isNotBlank() }?.let { b.setArtworkUri(Uri.parse(it)) }
    return b.build()
  }

  override fun definition() = ModuleDefinition {
    Name("DripAudio")

    Events("onState", "onRemote")

    OnCreate {
      main.post {
        // A new JS start (app reopened while the process lived on): the queue is JS's, so a player left
        // over from the previous start is cleared instead of playing something JS doesn't know about.
        try { DripPlayer.reset() } catch (_: Exception) {}
        try { addListener() } catch (_: Exception) {}
      }
    }

    // OTA bookkeeping read by DripAudioPackage at start (the iOS AppDelegate part).
    Function("otaInfo") { DripOta.info(ctx) }
    Function("otaSet") { build: String, runtime: String -> DripOta.set(ctx, build, runtime) }
    Function("otaGood") { DripOta.good(ctx) }
    Function("setFrameRate") { hz: Double ->
      DripFrameRate.set(hz.toFloat())
      appContext.currentActivity?.let { a -> a.runOnUiThread { DripFrameRate.apply(a); DripPerf.attach(a) } }
    }

    // Hermes sampling profiler (diagnostics): "start" turns it on, "stop" turns it off and writes the
    // samples (Chrome trace JSON) to the cache; returns the file path, or "" if this build has no profiler.
    // Reflection, so a React Native without the class still compiles and the JS side just gets "".
    Function("jsProfile") { cmd: String ->
      try {
        val c = Class.forName("com.facebook.hermes.instrumentation.HermesSamplingProfiler")
        if (cmd == "start") { c.getMethod("enable").invoke(null); "on" }
        else {
          c.getMethod("disable").invoke(null)
          val f = java.io.File(ctx.cacheDir, "jsprofile.json")
          c.getMethod("dumpSampledTraceToFile", String::class.java).invoke(null, f.absolutePath)
          f.absolutePath
        }
      } catch (_: Throwable) { "" }
    }

    // Hardware for the graphics class (src/store/quality.ts): RAM, cores, fastest core clock, Android's
    // media performance class (0 when the maker didn't declare one), low-RAM flag, model.
    Function("deviceInfo") {
      val am = ctx.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
      val mem = ActivityManager.MemoryInfo().also { am.getMemoryInfo(it) }
      var maxKhz = 0L
      java.io.File("/sys/devices/system/cpu").listFiles()?.filter { it.name.matches(Regex("cpu\\d+")) }?.forEach { c ->
        try { maxKhz = maxOf(maxKhz, java.io.File(c, "cpufreq/cpuinfo_max_freq").readText().trim().toLong()) } catch (_: Exception) { }
      }
      mapOf(
        "ramGB" to mem.totalMem / 1073741824.0,
        "cores" to Runtime.getRuntime().availableProcessors(),
        "maxGHz" to maxKhz / 1e6,
        "perfClass" to (if (Build.VERSION.SDK_INT >= 31) Build.VERSION.MEDIA_PERFORMANCE_CLASS else 0),
        "lowRam" to am.isLowRamDevice,
        "model" to "${Build.MANUFACTURER} ${Build.MODEL}",
        "sdk" to Build.VERSION.SDK_INT
      )
    }

    Function("info") {
      val am = ctx.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
      val rate = am?.getProperty(AudioManager.PROPERTY_OUTPUT_SAMPLE_RATE)?.toDoubleOrNull() ?: 0.0
      mapOf("engine" to "Media3", "platform" to "android", "moduleVersion" to 2, "sampleRate" to rate)
    }

    AsyncFunction("prepareSession") {
      addListener()
      emit("sessionReady")
      true
    }.runOnQueue(Queues.MAIN)

    // Loads a local file:// track (SABR's fragmented MP4 plays as is, no re-wrap). Resolves with its duration.
    AsyncFunction("load") { uri: String, m: Map<String, Any?>?, promise: Promise ->
      addListener()
      ensureSession()
      pendingLoad?.reject("E_REPLACED", "another track was loaded", null)
      loadTimeout?.let { main.removeCallbacks(it) }
      pendingLoad = promise
      val p = player()
      p.playWhenReady = false
      p.setMediaItem(MediaItem.Builder().setUri(uri).setMediaMetadata(meta(m)).build())
      p.prepare()
      val t = Runnable { pendingLoad?.let { pendingLoad = null; it.reject("E_LOAD", "track did not get ready in 20 s", null) } }
      loadTimeout = t
      main.postDelayed(t, 20_000)
    }.runOnQueue(Queues.MAIN)

    // Nothing to prepare on Android: ExoPlayer opens fragmented MP4 directly.
    AsyncFunction("prepare") { _: String -> true }

    AsyncFunction("play") {
      ensureSession()
      val p = player()
      if (p.playbackState == Player.STATE_ENDED) p.seekTo(0)
      p.play()
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("pause") { player().pause() }.runOnQueue(Queues.MAIN)

    AsyncFunction("seek") { seconds: Double ->
      val p = player()
      p.seekTo((seconds.coerceAtLeast(0.0) * 1000).toLong())
      DripPlayer.position = seconds
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("stop") {
      player().stop()
      player().clearMediaItems()
      emit("stopped")
    }.runOnQueue(Queues.MAIN)

    Function("getPosition") {
      mapOf("position" to DripPlayer.position, "duration" to DripPlayer.duration, "playing" to if (DripPlayer.playing) 1.0 else 0.0)
    }

    // Playback speed 0.5..2, key kept (Sonic time stretch).
    AsyncFunction("setRate") { r: Double ->
      player().playbackParameters = PlaybackParameters(r.coerceIn(0.5, 2.0).toFloat(), 1f)
    }.runOnQueue(Queues.MAIN)

    Function("getLevels") { DripPlayer.levels.read(DripPlayer.playing) }

    AsyncFunction("listen") { promise: Promise ->
      val perms = appContext.permissions
      val start = {
        val v = voice ?: VoiceSession(ctx).also { voice = it }
        v.listen { status, phrase ->
          val r = mutableMapOf<String, Any>("status" to status)
          if (phrase != null) r["phrase"] = phrase
          promise.resolve(r)
        }
      }
      if (perms == null) { promise.resolve(mapOf("status" to "unavailable")); return@AsyncFunction }
      if (perms.hasGrantedPermissions(Manifest.permission.RECORD_AUDIO)) start()
      else perms.askForPermissions({ res ->
        main.post {
          if (res[Manifest.permission.RECORD_AUDIO]?.status == PermissionsStatus.GRANTED) start()
          else promise.resolve(mapOf("status" to "mic-denied"))
        }
      }, Manifest.permission.RECORD_AUDIO)
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("stopListening") { voice?.finish("cancelled") }.runOnQueue(Queues.MAIN)

    // BEAT like Boss, natively, off the main thread.
    AsyncFunction("analyseBeat") { path: String -> BeatAnalyser.analyse(path) }

    // YouTube player analysis in a throwaway isolate (WebView's V8, separate process, memory gone with
    // it) instead of a multi-MB parse inside the app's Hermes heap. Not supported: null, and youtubei.js
    // does it itself as before.
    AsyncFunction("extractPlayer") { playerUrl: String, extractor: String, promise: Promise ->
      thread(name = "drip-extract") {
        try {
          if (!JavaScriptSandbox.isSupported()) { promise.resolve(null); return@thread }
          val conn = URL(playerUrl).openConnection() as HttpURLConnection
          conn.setRequestProperty("User-Agent", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15")
          conn.connectTimeout = 15_000; conn.readTimeout = 30_000
          val js = conn.inputStream.bufferedReader().use { it.readText() }
          conn.disconnect()
          val sandbox = JavaScriptSandbox.createConnectedInstanceAsync(ctx).get(15, TimeUnit.SECONDS)
          try {
            val big = sandbox.isFeatureSupported(JavaScriptSandbox.JS_FEATURE_EVALUATE_WITHOUT_TRANSACTION_LIMIT)
            val code = "globalThis.structuredClone=globalThis.structuredClone||(v=>JSON.parse(JSON.stringify(v)));\n" +
              extractor + "\n;String(__extract(" + JSONObject.quote(js) + "))"
            if (!big && code.length > 900_000) { promise.resolve(null); return@thread }
            val iso = sandbox.createIsolate()
            try { promise.resolve(iso.evaluateJavaScriptAsync(code).get(45, TimeUnit.SECONDS)) } finally { iso.close() }
          } finally { sandbox.close() }
        } catch (e: Exception) {
          promise.reject("E_EXTRACT", e.message ?: "extract failed", e)
        }
      }
    }

    // Power diagnostics, the same fields as iOS: process CPU seconds, wall clock, memory (PSS) with its
    // graphics part, battery, charging, thermal state (0..3 like iOS), battery saver, foreground.
    AsyncFunction("diag") {
      val mi = Debug.MemoryInfo()
      Debug.getMemoryInfo(mi)
      val gfx = (mi.getMemoryStat("summary.graphics")?.toDoubleOrNull() ?: 0.0) / 1024
      val bm = ctx.getSystemService(Context.BATTERY_SERVICE) as BatteryManager
      val level = bm.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY)
      val status = ctx.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))?.getIntExtra(BatteryManager.EXTRA_STATUS, -1) ?: -1
      val pm = ctx.getSystemService(Context.POWER_SERVICE) as PowerManager
      val thermal = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) when (pm.currentThermalStatus) {
        PowerManager.THERMAL_STATUS_NONE -> 0
        PowerManager.THERMAL_STATUS_LIGHT -> 1
        PowerManager.THERMAL_STATUS_MODERATE -> 2
        else -> 3
      } else 0
      val state = ActivityManager.RunningAppProcessInfo()
      ActivityManager.getMyMemoryState(state)
      mapOf(
        "cpu" to Process.getElapsedCpuTime() / 1000.0,
        "wall" to SystemClock.elapsedRealtime() / 1000.0,
        "mem" to mi.totalPss / 1024.0,
        "gfx" to gfx,
        "media" to 0.0,
        "battery" to if (level in 0..100) level / 100.0 else -1.0,
        "charging" to (status == BatteryManager.BATTERY_STATUS_CHARGING || status == BatteryManager.BATTERY_STATUS_FULL),
        "thermal" to thermal,
        "lowPower" to pm.isPowerSaveMode,
        "foreground" to (state.importance == ActivityManager.RunningAppProcessInfo.IMPORTANCE_FOREGROUND),
        "threads" to DripPerf.threads(),
        "frames" to mapOf("n" to DripPerf.frames.toDouble(), "totalMs" to DripPerf.totalNs / 1e6, "gpuMs" to DripPerf.gpuNs / 1e6, "slow" to DripPerf.slow.toDouble(), "hz" to DripPerf.hz.toDouble(), "stages" to DripPerf.STAGE_NAMES.mapIndexed { i, n -> n to DripPerf.stage[i] / 1e6 }.toMap())
      )
    }

    // The sign-in WebView's cookies (iOS uses @react-native-cookies; on Android it's this jar).
    AsyncFunction("cookieGet") { url: String -> CookieManager.getInstance().getCookie(url) ?: "" }.runOnQueue(Queues.MAIN)
    AsyncFunction("cookieSet") { url: String, cookie: String, promise: Promise ->
      val cm = CookieManager.getInstance()
      cm.setCookie(url, cookie) { ok -> cm.flush(); promise.resolve(ok) }
    }.runOnQueue(Queues.MAIN)
    AsyncFunction("cookieClear") { promise: Promise ->
      val cm = CookieManager.getInstance()
      cm.removeAllCookies { ok -> cm.flush(); promise.resolve(ok) }
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("setNowPlaying") { m: Map<String, Any?> ->
      val p = player()
      val cur = p.currentMediaItem ?: return@AsyncFunction
      p.replaceMediaItem(p.currentMediaItemIndex, cur.buildUpon().setMediaMetadata(meta(m)).build())
    }.runOnQueue(Queues.MAIN)
  }
}
