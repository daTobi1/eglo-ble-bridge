package de.eglobridge

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class AmbientLightTest {
    @Test
    fun firstValueIsReportedAtOnce() {
        val f = AmbientLight.Filter()
        assertEquals(120f, f.add(120f, 1_000)!!, 0.01f)
    }

    @Test
    fun smallFlickerIsNotReported() {
        val f = AmbientLight.Filter()
        f.add(100f, 0)
        var t = 0L
        repeat(60) {
            t += 1_000
            assertNull(f.add(if (it % 2 == 0) 105f else 96f, t))
        }
    }

    @Test
    fun shortShadowIsSmoothedAway() {
        val f = AmbientLight.Filter()
        f.add(300f, 0)
        // someone walks past: 0.4 s of darkness, then bright again
        assertNull(f.add(20f, 10_000))
        assertNull(f.add(20f, 10_200))
        assertNull(f.add(300f, 10_400))
        assertNull(f.add(300f, 15_400))
    }

    @Test
    fun lightSwitchedOffIsFollowedWithinSeconds() {
        val f = AmbientLight.Filter()
        f.add(200f, 0)
        var t = 60_000L
        var reported: Float? = null
        // the sensor reports the change once, afterwards only the tick repeats the last raw value
        while (t <= 90_000L) {
            f.add(1f, t)?.let { reported = it }
            t += AmbientLight.TICK_MS
        }
        assertNotNull(reported)
        assertTrue("reported $reported", reported!! < 5f)
    }

    @Test
    fun notMoreOftenThanTheMinimumInterval() {
        val f = AmbientLight.Filter()
        f.add(10f, 0)
        assertNull(f.add(500f, 1_000))
        assertNull(f.add(500f, 4_000))
        assertNotNull(f.add(500f, 5_000))
    }

    @Test
    fun unchangedValueIsRepeatedNowAndThen() {
        val f = AmbientLight.Filter()
        f.add(50f, 0)
        assertNull(f.add(50f, AmbientLight.REPEAT_MS - 1))
        assertEquals(50f, f.add(50f, AmbientLight.REPEAT_MS)!!, 0.01f)
    }

    @Test
    fun darkRangeNeedsAnAbsoluteChange() {
        assertFalse(AmbientLight.isSignificant(1.5f, 0.5f))
        assertTrue(AmbientLight.isSignificant(3f, 0.5f))
        assertFalse(AmbientLight.isSignificant(1040f, 1000f))
        assertTrue(AmbientLight.isSignificant(1200f, 1000f))
    }

    @Test
    fun invalidValuesAreIgnored() {
        val f = AmbientLight.Filter()
        assertNull(f.add(Float.NaN, 0))
        assertNull(f.add(-1f, 0))
        assertTrue(f.value.isNaN())
    }

    @Test
    fun formatting() {
        assertEquals("0.4", AmbientLight.format(0.44f))
        assertEquals("9.9", AmbientLight.format(9.94f))
        assertEquals("10", AmbientLight.format(9.96f))
        assertEquals("312", AmbientLight.format(312.4f))
        assertEquals("0.0", AmbientLight.format(-3f))
    }

    @Test
    fun brightnessCurve() {
        assertEquals(5, AmbientLight.brightnessFor(0f, 5, 100, 600))
        assertEquals(100, AmbientLight.brightnessFor(600f, 5, 100, 600))
        assertEquals(100, AmbientLight.brightnessFor(5000f, 5, 100, 600))
        assertEquals(25, AmbientLight.brightnessFor(10f, 5, 100, 600))
        assertEquals(49, AmbientLight.brightnessFor(50f, 5, 100, 600))
        assertEquals(80, AmbientLight.brightnessFor(252f, 5, 100, 600))
    }

    @Test
    fun brightnessCurveRisesWithLight() {
        var last = 0
        for (lux in 0..2000 step 5) {
            val b = AmbientLight.brightnessFor(lux.toFloat(), 10, 80, 1000)
            assertTrue(b >= last)
            assertTrue(b in 10..80)
            last = b
        }
        assertEquals(80, last)
    }

    @Test
    fun brightnessCurveToleratesOddSettings() {
        // minimum above maximum: the minimum wins
        assertEquals(50, AmbientLight.brightnessFor(0f, 50, 30, 600))
        assertEquals(50, AmbientLight.brightnessFor(600f, 50, 30, 600))
        assertEquals(5, AmbientLight.brightnessFor(Float.NaN, 5, 100, 600))
        assertEquals(5, AmbientLight.brightnessFor(-4f, 5, 100, 600))
    }
}
