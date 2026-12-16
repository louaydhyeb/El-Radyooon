package expo.modules.homewidget

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import com.facebook.react.HeadlessJsTaskService
import com.facebook.react.bridge.Arguments
import com.facebook.react.jstasks.HeadlessJsTaskConfig

/**
 * Starts the radio when the widget is tapped while the app isn't running. It loads the app's
 * JavaScript without a screen and runs the "WidgetPlay" task (src/services/widgetPlayTask.ts).
 * Once the radio plays, expo-audio's own service keeps the app alive and this one stops.
 */
class WidgetPlayService : HeadlessJsTaskService() {
  private var started = false

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    // Android requires this after every startForegroundService(), even for a repeated tap.
    showNotification()
    if (!started) {
      started = true
      startTask(HeadlessJsTaskConfig(TASK, Arguments.createMap(), TIMEOUT_MS, true))
    }
    // Never replayed: the radio must not start by itself later.
    return START_NOT_STICKY
  }

  private fun showNotification() {
    val manager = getSystemService(NotificationManager::class.java)
    val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      manager.createNotificationChannel(
        NotificationChannel(CHANNEL, getString(R.string.widget_channel), NotificationManager.IMPORTANCE_LOW),
      )
      Notification.Builder(this, CHANNEL)
    } else {
      @Suppress("DEPRECATION")
      Notification.Builder(this)
    }
    val notification = builder
      .setSmallIcon(R.drawable.widget_ic_notification)
      .setContentTitle(getString(R.string.widget_name))
      .setContentText(getString(R.string.widget_connecting))
      .setCategory(Notification.CATEGORY_TRANSPORT)
      .build()
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK)
    } else {
      startForeground(NOTIFICATION_ID, notification)
    }
  }

  companion object {
    private const val TASK = "WidgetPlay"
    private const val TIMEOUT_MS = 60_000L
    private const val CHANNEL = "el-radyooon-widget"
    private const val NOTIFICATION_ID = 4207

    /** Returns false when Android refuses to start it. */
    fun start(context: Context): Boolean {
      return try {
        val intent = Intent(context, WidgetPlayService::class.java)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
          context.startForegroundService(intent)
        } else {
          context.startService(intent)
        }
        true
      } catch (_: Exception) {
        false
      }
    }
  }
}
