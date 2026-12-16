package expo.modules.appupdate

import android.app.Activity
import com.google.android.play.core.appupdate.AppUpdateInfo
import com.google.android.play.core.appupdate.AppUpdateManager
import com.google.android.play.core.appupdate.AppUpdateManagerFactory
import com.google.android.play.core.appupdate.AppUpdateOptions
import com.google.android.play.core.install.InstallStateUpdatedListener
import com.google.android.play.core.install.model.AppUpdateType
import com.google.android.play.core.install.model.InstallStatus
import com.google.android.play.core.install.model.UpdateAvailability
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

private const val STATUS_EVENT = "onStatus"
private const val ERROR = "ERR_APP_UPDATE"

/** Google Play's flexible updates: downloaded while the app is used, installed on request. */
class AppUpdateModule : Module() {
  private val options = AppUpdateOptions.newBuilder(AppUpdateType.FLEXIBLE).build()
  private var created: AppUpdateManager? = null

  private val listener = InstallStateUpdatedListener { state ->
    val status = statusOf(state.installStatus())
    if (status != null) {
      val total = state.totalBytesToDownload()
      val progress = if (total > 0) state.bytesDownloaded().toDouble() / total else 0.0
      sendEvent(STATUS_EVENT, mapOf("status" to status, "progress" to progress))
    }
  }

  /** Only used on the main queue. */
  private val manager: AppUpdateManager
    get() = created ?: createManager().also {
      it.registerListener(listener)
      created = it
    }

  private fun createManager(): AppUpdateManager {
    val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
    return AppUpdateManagerFactory.create(context.applicationContext)
  }

  override fun definition() = ModuleDefinition {
    Name("AppUpdate")
    Events(STATUS_EVENT)

    OnDestroy {
      created?.unregisterListener(listener)
      created = null
    }

    AsyncFunction("check") { promise: Promise ->
      manager.appUpdateInfo
        .addOnSuccessListener { info ->
          promise.resolve(
            mapOf("status" to statusOf(info), "versionCode" to info.availableVersionCode())
          )
        }
        .addOnFailureListener { promise.reject(ERROR, it.message, it) }
    }.runOnQueue(Queues.MAIN)

    // An AppUpdateInfo can open the panel only once, so a new one is fetched each time.
    AsyncFunction("start") { promise: Promise ->
      manager.appUpdateInfo
        .addOnSuccessListener { info -> showPanel(info, promise) }
        .addOnFailureListener { promise.reject(ERROR, it.message, it) }
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("complete") { promise: Promise ->
      manager.completeUpdate()
        .addOnSuccessListener { promise.resolve(null) }
        .addOnFailureListener { promise.reject(ERROR, it.message, it) }
    }.runOnQueue(Queues.MAIN)
  }

  private fun showPanel(info: AppUpdateInfo, promise: Promise) {
    val activity = appContext.currentActivity
    if (activity == null || statusOf(info) != "available") {
      promise.resolve("failed")
      return
    }
    manager.startUpdateFlow(info, activity, options)
      .addOnSuccessListener { result ->
        promise.resolve(
          when (result) {
            Activity.RESULT_OK -> "accepted"
            Activity.RESULT_CANCELED -> "refused"
            else -> "failed"
          }
        )
      }
      .addOnFailureListener { promise.reject(ERROR, it.message, it) }
  }

  private fun statusOf(info: AppUpdateInfo): String {
    val installing = statusOf(info.installStatus())
    return when {
      installing == "downloading" || installing == "downloaded" -> installing
      info.updateAvailability() == UpdateAvailability.UPDATE_AVAILABLE &&
        info.isUpdateTypeAllowed(options) -> "available"
      else -> "none"
    }
  }

  private fun statusOf(installStatus: Int): String? = when (installStatus) {
    InstallStatus.PENDING, InstallStatus.DOWNLOADING -> "downloading"
    InstallStatus.DOWNLOADED -> "downloaded"
    InstallStatus.FAILED, InstallStatus.CANCELED -> "failed"
    else -> null
  }
}
