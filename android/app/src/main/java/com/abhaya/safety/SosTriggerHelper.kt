package com.abhaya.safety

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.provider.Settings
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * Policy-compliant Android SOS helpers.
 * - Uses Intent.ACTION_SENDTO (smsto:) so the user taps Send in their SMS app (no SEND_SMS needed).
 * - Uses Intent.ACTION_DIAL (tel:) so the user confirms calls (no CALL_PHONE needed).
 * - Never claims an SMS, call, or location share was delivered automatically.
 */
object SosTriggerHelper {
    const val EXTRA_START_SOS_COUNTDOWN = "com.abhaya.safety.EXTRA_START_SOS_COUNTDOWN"

    fun buildEmergencyMessage(location: SosLocationResult?): String {
        val formatter = SimpleDateFormat("dd MMM yyyy, hh:mm a", Locale("en", "IN"))
        val lines = mutableListOf(
            "EMERGENCY SOS from ABHAYA 2.0. I may need urgent help.",
            "Time: ${formatter.format(Date())}"
        )
        if (location != null) {
            val mapUrl = String.format(
                Locale.US,
                "https://www.google.com/maps?q=%.6f,%.6f",
                location.latitude,
                location.longitude
            )
            val label = if (location.isLastKnown) "Last known location" else "Current location"
            lines.add("$label: $mapUrl (±${location.accuracyMeters}m)")
        } else {
            lines.add("Location: Unavailable (GPS permission denied or signal not ready).")
        }
        lines.add("If you cannot reach me, please contact India Emergency Helpline 112.")
        return lines.joinToString("\n")
    }

    /**
     * Prepares a bulk SMS draft strictly for PERSONAL trusted contacts (never includes 112).
     */
    fun createBulkSmsIntent(trustedContacts: List<TrustedContactSlot>, message: String): Intent? {
        val personalNumbers = trustedContacts
            .filter { !it.isEmergencyService && it.phone != "112" }
            .map { it.phone.filter { ch -> ch.isDigit() || ch == '+' } }
            .filter { it.isNotEmpty() }
            .take(3)

        if (personalNumbers.isEmpty()) return null
        val uri = Uri.parse("smsto:${personalNumbers.joinToString(";")}")
        return Intent(Intent.ACTION_SENDTO, uri).apply {
            putExtra("sms_body", message)
        }
    }

    fun createSingleSmsIntent(phone: String, message: String): Intent {
        val clean = phone.filter { ch -> ch.isDigit() || ch == '+' }
        return Intent(Intent.ACTION_SENDTO, Uri.parse("smsto:$clean")).apply {
            putExtra("sms_body", message)
        }
    }

    fun createDialIntent(phone: String): Intent {
        val clean = phone.filter { ch -> ch.isDigit() || ch == '+' }
        return Intent(Intent.ACTION_DIAL, Uri.parse("tel:$clean"))
    }

    /**
     * Opens Android's native Safety & Emergency Settings where users configure OS-level
     * Emergency SOS (rapid power-button presses). Falls back cleanly to main Settings.
     */
    fun openSystemEmergencySosSettings(context: Context): Boolean {
        val candidates = listOf(
            Intent("android.settings.EMERGENCY_SOS_SETTINGS"),
            Intent("android.settings.SAFETY_CENTER"),
            Intent(Settings.ACTION_SETTINGS)
        )
        for (intent in candidates) {
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            try {
                context.startActivity(intent)
                return true
            } catch (_: Exception) {
                // Try next fallback settings screen
            }
        }
        return false
    }

    fun vibratePulse(context: Context, milliseconds: Long = 180L) {
        try {
            val vibrator = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                val vm = context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager
                vm?.defaultVibrator
            } else {
                @Suppress("DEPRECATION")
                context.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
            }
            vibrator?.vibrate(
                VibrationEffect.createOneShot(milliseconds, VibrationEffect.DEFAULT_AMPLITUDE)
            )
        } catch (_: Exception) {
            // ignore unsupported vibration errors
        }
    }
}
