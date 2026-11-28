package de.eglobridge

import java.util.concurrent.CopyOnWriteArrayList

/** Glue between the kiosk screen (activity) and the bridge service / Home Assistant. */
object KioskControl {
    interface Ui {
        fun reload()
        fun loadUrl(url: String)
        fun setScreen(on: Boolean)
        fun setBrightness(percent: Int)
        fun showUpdate(info: Updater.Info)
        /** Leave kiosk mode (kiosk switched off remotely). */
        fun exit()
        /** Voice assistant overlay (null = hide). */
        fun showVoice(v: VoiceView?)
    }

    /** Latest voice assistant state, shown again when the kiosk comes back. */
    @Volatile var voice: VoiceView? = null
    /** The voice assistant wants the screen on (wake word, announcement, timer) while no kiosk was visible. */
    @Volatile var wakeRequested = false

    /** The visible kiosk activity, if any. Calls must be made on the main thread. */
    @Volatile var ui: Ui? = null
    @Volatile var screenOn = true
        set(v) { field = v; changed() }
    @Volatile var visible = false
        set(v) { field = v; changed() }

    /** Brightness (percent) the automatic regulation currently asks for; null = none yet / no sensor. */
    @Volatile var autoBrightness: Int? = null

    /** The brightness to show: the automatic value while that is switched on, else the fixed one. */
    fun brightness(cfg: Config): Int =
        (if (cfg.kioskAutoBrightness) autoBrightness else null) ?: cfg.kioskBrightness

    /** Called when kiosk state changed (screen on/off, visibility) so MQTT can publish it. */
    val listeners = CopyOnWriteArrayList<() -> Unit>()

    fun changed() = listeners.forEach { try { it() } catch (_: Throwable) { } }
}
