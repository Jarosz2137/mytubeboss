package expo.modules.dripaudio

import android.os.SystemClock
import androidx.annotation.OptIn
import androidx.media3.common.C
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.audio.TeeAudioProcessor
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.log10
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin

// The iOS LevelMeter on Android: what's playing -> 1024-point FFT -> 8 log-spaced bands, smoothed.
// Same band edges, dB range and smoothing. Works only while JS reads the levels (3 s after the last
// read it stops looking at the audio), so it costs nothing when the visuals are off.
@OptIn(UnstableApi::class)
class LevelMeter : TeeAudioProcessor.AudioBufferSink {
  private val size = 1024
  private val window = FloatArray(size) { (0.5 * (1 - cos(2 * PI * it / size))).toFloat() }
  private val frame = FloatArray(size)
  private var fill = 0
  private var channels = 2
  private var encoding = C.ENCODING_PCM_16BIT
  private val bands = DoubleArray(8)
  private val lock = Any()
  @Volatile private var wantedUntil = 0L
  private val re = DoubleArray(size)
  private val im = DoubleArray(size)

  override fun flush(sampleRateHz: Int, channelCount: Int, encoding: Int) {
    channels = max(1, channelCount)
    this.encoding = encoding
    fill = 0
  }

  override fun handleBuffer(buffer: ByteBuffer) {
    if (SystemClock.uptimeMillis() > wantedUntil) return
    val b = buffer.duplicate().order(ByteOrder.LITTLE_ENDIAN)
    when (encoding) {
      C.ENCODING_PCM_16BIT -> while (b.remaining() >= 2 * channels) {
        var s = 0f
        for (c in 0 until channels) s += b.short / 32768f
        push(s / channels)
      }
      C.ENCODING_PCM_FLOAT -> while (b.remaining() >= 4 * channels) {
        var s = 0f
        for (c in 0 until channels) s += b.float
        push(s / channels)
      }
      else -> return
    }
  }

  private fun push(v: Float) {
    frame[fill++] = v
    if (fill == size) { process(); fill = 0 }
  }

  fun read(playing: Boolean): List<Double> {
    wantedUntil = SystemClock.uptimeMillis() + 3000
    if (!playing) return List(8) { 0.0 }
    synchronized(lock) { return bands.toList() }
  }

  private fun process() {
    for (i in 0 until size) { re[i] = (frame[i] * window[i]).toDouble(); im[i] = 0.0 }
    fft(re, im)
    // Band edges in FFT bins (44.1/48 kHz, 1024 points): ~40 Hz .. ~16 kHz, log spaced (as iOS).
    val edges = intArrayOf(1, 2, 4, 8, 16, 32, 64, 160, 340)
    val out = DoubleArray(8)
    for (b in 0 until 8) {
      val lo = edges[b]
      val hi = max(edges[b] + 1, edges[b + 1])
      var sum = 0.0
      for (k in lo until min(hi, size / 2)) sum += 4 * (re[k] * re[k] + im[k] * im[k]) // vDSP scale
      val avg = sum / (hi - lo)
      val db = 10 * log10(max(avg, 1e-12))
      out[b] = max(0.0, min(1.0, (db + 20) / 60))
    }
    synchronized(lock) {
      for (b in 0 until 8) bands[b] = if (out[b] > bands[b]) out[b] else bands[b] * 0.85 + out[b] * 0.15
    }
  }

  // In-place iterative radix-2 FFT.
  private fun fft(x: DoubleArray, y: DoubleArray) {
    val n = x.size
    var j = 0
    for (i in 1 until n) {
      var bit = n shr 1
      while (j and bit != 0) { j = j xor bit; bit = bit shr 1 }
      j = j xor bit
      if (i < j) { var t = x[i]; x[i] = x[j]; x[j] = t; t = y[i]; y[i] = y[j]; y[j] = t }
    }
    var len = 2
    while (len <= n) {
      val ang = -2 * PI / len
      val wr = cos(ang); val wi = sin(ang)
      var i = 0
      while (i < n) {
        var cr = 1.0; var ci = 0.0
        for (k in 0 until len / 2) {
          val ar = x[i + k + len / 2] * cr - y[i + k + len / 2] * ci
          val ai = x[i + k + len / 2] * ci + y[i + k + len / 2] * cr
          x[i + k + len / 2] = x[i + k] - ar; y[i + k + len / 2] = y[i + k] - ai
          x[i + k] += ar; y[i + k] += ai
          val nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr
        }
        i += len
      }
      len = len shl 1
    }
  }
}
