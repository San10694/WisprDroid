package com.anonymous.sampleexpoapp.wispr

import android.util.Log
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import okio.ByteString
import okio.ByteString.Companion.toByteString
import org.json.JSONException
import org.json.JSONObject
import java.util.concurrent.TimeUnit

/**
 * WebSocket client that speaks the wispr-server wire protocol.
 *
 * Lifecycle:
 *   connect(url, language) -> emits Ready -> sendFrame(...) repeatedly -> finalize() -> Final -> close()
 *
 * Threading:
 *   - sendFrame is safe to call from the audio thread; OkHttp dispatches internally.
 *   - All callbacks fire on OkHttp's dispatcher thread; consumers should hop to main
 *     before touching views.
 */
class TranscriptionClient(
    private val listener: Listener,
) {
    interface Listener {
        fun onReady()
        fun onPartial(seq: Int, text: String)
        fun onFinal(seq: Int, text: String)
        fun onError(code: String, message: String)
        fun onClosed(code: Int, reason: String)
    }

    private val httpClient: OkHttpClient =
        OkHttpClient.Builder()
            .pingInterval(15, TimeUnit.SECONDS)
            .connectTimeout(5, TimeUnit.SECONDS)
            .readTimeout(0, TimeUnit.MILLISECONDS)
            .writeTimeout(5, TimeUnit.SECONDS)
            .build()

    @Volatile private var socket: WebSocket? = null
    @Volatile private var ready: Boolean = false
    @Volatile private var lastSeq: Int = 0

    fun connect(url: String, language: String, punctuate: Boolean) {
        if (socket != null) return
        // Seq numbers are scoped to the WS session on the server; reset our
        // local dedup counter so partials/finals from the new session aren't
        // mistaken for out-of-order frames from the previous one.
        lastSeq = 0
        val req =
            try {
                Request.Builder().url(url).build()
            } catch (e: IllegalArgumentException) {
                listener.onError("bad_url", e.message ?: "invalid server url")
                return
            }
        socket =
            httpClient.newWebSocket(
                req,
                object : WebSocketListener() {
                    override fun onOpen(webSocket: WebSocket, response: Response) {
                        val start =
                            JSONObject()
                                .put("type", "start")
                                .put("sampleRate", 16000)
                                .put("encoding", "linear16")
                                .put("language", language)
                                .put("punctuate", punctuate)
                        webSocket.send(start.toString())
                    }

                    override fun onMessage(webSocket: WebSocket, text: String) {
                        handleServerMessage(text)
                    }

                    override fun onMessage(webSocket: WebSocket, bytes: ByteString) {
                        // server never sends binary; ignore.
                    }

                    override fun onFailure(
                        webSocket: WebSocket,
                        t: Throwable,
                        response: Response?,
                    ) {
                        Log.w(TAG, "ws failure", t)
                        ready = false
                        listener.onError("network", t.message ?: "network error")
                    }

                    override fun onClosing(webSocket: WebSocket, code: Int, reason: String) {
                        webSocket.close(code, reason)
                    }

                    override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
                        ready = false
                        socket = null
                        listener.onClosed(code, reason)
                    }
                },
            )
    }

    fun sendFrame(frame: ByteArray, length: Int) {
        val ws = socket ?: return
        if (!ready) return
        // toByteString(offset, byteCount) copies, so the audio thread can safely
        // reuse the same ByteArray for the next read.
        val bs: ByteString = frame.toByteString(0, length)
        ws.send(bs)
    }

    fun sendStop() {
        val ws = socket ?: return
        ws.send(JSONObject().put("type", "stop").toString())
    }

    fun close() {
        val ws = socket
        socket = null
        ready = false
        if (ws != null) {
            try {
                ws.close(1000, "client_close")
            } catch (_: Throwable) {}
        }
    }

    fun isReady(): Boolean = ready

    private fun handleServerMessage(text: String) {
        val obj =
            try {
                JSONObject(text)
            } catch (_: JSONException) {
                listener.onError("protocol", "invalid server frame")
                return
            }
        when (obj.optString("type")) {
            "ready" -> {
                ready = true
                listener.onReady()
            }
            "partial" -> {
                val seq = obj.optInt("seq", 0)
                if (seq < lastSeq) return // ignore out-of-order
                lastSeq = seq
                listener.onPartial(seq, obj.optString("text", ""))
            }
            "final" -> {
                val seq = obj.optInt("seq", 0)
                if (seq < lastSeq) return
                lastSeq = seq
                listener.onFinal(seq, obj.optString("text", ""))
            }
            "error" -> {
                listener.onError(
                    obj.optString("code", "internal"),
                    obj.optString("message", "server error"),
                )
            }
            else -> {
                // Unknown frame type — ignore for forward compatibility.
            }
        }
    }

    companion object {
        private const val TAG = "wispr.ws"
    }
}
