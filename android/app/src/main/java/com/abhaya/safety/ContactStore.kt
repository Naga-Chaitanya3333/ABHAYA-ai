package com.abhaya.safety

import android.content.Context
import org.json.JSONObject

data class TrustedContactSlot(
    val slot: Int,
    val name: String,
    val phone: String,
    val relationship: String,
    val isEmergencyService: Boolean = false
)

/**
 * Local app-private storage for exactly 3 primary emergency contact slots.
 * Slots 1 & 2 strictly hold personal trusted contacts (Indian mobile/STD).
 * Slot 3 holds either a personal trusted contact OR official India Emergency Helpline 112.
 */
object ContactStore {
    private const val PREFS_NAME = "abhaya_sos_contacts_v1"
    private const val KEY_SLOT_PREFIX = "slot_"
    private val EMERGENCY_SHORTCODES = setOf(
        "100", "101", "102", "108", "109", "112", "139", "181", "1091", "1098", "1930", "14567"
    )

    fun loadSlot(context: Context, slot: Int): TrustedContactSlot? {
        require(slot in 1..3)
        val raw = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .getString("$KEY_SLOT_PREFIX$slot", null) ?: return null
        return try {
            val obj = JSONObject(raw)
            val phone = obj.optString("phone", "").trim()
            val name = obj.optString("name", "").trim()
            if (phone.isEmpty() || name.isEmpty()) return null
            TrustedContactSlot(
                slot = slot,
                name = name,
                phone = phone,
                relationship = obj.optString("relationship", "Trusted Person"),
                isEmergencyService = obj.optBoolean("isEmergencyService", false)
            )
        } catch (_: Exception) {
            null
        }
    }

    fun loadAllSlots(context: Context): List<TrustedContactSlot?> =
        (1..3).map { loadSlot(context, it) }

    fun saveSlot(context: Context, contact: TrustedContactSlot): Result<TrustedContactSlot> {
        if (contact.slot !in 1..3) {
            return Result.failure(IllegalArgumentException("Only slots 1, 2, and 3 are supported."))
        }
        val cleanName = contact.name.trim().take(100)
        if (cleanName.length < 2) {
            return Result.failure(IllegalArgumentException("Enter a name with at least 2 characters."))
        }

        if (contact.isEmergencyService) {
            if (contact.slot != 3) {
                return Result.failure(
                    IllegalArgumentException("Official helpline 112 can only be saved in Slot 3.")
                )
            }
            val saved = TrustedContactSlot(
                slot = 3,
                name = "India Emergency Helpline (ERSS)",
                phone = "112",
                relationship = "Official Emergency Service",
                isEmergencyService = true
            )
            persist(context, saved)
            return Result.success(saved)
        }

        val normalized = validateIndianPhone(contact.phone)
            ?: return Result.failure(
                IllegalArgumentException(
                    "Enter a valid 10-digit Indian mobile/STD number (e.g. +91 98765 43210). Helplines cannot be saved as personal contacts."
                )
            )

        val saved = contact.copy(
            name = cleanName,
            phone = normalized,
            relationship = contact.relationship.trim().ifEmpty { "Trusted Person" }.take(50),
            isEmergencyService = false
        )
        persist(context, saved)
        return Result.success(saved)
    }

    fun clearSlot(context: Context, slot: Int) {
        if (slot !in 1..3) return
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .remove("$KEY_SLOT_PREFIX$slot")
            .apply()
    }

    private fun persist(context: Context, contact: TrustedContactSlot) {
        val json = JSONObject().apply {
            put("slot", contact.slot)
            put("name", contact.name)
            put("phone", contact.phone)
            put("relationship", contact.relationship)
            put("isEmergencyService", contact.isEmergencyService)
        }
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putString("$KEY_SLOT_PREFIX${contact.slot}", json.toString())
            .apply()
    }

    fun validateIndianPhone(raw: String): String? {
        val cleaned = raw.trim()
        if (!cleaned.matches(Regex("^[+0-9\\s\\-()]+$"))) return null
        val digits = cleaned.filter { it.isDigit() }
        if (digits in EMERGENCY_SHORTCODES) return null

        val hasPrefix = cleaned.startsWith("+") ||
            (digits.length == 12 && digits.startsWith("91")) ||
            (digits.length == 11 && digits.startsWith("0"))

        val national = when {
            cleaned.startsWith("+") && digits.length == 12 && digits.startsWith("91") -> digits.drop(2)
            digits.length == 12 && digits.startsWith("91") -> digits.drop(2)
            digits.length == 11 && digits.startsWith("0") -> digits.drop(1)
            digits.length == 10 -> digits
            else -> return null
        }

        val isMobile = national.matches(Regex("^[6-9]\\d{9}$"))
        val isStd = hasPrefix && national.matches(Regex("^[1-8]\\d{9}$")) && !isMobile
        if (!isMobile && !isStd) return null

        return if (isMobile) {
            "+91 ${national.substring(0, 5)} ${national.substring(5)}"
        } else {
            "+91 ${national.substring(0, 2)} ${national.substring(2, 6)} ${national.substring(6)}"
        }
    }
}
