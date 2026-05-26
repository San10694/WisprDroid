package com.anonymous.sampleexpoapp.wispr

import android.content.Context
import android.content.SharedPreferences

/**
 * Shared configuration between the RN app process and the IME process.
 *
 * The IME and the RN app run in different processes but share the same package,
 * so SharedPreferences with MODE_PRIVATE is the simplest reliable bridge.
 *
 * If the RN app writes a new server URL, the IME picks it up the next time it
 * starts an input session (we re-read in onStartInput, not just at process start).
 */
object Prefs {
    private const val FILE = "wispr_prefs"

    const val KEY_SERVER_URL = "server_url"
    const val KEY_LANGUAGE = "language"
    const val KEY_DEV_OVERLAY = "dev_overlay"
    const val KEY_AUTO_SEND_ON_FINAL = "auto_send_on_final"

    // Default uses `localhost` because on a USB-connected device with
    // `adb reverse tcp:8787 tcp:8787` it loops back to the developer laptop.
    // For an emulator (no adb reverse), the Settings screen lets the user
    // change this to ws://10.0.2.2:8787/v1/stream.
    const val DEFAULT_SERVER_URL = "ws://localhost:8787/v1/stream"
    const val DEFAULT_LANGUAGE = "en-US"

    fun of(context: Context): SharedPreferences =
        context.applicationContext.getSharedPreferences(FILE, Context.MODE_PRIVATE)

    fun serverUrl(context: Context): String =
        of(context).getString(KEY_SERVER_URL, DEFAULT_SERVER_URL) ?: DEFAULT_SERVER_URL

    fun language(context: Context): String =
        of(context).getString(KEY_LANGUAGE, DEFAULT_LANGUAGE) ?: DEFAULT_LANGUAGE

    fun devOverlay(context: Context): Boolean =
        of(context).getBoolean(KEY_DEV_OVERLAY, false)

    fun autoSendOnFinal(context: Context): Boolean =
        of(context).getBoolean(KEY_AUTO_SEND_ON_FINAL, false)
}
