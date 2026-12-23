package com.abhaya.safety

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.widget.RemoteViews

/**
 * 1-tap Home Screen Widget that opens ABHAYA's cancellable 5-second SOS countdown.
 * Gives fast emergency access without unsupported power-button interception.
 */
class SosAppWidgetProvider : AppWidgetProvider() {

    override fun onUpdate(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetIds: IntArray
    ) {
        val launchIntent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
            putExtra(SosTriggerHelper.EXTRA_START_SOS_COUNTDOWN, true)
        }
        val pendingIntent = PendingIntent.getActivity(
            context,
            REQUEST_CODE_WIDGET_SOS,
            launchIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        for (widgetId in appWidgetIds) {
            val views = RemoteViews(context.packageName, R.layout.widget_sos).apply {
                setOnClickPendingIntent(R.id.widget_sos_button, pendingIntent)
            }
            appWidgetManager.updateAppWidget(widgetId, views)
        }
    }

    companion object {
        private const val REQUEST_CODE_WIDGET_SOS = 2002
    }
}
