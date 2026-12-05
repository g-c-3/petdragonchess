package com.petdragon.app

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller

/** Gets the result of an update install session and opens the system confirm screen when it asks for one. */
class InstallStatusReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context, intent: Intent) {
        val updater = Updater.active
        when (intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)) {
            PackageInstaller.STATUS_PENDING_USER_ACTION -> {
                @Suppress("DEPRECATION")
                val confirm = intent.getParcelableExtra<Intent>(Intent.EXTRA_INTENT)
                if (confirm == null) {
                    updater?.emit("error", "message" to "Could not open the installer")
                } else {
                    runCatching { context.startActivity(confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
                        .onSuccess { updater?.emit("confirm") }
                        .onFailure { updater?.emit("error", "message" to "Could not open the installer") }
                }
            }
            PackageInstaller.STATUS_SUCCESS -> updater?.emit("done")
            PackageInstaller.STATUS_FAILURE_ABORTED -> updater?.emit("error", "message" to "Install cancelled")
            PackageInstaller.STATUS_FAILURE_CONFLICT, PackageInstaller.STATUS_FAILURE_INCOMPATIBLE ->
                updater?.emit(
                    "error",
                    "message" to "Signed with a different key. Uninstall Pet Dragon once, then install the release."
                )
            else -> updater?.emit("error", "message" to "Install failed")
        }
    }
}
