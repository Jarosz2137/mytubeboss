package expo.modules.dripaudio

import android.app.Activity
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.HandlerThread
import android.view.FrameMetrics
import android.view.Window
import expo.modules.core.interfaces.Package
import expo.modules.core.interfaces.ReactActivityLifecycleListener
import expo.modules.core.interfaces.ReactNativeHostHandler
import java.io.File

// Dripring OTA on Android (the iOS DripOTA in AppDelegate): release builds load the downloaded bundle
// (filesDir/ota/<build>/main.jsbundle) when it was built for this exact native runtime and is newer than
// the APK's own bundle; otherwise the bundle inside the APK. Hooked in through Expo's host handlers,
// so MainApplication stays as Expo generates it.
object DripOta {
  private fun prefs(ctx: Context) = ctx.getSharedPreferences("dripOta", Context.MODE_PRIVATE)

  fun meta(ctx: Context, key: String): String = try {
    val ai = ctx.packageManager.getApplicationInfo(ctx.packageName, PackageManager.GET_META_DATA)
    ai.metaData?.get(key)?.toString() ?: ""
  } catch (e: Exception) { "" }

  fun info(ctx: Context): Map<String, Any> {
    val p = prefs(ctx)
    return mapOf(
      "current" to (p.getString("current", "") ?: ""),
      "bad" to (p.getString("bad", "") ?: ""),
      "runtime" to meta(ctx, "DripRuntime"),
      "build" to meta(ctx, "DripBuild"),
      "boots" to p.getInt("boots", 0)
    )
  }

  fun set(ctx: Context, build: String, runtime: String) {
    prefs(ctx).edit().putString("current", build).putString("runtime", runtime).putInt("boots", 0).apply()
  }

  fun good(ctx: Context) { prefs(ctx).edit().putInt("boots", 0).apply() }

  fun bundleFile(ctx: Context): String? {
    val p = prefs(ctx)
    val build = p.getString("current", "") ?: ""
    if (build.isEmpty()) return null
    val file = File(ctx.filesDir, "ota/$build/main.jsbundle")
    val apkBuild = meta(ctx, "DripBuild").ifEmpty { "0" }
    val older = (build.toBigIntegerOrNull() ?: 0.toBigInteger()) <= (apkBuild.toBigIntegerOrNull() ?: 0.toBigInteger())
    // No crash rollback: an update stays until a newer one or a new APK replaces it (as iOS).
    if (older || p.getString("runtime", "") != meta(ctx, "DripRuntime") || !file.exists()) {
      p.edit().remove("current").apply()
      return null
    }
    return file.absolutePath
  }
}

// The app asks for 60 Hz. Every continuous animation (scrolling titles, cover pulse, scene, wave) costs a
// frame of work at the display rate; on 120 Hz phones that doubled the CPU for no visible gain in a music
// app (an Exynos S20 sat at 150-230% of a core). Only this app's window; the system UI keeps its rate.
object DripFrameRate {
  fun apply(activity: Activity) {
    try {
      val w = activity.window ?: return
      val lp = w.attributes
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
        val d = activity.windowManager.defaultDisplay
        val cur = d.mode
        val m60 = d.supportedModes
          .filter { it.physicalWidth == cur.physicalWidth && it.physicalHeight == cur.physicalHeight }
          .minByOrNull { Math.abs(it.refreshRate - 60f) }
        if (m60 != null) lp.preferredDisplayModeId = m60.modeId
      }
      lp.preferredRefreshRate = 60f
      w.attributes = lp
    } catch (_: Throwable) { }
  }
}

// Profiling for the diagnostics log: every frame the app window draws (count, total / GPU time, slow
// frames), the display rate actually in use, and CPU time per thread (JS, UI, RenderThread, Skia,
// audio...) read from /proc. Frames counted while "nothing happens" show what keeps redrawing.
object DripPerf {
  @Volatile var frames = 0L
  @Volatile var totalNs = 0L
  @Volatile var gpuNs = 0L
  @Volatile var slow = 0L
  @Volatile var hz = 0f
  private var window: Window? = null
  private val thread by lazy { HandlerThread("dripPerf").apply { start() } }
  private val listener = Window.OnFrameMetricsAvailableListener { _, m, _ ->
    val t = m.getMetric(FrameMetrics.TOTAL_DURATION)
    frames++; totalNs += t
    if (Build.VERSION.SDK_INT >= 31) gpuNs += m.getMetric(FrameMetrics.GPU_DURATION)
    if (t > 16_700_000L) slow++
  }
  fun attach(activity: Activity) {
    try {
      hz = activity.windowManager.defaultDisplay.refreshRate
      val w = activity.window ?: return
      if (w === window) return
      try { window?.removeOnFrameMetricsAvailableListener(listener) } catch (_: Exception) { }
      w.addOnFrameMetricsAvailableListener(listener, Handler(thread.looper))
      window = w
    } catch (_: Throwable) { }
  }
  fun threads(): Map<String, Double> {
    val out = HashMap<String, Double>()
    java.io.File("/proc/self/task").listFiles()?.forEach { d ->
      try {
        val st = java.io.File(d, "stat").readText()
        val name = st.substring(st.indexOf('(') + 1, st.lastIndexOf(')')).replace(Regex("[-_#: ]?\\d+$"), "")
        val f = st.substring(st.lastIndexOf(')') + 2).split(' ')
        out[name] = (out[name] ?: 0.0) + (f[11].toLong() + f[12].toLong()) / 100.0
      } catch (_: Exception) { }
    }
    return out
  }
}

class DripAudioPackage : Package {
  override fun createReactActivityLifecycleListeners(activityContext: Context?): List<ReactActivityLifecycleListener> = listOf(
    object : ReactActivityLifecycleListener {
      override fun onCreate(activity: Activity, savedInstanceState: Bundle?) { DripFrameRate.apply(activity) }
      override fun onResume(activity: Activity) { DripFrameRate.apply(activity); DripPerf.attach(activity) }
    }
  )

  override fun createReactNativeHostHandlers(context: Context): List<ReactNativeHostHandler> = listOf(
    object : ReactNativeHostHandler {
      override fun getJSBundleFile(useDeveloperSupport: Boolean): String? =
        if (useDeveloperSupport) null else DripOta.bundleFile(context)
    }
  )
}
