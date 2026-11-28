package de.eglobridge

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

data class MeshDevice(
    val meshId: Int,
    val name: String,
    val mac: String,
    val model: String,
    val vendor: String,
    val firmware: String,
    val type: String
) {
    val isLight get() = type.contains("light")
    val hasColor get() = type.contains("color")
    val hasTemperature get() = type.contains("temperature")
    val hasDimming get() = type.contains("dimming")

    fun toJson(): JSONObject = JSONObject()
        .put("meshId", meshId).put("name", name).put("mac", mac).put("model", model)
        .put("vendor", vendor).put("firmware", firmware).put("type", type)

    companion object {
        fun fromJson(o: JSONObject) = MeshDevice(
            o.getInt("meshId"), o.optString("name"), o.optString("mac"), o.optString("model"),
            o.optString("vendor"), o.optString("firmware"), o.optString("type")
        )

        /** Normalise MAC to upper case with colons. */
        fun normalizeMac(raw: String): String {
            val hex = raw.replace(":", "").replace("-", "").uppercase()
            if (hex.length != 12) return raw.uppercase()
            return hex.chunked(2).joinToString(":")
        }
    }
}

class Config(context: Context) {
    private val p = context.getSharedPreferences("bridge", Context.MODE_PRIVATE)
    @android.annotation.SuppressLint("HardwareIds")
    private val androidId: String = try {
        android.provider.Settings.Secure.getString(context.contentResolver, android.provider.Settings.Secure.ANDROID_ID) ?: ""
    } catch (_: Throwable) { "" }

    var awoxUser: String
        get() = p.getString("awoxUser", "")!!
        set(v) = p.edit().putString("awoxUser", v).apply()
    var awoxPassword: String
        get() = p.getString("awoxPassword", "")!!
        set(v) = p.edit().putString("awoxPassword", v).apply()

    var meshName: String
        get() = p.getString("meshName", "")!!
        set(v) = p.edit().putString("meshName", v).apply()
    var meshPassword: String
        get() = p.getString("meshPassword", "")!!
        set(v) = p.edit().putString("meshPassword", v).apply()

    var mqttHost: String
        get() = p.getString("mqttHost", "192.168.178.120")!!
        set(v) = p.edit().putString("mqttHost", v).apply()
    var mqttPort: Int
        get() = p.getInt("mqttPort", 1883)
        set(v) = p.edit().putInt("mqttPort", v).apply()
    var mqttUser: String
        get() = p.getString("mqttUser", "mqtt-eglo")!!
        set(v) = p.edit().putString("mqttUser", v).apply()
    var mqttPassword: String
        get() = p.getString("mqttPassword", "")!!
        set(v) = p.edit().putString("mqttPassword", v).apply()

    /** Name of this tablet (shown in Home Assistant; renaming keeps the MQTT id, see [bridgeId]). */
    var bridgeName: String
        get() = p.getString("bridgeName", null)
            // several identical tablets must not share a name (it is their MQTT id)
            ?: ("Tablet " + android.os.Build.MODEL + " " + androidId.takeLast(4).uppercase()).trim()
        set(v) = p.edit().putString("bridgeName", v.trim()).apply()

    /**
     * How an assistant (e.g. Claude) may set up this bridge: "ha" = centrally through Home Assistant
     * (settings via MQTT `config/set`), "mcp" = decentrally through this bridge's own MCP endpoint
     * (port [McpServer.PORT]), "both".
     */
    var assistantAccess: String
        get() = p.getString("assistantAccess", "ha") ?: "ha"
        set(v) = p.edit().putString("assistantAccess", if (v in listOf("ha", "mcp", "both")) v else "ha").apply()
    val allowsMqttSetup get() = assistantAccess != "mcp"
    val mcpEnabled get() = assistantAccess != "ha"

    /**
     * MQTT id of this bridge. Fixed on first use (from the name at that time), so renaming the
     * bridge later only changes its display name and Home Assistant keeps the same device/entities.
     */
    val bridgeId: String
        get() {
            p.getString("bridgeId", null)?.let { return it }
            val id = MqttBridge.slug(bridgeName)
            p.edit().putString("bridgeId", id).apply()
            return id
        }

    /** Takes over the MQTT id of the same tablet from the old app „EGLO Bridge“ (see [legacyChecked]). */
    fun adoptBridgeId(id: String) = p.edit().putString("bridgeId", id).apply()

    /**
     * Whether the retained settings of the old app („EGLO Bridge“, MQTT base `eglo_bridge`) were
     * already looked for. On the first MQTT connection the new app takes over the id, name and
     * dashboard settings of the old app on the same tablet, so Home Assistant keeps its devices.
     */
    var legacyChecked: Boolean
        get() = p.getBoolean("legacyChecked", false)
        set(v) = p.edit().putBoolean("legacyChecked", v).apply()

    var debugLog: Boolean
        get() = p.getBoolean("debugLog", false)
        set(v) = p.edit().putBoolean("debugLog", v).apply()
    var musicSensitivity: Float
        get() = p.getFloat("musicSensitivity", 1.0f)
        set(v) = p.edit().putFloat("musicSensitivity", v).apply()

    /** Mesh ids taking part in the music mode; null = all lamps. */
    var musicSelection: Set<Int>?
        get() = p.getString("musicSelection", null)?.split(',')?.mapNotNull { it.trim().toIntOrNull() }?.toSet()
        set(v) = p.edit().putString("musicSelection", v?.joinToString(",")).apply()

    /** Mesh ids of the lamps this bridge is responsible for; null = all lamps. */
    var assignedLamps: Set<Int>?
        get() = p.getString("assignedLamps", null)?.split(',')?.mapNotNull { it.trim().toIntOrNull() }?.toSet()
        set(v) = p.edit().putString("assignedLamps", v?.sorted()?.joinToString(",")).apply()

    fun isAssigned(meshId: Int): Boolean = assignedLamps?.contains(meshId) ?: true

    // ---- kiosk
    var kioskEnabled: Boolean
        get() = p.getBoolean("kioskEnabled", false)
        set(v) = p.edit().putBoolean("kioskEnabled", v).apply()
    var kioskUrl: String
        get() = p.getString("kioskUrl", null) ?: "http://$mqttHost:8123/"
        set(v) {
            val t = v.trim()
            val fixed = if (t.isEmpty() || t.contains("://")) t else "http://$t"
            p.edit().putString("kioskUrl", fixed).apply()
        }
    var kioskPin: String
        get() = p.getString("kioskPin", "1234")!!
        set(v) = p.edit().putString("kioskPin", v.trim()).apply()
    /** Minutes without touch until the screen goes dark; 0 = never. */
    var kioskScreenTimeout: Int
        get() = p.getInt("kioskScreenTimeout", 0)
        set(v) = p.edit().putInt("kioskScreenTimeout", v).apply()
    var kioskBrightness: Int
        get() = p.getInt("kioskBrightness", 80)
        set(v) = p.edit().putInt("kioskBrightness", v).apply()
    /** Screen brightness follows the tablet's ambient light sensor instead of [kioskBrightness]. */
    var kioskAutoBrightness: Boolean
        get() = p.getBoolean("kioskAutoBrightness", false)
        set(v) = p.edit().putBoolean("kioskAutoBrightness", v).apply()
    /** Automatic brightness: percent in a dark room. */
    var autoBrightnessMin: Int
        get() = p.getInt("autoBrightnessMin", 5)
        set(v) = p.edit().putInt("autoBrightnessMin", v).apply()
    /** Automatic brightness: percent in a bright room. */
    var autoBrightnessMax: Int
        get() = p.getInt("autoBrightnessMax", 100)
        set(v) = p.edit().putInt("autoBrightnessMax", v).apply()
    /** Automatic brightness: lux from which [autoBrightnessMax] applies. */
    var autoBrightnessFullLux: Int
        get() = p.getInt("autoBrightnessFullLux", 600)
        set(v) = p.edit().putInt("autoBrightnessFullLux", v).apply()

    /** Android display timeout to restore after the kiosk switched the screen off (ms). */
    var savedScreenTimeout: Int
        get() = p.getInt("savedScreenTimeout", 0)
        set(v) = p.edit().putInt("savedScreenTimeout", v).apply()

    // ---- voice satellite (ESPHome API for Home Assistant Assist)
    /** Tablet appears in Home Assistant as an ESPHome voice satellite (port 6053). */
    var voiceEnabled: Boolean
        get() = p.getBoolean("voiceEnabled", false)
        set(v) = p.edit().putBoolean("voiceEnabled", v).apply()
    /** Microphone muted (switch "Mikrofon stumm" in Home Assistant). */
    var voiceMuted: Boolean
        get() = p.getBoolean("voiceMuted", false)
        set(v) = p.edit().putBoolean("voiceMuted", v).apply()
    /** Audio processing Home Assistant applies to the microphone (0 = off, like ESPHome's default). 0..4 */
    var voiceNoiseSuppression: Int
        get() = p.getInt("voiceNoise", 0)
        set(v) = p.edit().putInt("voiceNoise", v.coerceIn(0, 4)).apply()
    /** Automatic gain target in dBFS, 0 = off. 0..31 */
    var voiceAutoGain: Int
        get() = p.getInt("voiceGain", 0)
        set(v) = p.edit().putInt("voiceGain", v.coerceIn(0, 31)).apply()
    /** Android microphone source, see [MicHub.source]. */
    var micSource: String
        get() = p.getString("micSource", "voice_recognition") ?: "voice_recognition"
        set(v) = p.edit().putString("micSource",
            if (v in listOf("voice_recognition", "mic", "unprocessed")) v else "voice_recognition").apply()
    /** Fixed microphone gain applied by Home Assistant. */
    var voiceVolumeMultiplier: Float
        get() = p.getFloat("voiceVolume", 1f)
        set(v) = p.edit().putFloat("voiceVolume", v.coerceIn(0.5f, 8f)).apply()

    /**
     * Stable pseudo MAC address for Home Assistant (unique id of the ESPHome device). Android hides
     * the real one, so it is derived once from the Android id ("locally administered" range 02:…).
     */
    val voiceMac: String
        get() {
            p.getString("voiceMac", null)?.let { return it }
            val h = java.security.MessageDigest.getInstance("SHA-256")
                .digest(("eglo-voice:" + androidId + ":" + bridgeId).toByteArray())
            val mac = (listOf(0x02) + (0 until 5).map { h[it].toInt() and 0xFF })
                .joinToString(":") { "%02X".format(it) }
            p.edit().putString("voiceMac", mac).apply()
            return mac
        }

    var enabled: Boolean
        get() = p.getBoolean("enabled", false)
        set(v) = p.edit().putBoolean("enabled", v).apply()

    var devices: List<MeshDevice>
        get() {
            val raw = p.getString("devices", "[]")!!
            val arr = JSONArray(raw)
            return (0 until arr.length()).map { MeshDevice.fromJson(arr.getJSONObject(it)) }
        }
        set(v) {
            val arr = JSONArray()
            v.forEach { arr.put(it.toJson()) }
            p.edit().putString("devices", arr.toString()).apply()
        }

    val isComplete: Boolean
        get() = meshName.isNotEmpty() && meshPassword.isNotEmpty() && devices.isNotEmpty() && mqttHost.isNotEmpty()
}
