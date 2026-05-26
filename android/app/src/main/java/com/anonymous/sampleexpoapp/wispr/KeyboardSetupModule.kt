package com.anonymous.sampleexpoapp.wispr

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.provider.Settings
import android.view.inputmethod.InputMethodManager
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableMap

/**
 * Bridges from the React Native app to the WisprDroid IME's configuration.
 *
 * Exposes:
 *   - isKeyboardEnabled, isKeyboardCurrent
 *   - openImeSettings, showImePicker
 *   - setConfig({ serverUrl, language, devOverlay, autoSendOnFinal })
 *   - getConfig()
 *
 * Both processes (RN app and IME) share data via SharedPreferences.
 */
class KeyboardSetupModule(private val reactCtx: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactCtx) {

    override fun getName(): String = NAME

    @ReactMethod
    fun isKeyboardEnabled(promise: Promise) {
        try {
            val imm = imm() ?: return promise.reject("no_ime_service", "InputMethodManager unavailable")
            val enabled = imm.enabledInputMethodList.any { matchesOurIme(it.id) }
            promise.resolve(enabled)
        } catch (t: Throwable) {
            promise.reject("error", t.message, t)
        }
    }

    @ReactMethod
    fun isKeyboardCurrent(promise: Promise) {
        try {
            val current =
                Settings.Secure.getString(
                    reactCtx.contentResolver,
                    Settings.Secure.DEFAULT_INPUT_METHOD,
                )
            promise.resolve(matchesOurIme(current))
        } catch (t: Throwable) {
            promise.reject("error", t.message, t)
        }
    }

    @ReactMethod
    fun openImeSettings() {
        val intent =
            Intent(Settings.ACTION_INPUT_METHOD_SETTINGS).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK
            }
        reactCtx.startActivity(intent)
    }

    @ReactMethod
    fun showImePicker() {
        imm()?.showInputMethodPicker()
    }

    @ReactMethod
    fun setConfig(config: ReadableMap, promise: Promise) {
        try {
            val editor = Prefs.of(reactCtx).edit()
            if (config.hasKey(Prefs.KEY_SERVER_URL)) {
                editor.putString(Prefs.KEY_SERVER_URL, config.getString(Prefs.KEY_SERVER_URL))
            }
            if (config.hasKey(Prefs.KEY_LANGUAGE)) {
                editor.putString(Prefs.KEY_LANGUAGE, config.getString(Prefs.KEY_LANGUAGE))
            }
            if (config.hasKey(Prefs.KEY_DEV_OVERLAY)) {
                editor.putBoolean(Prefs.KEY_DEV_OVERLAY, config.getBoolean(Prefs.KEY_DEV_OVERLAY))
            }
            if (config.hasKey(Prefs.KEY_AUTO_SEND_ON_FINAL)) {
                editor.putBoolean(
                    Prefs.KEY_AUTO_SEND_ON_FINAL,
                    config.getBoolean(Prefs.KEY_AUTO_SEND_ON_FINAL),
                )
            }
            editor.apply()
            promise.resolve(null)
        } catch (t: Throwable) {
            promise.reject("error", t.message, t)
        }
    }

    @ReactMethod
    fun getConfig(promise: Promise) {
        try {
            val prefs = Prefs.of(reactCtx)
            val map = com.facebook.react.bridge.Arguments.createMap()
            map.putString(Prefs.KEY_SERVER_URL, prefs.getString(Prefs.KEY_SERVER_URL, Prefs.DEFAULT_SERVER_URL))
            map.putString(Prefs.KEY_LANGUAGE, prefs.getString(Prefs.KEY_LANGUAGE, Prefs.DEFAULT_LANGUAGE))
            map.putBoolean(Prefs.KEY_DEV_OVERLAY, prefs.getBoolean(Prefs.KEY_DEV_OVERLAY, false))
            map.putBoolean(Prefs.KEY_AUTO_SEND_ON_FINAL, prefs.getBoolean(Prefs.KEY_AUTO_SEND_ON_FINAL, false))
            promise.resolve(map)
        } catch (t: Throwable) {
            promise.reject("error", t.message, t)
        }
    }

    private fun imm(): InputMethodManager? =
        reactCtx.getSystemService(Context.INPUT_METHOD_SERVICE) as? InputMethodManager

    private fun imeComponentName(): ComponentName =
        ComponentName(reactCtx.packageName, WisprImeService::class.java.name)

    // System-supplied IME ids come from `InputMethodInfo.getId()` and
    // `Settings.Secure.DEFAULT_INPUT_METHOD`, which preserve the manifest's
    // relative class name (e.g. "pkg/.wispr.WisprImeService"). A raw string
    // compare against our locally built fully qualified id would always
    // disagree. `ComponentName.unflattenFromString` resolves the leading-dot
    // form to the fully qualified class name, so equality works in both cases.
    private fun matchesOurIme(idString: String?): Boolean {
        if (idString.isNullOrEmpty()) return false
        val comp = ComponentName.unflattenFromString(idString) ?: return false
        return comp == imeComponentName()
    }

    companion object {
        const val NAME = "KeyboardSetup"
    }
}
