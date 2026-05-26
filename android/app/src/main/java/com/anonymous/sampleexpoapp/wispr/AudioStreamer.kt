package com.anonymous.sampleexpoapp.wispr

import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import android.os.Process
import android.util.Log
import kotlin.math.sqrt

/**
 * Captures 16kHz mono PCM-16 audio in ~50ms frames and emits them on a single
 * dedicated thread. Designed for IME use:
 *  - No allocations in the hot read loop (one reused ByteArray).
 *  - Audio thread runs at THREAD_PRIORITY_URGENT_AUDIO to avoid GC jank.
 *  - Released the moment the user stops (so the mic indicator goes away promptly).
 *
 * `onFrame` is called from the audio thread; consumers must not block.
 * `onLevel` is called periodically with an RMS level (0.0 .. 1.0) for UI meters.
 */
class AudioStreamer(
    private val onFrame: (ByteArray, length: Int) -> Unit,
    private val onLevel: (Float) -> Unit,
    private val onError: (String) -> Unit,
) {
    companion object {
        private const val TAG = "wispr.audio"
        private const val SAMPLE_RATE = 16_000
        private const val FRAME_MS = 50
        // 50ms * 16kHz = 800 samples, * 2 bytes (16-bit) = 1600 bytes.
        private const val FRAME_BYTES = SAMPLE_RATE * 2 * FRAME_MS / 1000
        private const val LEVEL_UPDATE_FRAMES = 2 // ~100ms
    }

    @Volatile private var running = false
    private var thread: Thread? = null
    private var record: AudioRecord? = null

    fun start(): Boolean {
        if (running) return true

        val minBuf =
            AudioRecord.getMinBufferSize(
                SAMPLE_RATE,
                AudioFormat.CHANNEL_IN_MONO,
                AudioFormat.ENCODING_PCM_16BIT,
            )
        if (minBuf <= 0) {
            onError("audio_record_unavailable")
            return false
        }

        val bufferSize = maxOf(minBuf, FRAME_BYTES * 4)

        val rec =
            try {
                AudioRecord(
                    MediaRecorder.AudioSource.VOICE_RECOGNITION,
                    SAMPLE_RATE,
                    AudioFormat.CHANNEL_IN_MONO,
                    AudioFormat.ENCODING_PCM_16BIT,
                    bufferSize,
                )
            } catch (e: SecurityException) {
                onError("mic_permission_denied")
                return false
            } catch (e: IllegalArgumentException) {
                onError("audio_record_unavailable")
                return false
            }

        if (rec.state != AudioRecord.STATE_INITIALIZED) {
            try {
                rec.release()
            } catch (_: Throwable) {}
            onError("audio_record_uninitialized")
            return false
        }

        record = rec
        running = true

        thread =
            Thread({
                Process.setThreadPriority(Process.THREAD_PRIORITY_URGENT_AUDIO)
                val frame = ByteArray(FRAME_BYTES)
                var levelCounter = 0
                try {
                    rec.startRecording()
                    var consecutiveZeros = 0
                    while (running) {
                        val read = rec.read(frame, 0, FRAME_BYTES)
                        if (read <= 0) {
                            consecutiveZeros++
                            if (consecutiveZeros > 10) {
                                onError("mic_stalled")
                                break
                            }
                            continue
                        }
                        consecutiveZeros = 0
                        onFrame(frame, read)
                        levelCounter++
                        if (levelCounter % LEVEL_UPDATE_FRAMES == 0) {
                            onLevel(rms(frame, read))
                        }
                    }
                } catch (t: Throwable) {
                    Log.w(TAG, "audio thread error", t)
                    onError("audio_thread_error")
                } finally {
                    try {
                        rec.stop()
                    } catch (_: Throwable) {}
                    try {
                        rec.release()
                    } catch (_: Throwable) {}
                }
            }, "wispr-audio")
                .also { it.isDaemon = true }

        thread?.start()
        return true
    }

    fun stop() {
        if (!running) return
        running = false
        try {
            thread?.join(250)
        } catch (_: InterruptedException) {}
        thread = null
        record = null
    }

    private fun rms(frame: ByteArray, length: Int): Float {
        if (length < 2) return 0f
        var sum = 0.0
        var i = 0
        val end = length - 1
        while (i < end) {
            val lo = frame[i].toInt() and 0xFF
            val hi = frame[i + 1].toInt()
            val sample = ((hi shl 8) or lo).toShort().toInt()
            sum += (sample.toDouble() * sample.toDouble())
            i += 2
        }
        val mean = sum / (length / 2).toDouble()
        val raw = sqrt(mean) / Short.MAX_VALUE.toDouble()
        return raw.toFloat().coerceIn(0f, 1f)
    }
}
