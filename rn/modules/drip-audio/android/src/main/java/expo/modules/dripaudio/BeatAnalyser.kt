package expo.modules.dripaudio

import android.media.AudioFormat
import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat
import android.util.Base64
import java.nio.ByteOrder
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.cos
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.roundToInt
import kotlin.math.sin
import kotlin.math.sqrt

// Port of the iOS BeatAnalyser (itself Boss's beatCompute.js + beatGrid.js + beatStructure.js), same
// constants and output: decode to 8 kHz mono, band filters, bass envelope, drop, beat grid, sections.
object BeatAnalyser {
  private val bandHz = doubleArrayOf(55.0, 110.0, 220.0, 440.0, 880.0, 1600.0, 2800.0, 3700.0)

  private class Floats { var a = FloatArray(1 shl 16); var n = 0
    fun add(v: Float) { if (n == a.size) a = a.copyOf(a.size * 2); a[n++] = v }
    fun done() = a.copyOf(n) }

  /** Whole file to 8 kHz mono floats (MediaCodec decode, downmix, block-average resample). */
  fun decode(path: String): FloatArray? {
    val file = if (path.startsWith("file://")) path.removePrefix("file://") else path
    val ex = MediaExtractor()
    var codec: MediaCodec? = null
    try {
      ex.setDataSource(file)
      var track = -1
      for (i in 0 until ex.trackCount) if (ex.getTrackFormat(i).getString(MediaFormat.KEY_MIME)?.startsWith("audio/") == true) { track = i; break }
      if (track < 0) return null
      ex.selectTrack(track)
      val fmt = ex.getTrackFormat(track)
      val c = MediaCodec.createDecoderByType(fmt.getString(MediaFormat.KEY_MIME)!!)
      codec = c
      c.configure(fmt, null, null, 0)
      c.start()
      var rate = fmt.getInteger(MediaFormat.KEY_SAMPLE_RATE)
      var ch = fmt.getInteger(MediaFormat.KEY_CHANNEL_COUNT)
      var float = false
      val out = Floats()
      var slot = -1L; var acc = 0.0; var cnt = 0; var k = 0L
      fun feed(v: Float) {
        val s = k * 8000L / rate
        if (s != slot) { if (cnt > 0) out.add((acc / cnt).toFloat()); slot = s; acc = 0.0; cnt = 0 }
        acc += v; cnt++; k++
      }
      val info = MediaCodec.BufferInfo()
      var inDone = false
      while (true) {
        if (!inDone) {
          val i = c.dequeueInputBuffer(10_000)
          if (i >= 0) {
            val n = ex.readSampleData(c.getInputBuffer(i)!!, 0)
            if (n < 0) { c.queueInputBuffer(i, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM); inDone = true }
            else { c.queueInputBuffer(i, 0, n, ex.sampleTime, 0); ex.advance() }
          }
        }
        val o = c.dequeueOutputBuffer(info, 10_000)
        if (o == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
          val f = c.outputFormat
          rate = f.getInteger(MediaFormat.KEY_SAMPLE_RATE); ch = f.getInteger(MediaFormat.KEY_CHANNEL_COUNT)
          float = f.containsKey(MediaFormat.KEY_PCM_ENCODING) && f.getInteger(MediaFormat.KEY_PCM_ENCODING) == AudioFormat.ENCODING_PCM_FLOAT
        } else if (o >= 0) {
          val b = c.getOutputBuffer(o)!!.order(ByteOrder.LITTLE_ENDIAN)
          b.position(info.offset); b.limit(info.offset + info.size)
          if (float) while (b.remaining() >= 4 * ch) { var s = 0f; repeat(ch) { s += b.float }; feed(s / ch) }
          else while (b.remaining() >= 2 * ch) { var s = 0f; repeat(ch) { s += b.short / 32768f }; feed(s / ch) }
          c.releaseOutputBuffer(o, false)
          if (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) break
        }
      }
      if (cnt > 0) out.add((acc / cnt).toFloat())
      val pcm = out.done()
      return if (pcm.isEmpty()) null else pcm
    } catch (e: Exception) {
      return null
    } finally {
      try { codec?.stop() } catch (_: Exception) {}
      try { codec?.release() } catch (_: Exception) {}
      ex.release()
    }
  }

  // biquad (WebAudio formulas, as Boss) -> RMS per 20 ms frame
  private fun filterRms(x: FloatArray, rate: Double, type: String, hz: Double, q: Double = 1.0): FloatArray {
    val frame = max(1, (rate * 0.02).roundToInt())
    val omega = 2 * PI * min(hz, rate * 0.499) / rate
    val c = cos(omega); val sn = sin(omega)
    val alpha = sn / (2 * (if (type == "bandpass") q else 10.0.pow(q / 20)))
    val a0 = 1 + alpha; val a1 = -2 * c / a0; val a2 = (1 - alpha) / a0
    val b0 = (if (type == "lowpass") (1 - c) / 2 else if (type == "highpass") (1 + c) / 2 else alpha) / a0
    val b1 = if (type == "bandpass") 0.0 else if (type == "lowpass") 2 * b0 else -2 * b0
    val b2 = if (type == "bandpass") -b0 else b0
    val n = x.size / frame
    val out = FloatArray(n)
    var z1 = 0.0; var z2 = 0.0
    for (i in 0 until n) {
      var sum = 0.0
      var j = i * frame
      val end = j + frame
      while (j < end) {
        val v = x[j].toDouble()
        val y = b0 * v + z1; z1 = b1 * v - a1 * y + z2; z2 = b2 * v - a2 * y; sum += y * y
        j++
      }
      out[i] = sqrt(sum / frame).toFloat()
    }
    return out
  }

  private fun pct(a: FloatArray, q: Double): Float {
    val s = a.sortedArray(); val i = floor(s.size * q).toInt()
    return if (i < s.size && s[i] != 0f) s[i] else 1e-6f
  }

  private fun grid(env: FloatArray, hz: Double = 50.0): Map<String, Double>? {
    val n = env.size
    if (n < (hz * 12).toInt()) return null
    val length = min(n, (hz * 32).roundToInt())
    val start = min(floor(n * 0.12).toInt(), n - length)
    val x = DoubleArray(length); var mean = 0.0
    for (i in 0 until length) { x[i] = max(0.0, env[start + i].toDouble()); mean += x[i] }
    mean /= length; if (mean < 0.001) return null
    for (i in 0 until length) x[i] -= mean
    val minLag = ceil(hz * 60 / 175).toInt(); val maxLag = floor(hz * 60 / 75).toInt()
    val scores = HashMap<Int, Double>()
    for (lag in minLag..maxLag) {
      var sum = 0.0; var a = 0.0; var b = 0.0
      for (i in lag until length) { val u = x[i]; val v = x[i - lag]; sum += u * v; a += u * u; b += v * v }
      val d = sqrt(a * b); scores[lag] = sum / (if (d == 0.0) 1.0 else d)
    }
    var bestLag = 0; var best = Double.NEGATIVE_INFINITY
    for (lag in minLag..maxLag) { val v = scores[lag]!!; val score = v + 0.015 * (1 - abs(120 - hz * 60 / lag) / 60); if (score > best) { best = score; bestLag = lag } }
    val confidence = scores[bestLag] ?: 0.0
    if (confidence < 0.25) return null
    var shift = 0.0
    val l = scores[bestLag - 1]; val r = scores[bestLag + 1]
    if (l != null && r != null && abs(l - 2 * confidence + r) > 1e-6) shift = max(-0.5, min(0.5, 0.5 * (l - r) / (l - 2 * confidence + r)))
    val period = (bestLag + shift) / hz
    val bins = max(8, (period * hz).roundToInt())
    val phases = DoubleArray(bins)
    for (i in 0 until length) {
      val v = max(0.0, x[i]); val pos = ((start + i) / hz).rem(period) / period
      phases[min(bins - 1, floor(pos * bins).toInt())] += v
    }
    var peak = 0; for (i in 1 until bins) if (phases[i] > phases[peak]) peak = i
    val all = phases.sum()
    if (all == 0.0 || phases[peak] / all < 1.6 / bins) return null
    return mapOf("bpm" to 60 / period, "period" to period, "confidence" to confidence)
  }

  private fun structure(bands: List<FloatArray>, env: FloatArray, hz: Double = 50.0): Map<String, Any>? {
    val n = min(env.size, bands.minOf { it.size })
    if (n < (hz * 10).toInt()) return null
    val step = max(hz.roundToInt(), ceil(n / 1200.0).toInt()); val count = ceil(n.toDouble() / step).toInt()
    val energy = DoubleArray(count)
    for (k in 0 until count) {
      val start = k * step; val end = min(n, start + step)
      var sum = 0.0; var samples = 0; var i = start
      while (i < end) { var e = 0.0; for (b in bands) e += b[i]; sum += e / bands.size; samples++; i += 2 }
      energy[k] = sum / max(1, samples)
    }
    val sm = DoubleArray(count) { i -> val v = energy[i]; (v * 2 + (if (i > 0) energy[i - 1] else v) + (if (i < count - 1) energy[i + 1] else v)) / 4 }
    val sorted = sm.sortedArray()
    val lo = sorted[floor((count - 1) * 0.15).toInt()]; val hi = sorted[floor((count - 1) * 0.85).toInt()]
    val spread = hi - lo; val relative = spread >= 0.09
    val level = sm.map { max(0.0, min(1.0, if (relative) (it - lo) / spread else it)) }
    val total = n / hz; val edge = min(12.0, total * 0.16)
    val labels = ArrayList<String>()
    for (i in 0 until count) {
      val e = level[i]; val rise = sm[min(count - 1, i + 2)] - sm[max(0, i - 2)]
      var label = "steady"
      if (relative) {
        if (e < 0.28) label = if (i * step / hz < edge) "intro" else if ((count - i) * step / hz < edge) "outro" else "break"
        else if (rise > max(0.06, spread * 0.24) && e < 0.83) label = "build"
        else if (e > 0.75) label = "peak"
      }
      labels.add(label)
    }
    if (count > 2) for (i in 1 until count - 1) if (labels[i - 1] == labels[i + 1] && labels[i] != labels[i - 1]) labels[i] = labels[i - 1]
    val sections = ArrayList<MutableMap<String, Any>>()
    for (i in 0 until count) {
      val end = min(n, (i + 1) * step) / hz
      val last = sections.lastOrNull()
      if (last != null && last["kind"] == labels[i]) last["end"] = end
      else sections.add(mutableMapOf("kind" to labels[i], "start" to i * step / hz, "end" to end))
    }
    return mapOf("duration" to total, "sections" to sections)
  }

  private fun q8(a: FloatArray): String {
    val bytes = ByteArray(a.size) { max(0, min(255, (a[it] * 255).roundToInt())).toByte() }
    return Base64.encodeToString(bytes, Base64.NO_WRAP)
  }

  fun analyse(path: String): Map<String, Any?>? {
    val pcm = decode(path) ?: return null
    val rate = 8000.0
    val bass = filterRms(pcm, rate, "lowpass", 150.0)
    val bands = ArrayList<FloatArray>()
    for (hz in bandHz) {
      val e = filterRms(pcm, rate, if (hz < 100) "lowpass" else if (hz > 3500) "highpass" else "bandpass", hz, 1.1)
      val p = pct(e, 0.985)
      for (i in e.indices) e[i] = min(1f, (e[i] / p).toDouble().pow(0.8).toFloat())
      bands.add(e)
    }
    val n = bass.size; val w = 200
    val pre = DoubleArray(n + 1)
    for (i in 0 until n) { var e = 0.0; for (b in bands) e += b[i]; pre[i + 1] = pre[i] + e }
    fun avg(a: Int, b: Int): Double { val lo = max(0, a); val hi = min(n, b); return (pre[hi] - pre[lo]) / max(1, hi - lo) }
    var best = -1.0; var bestI = -1
    var i = floor(n * 0.12).toInt()
    while (i < n * 0.85) { val jump = avg(i, i + w) - avg(i - w, i); val score = jump + avg(i, i + w) * 0.25; if (score > best) { best = score; bestI = i }; i += 10 }
    val drop: Double? = if (bestI > 0) bestI / 50.0 else null
    val env = FloatArray(n); var a = (bass.firstOrNull() ?: 0f).toDouble()
    for (k in 0 until n) { a = a * 0.96 + bass[k] * 0.04; env[k] = max(0.0, bass[k] - a * 1.08).toFloat() }
    val p = pct(env, 0.97)
    for (k in 0 until n) env[k] = min(1f, env[k] / p)
    val g = grid(env)
    return mapOf("drop" to drop, "bpm" to g?.get("bpm"), "structure" to structure(bands, env), "env" to q8(env), "bands" to bands.map { q8(it) })
  }
}
