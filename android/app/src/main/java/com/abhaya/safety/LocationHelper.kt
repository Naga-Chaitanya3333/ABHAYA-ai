package com.abhaya.safety

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationManager
import android.os.Build
import android.os.CancellationSignal
import androidx.core.content.ContextCompat

data class SosLocationResult(
    val latitude: Double,
    val longitude: Double,
    val accuracyMeters: Int,
    val timestampMs: Long,
    val isLastKnown: Boolean
)

/**
 * Fetches current device location with explicit permission checks using standard Android
 * LocationManager (zero proprietary Play Services dependency). Always labels last-known
 * fallback coordinates honestly.
 */
object LocationHelper {
    fun hasLocationPermission(context: Context): Boolean {
        val fine = ContextCompat.checkSelfPermission(
            context,
            Manifest.permission.ACCESS_FINE_LOCATION
        ) == PackageManager.PERMISSION_GRANTED
        val coarse = ContextCompat.checkSelfPermission(
            context,
            Manifest.permission.ACCESS_COARSE_LOCATION
        ) == PackageManager.PERMISSION_GRANTED
        return fine || coarse
    }

    fun fetchBestLocation(
        context: Context,
        onComplete: (SosLocationResult?) -> Unit
    ): CancellationSignal? {
        if (!hasLocationPermission(context)) {
            onComplete(null)
            return null
        }

        val lm = context.getSystemService(Context.LOCATION_SERVICE) as? LocationManager
        if (lm == null) {
            onComplete(null)
            return null
        }

        val provider = when {
            isProviderReady(lm, LocationManager.GPS_PROVIDER) -> LocationManager.GPS_PROVIDER
            isProviderReady(lm, LocationManager.NETWORK_PROVIDER) -> LocationManager.NETWORK_PROVIDER
            else -> {
                onComplete(findBestLastKnown(lm))
                return null
            }
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            val signal = CancellationSignal()
            try {
                lm.getCurrentLocation(
                    provider,
                    signal,
                    ContextCompat.getMainExecutor(context)
                ) { location ->
                    if (location != null) {
                        onComplete(location.toResult(isLastKnown = false))
                    } else {
                        onComplete(findBestLastKnown(lm))
                    }
                }
                return signal
            } catch (_: SecurityException) {
                onComplete(null)
                return null
            }
        }

        onComplete(findBestLastKnown(lm))
        return null
    }

    private fun isProviderReady(lm: LocationManager, provider: String): Boolean =
        try {
            lm.isProviderEnabled(provider)
        } catch (_: Exception) {
            false
        }

    private fun findBestLastKnown(lm: LocationManager): SosLocationResult? {
        val providers = listOf(
            LocationManager.GPS_PROVIDER,
            LocationManager.NETWORK_PROVIDER,
            LocationManager.PASSIVE_PROVIDER
        )
        var best: Location? = null
        for (p in providers) {
            val candidate = try {
                lm.getLastKnownLocation(p)
            } catch (_: SecurityException) {
                null
            } catch (_: Exception) {
                null
            }
            if (candidate != null && (best == null || candidate.time > best.time)) {
                best = candidate
            }
        }
        return best?.toResult(isLastKnown = true)
    }

    private fun Location.toResult(isLastKnown: Boolean): SosLocationResult =
        SosLocationResult(
            latitude = latitude,
            longitude = longitude,
            accuracyMeters = accuracy.toInt().coerceAtLeast(0),
            timestampMs = if (time > 0) time else System.currentTimeMillis(),
            isLastKnown = isLastKnown
        )
}
