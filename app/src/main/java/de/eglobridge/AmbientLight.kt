package de.eglobridge

import kotlin.math.abs
import kotlin.math.exp
import kotlin.math.ln
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.roundToInt

/**
 * Smoothing for the tablet's ambient light sensor as plain logic (no Android classes), so it can
 * be unit-tested. [BridgeService] feeds it the raw sensor values; what it returns is published to
 * Home Assistant as "Umgebungslicht" (lx).
 *
 * The raw sensor jumps whenever someone walks past the tablet. The filter follows it with a short
 * delay and only reports a new value when the light has really changed, so automations that
 * follow it (screen brightness, lamps) do not flicker and the MQTT broker is not flooded.
 */
object AmbientLight {
    /** Time constant of the smoothing: after this long about 2/3 of a jump has been followed. */
    const val SMOOTH_MS = 3_000L
    /** Shortest time between two reported values. */
    const val MIN_INTERVAL_MS = 5_000L
    /** Without a change the current value is repeated this often (keeps the HA entity fresh). */
    const val REPEAT_MS = 5 * 60_000L
    /** A change counts when it is at least this share of the last reported value … */
    const val MIN_CHANGE_RATIO = 0.15f
    /** … and at least this many lux (matters in the dark, where 15 % is next to nothing). */
    const val MIN_CHANGE_LUX = 2f
    /** The sensor only reports changes; the last raw value is fed again this often. */
    const val TICK_MS = 5_000L

    /** One decimal below 10 lx (the dark range is what dimming at night depends on), whole lux above. */
    fun round(lux: Float): Float {
        val v = max(0f, lux)
        return if (v < 10f) (v * 10f).roundToInt() / 10f else v.roundToInt().toFloat()
    }

    /** Text for the MQTT state topic, e.g. "0.4" or "312". */
    fun format(lux: Float): String {
        val r = round(lux)
        return if (r < 10f) r.toString() else r.toInt().toString()
    }

    fun isSignificant(lux: Float, reported: Float): Boolean {
        val diff = abs(lux - reported)
        return diff >= MIN_CHANGE_LUX && diff >= reported * MIN_CHANGE_RATIO
    }

    /** Limits of the settings for the automatic screen brightness. */
    const val MIN_PCT_LOW = 1
    const val MIN_PCT_HIGH = 50
    const val MAX_PCT_LOW = 30
    const val MAX_PCT_HIGH = 100
    const val FULL_LUX_LOW = 100
    const val FULL_LUX_HIGH = 2000
    /** Bend of the curve: above 1 keeps the screen darker in dim rooms than a plain logarithm. */
    const val CURVE_EXPONENT = 1.6

    /**
     * Screen brightness (percent) for an ambient light level.
     * [minPct] at 0 lx, [maxPct] from [fullLux] on; in between it rises with the logarithm of the
     * light, the way the eye perceives brightness.
     */
    fun brightnessFor(lux: Float, minPct: Int, maxPct: Int, fullLux: Int): Int {
        val lo = minPct.coerceIn(MIN_PCT_LOW, MIN_PCT_HIGH)
        val hi = maxPct.coerceIn(MAX_PCT_LOW, MAX_PCT_HIGH).coerceAtLeast(lo)
        val full = fullLux.coerceIn(FULL_LUX_LOW, FULL_LUX_HIGH)
        val l = if (lux.isNaN()) 0f else max(0f, lux)
        val share = min(1.0, ln(1.0 + l) / ln(1.0 + full)).pow(CURVE_EXPONENT)
        return (lo + (hi - lo) * share).roundToInt().coerceIn(lo, hi)
    }

    class Filter {
        private var smoothed = Float.NaN
        private var lastRaw = Float.NaN
        private var lastSampleAt = 0L
        private var reported = Float.NaN
        private var reportedAt = 0L

        /** The smoothed value, NaN before the first sample. */
        val value: Float get() = smoothed

        /**
         * Feed one raw value. The sensor only reports changes, so the previous raw value is taken
         * to have lasted until now (sample and hold); a new value only starts to count from here.
         * That way a shadow of a few tenths of a second hardly moves the result, however long the
         * light had been steady before.
         * @return the value to report now, or null when nothing needs to be sent
         */
        fun add(lux: Float, nowMs: Long): Float? {
            if (lux.isNaN() || lux < 0f) return null
            if (smoothed.isNaN()) smoothed = lux else {
                val dt = (nowMs - lastSampleAt).coerceAtLeast(0L)
                val alpha = 1f - exp(-dt.toFloat() / SMOOTH_MS)
                smoothed += alpha * (lastRaw - smoothed)
            }
            lastRaw = lux
            lastSampleAt = nowMs
            val since = nowMs - reportedAt
            val send = reported.isNaN() ||
                (since >= MIN_INTERVAL_MS && isSignificant(smoothed, reported)) ||
                since >= REPEAT_MS
            if (!send) return null
            reported = round(smoothed)
            reportedAt = nowMs
            return reported
        }
    }
}
