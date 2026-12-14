package com.munaxa.work

import android.app.NotificationChannel
import android.app.NotificationManager
import android.os.Build
import android.os.Bundle
import android.view.WindowManager
import io.flutter.embedding.android.FlutterFragmentActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

// FlutterFragmentActivity, because the fingerprint or face lock (local_auth) needs a fragment host.
//
// "munaxa/secure_screen" lets a screen that shows pay keep itself out of screenshots and the
// recent-apps preview (FLAG_SECURE) while it is open, and only then (Phase 19.1, Security).
//
// "munaxa/passkeys" signs in with, and adds, a passkey through Android's Credential Manager
// (PasskeyChannel, Identity ADR-0018).
//
// "approvals" is the notification channel every Work push uses (the manifest names it as Firebase's
// default). Without it Android files pushes under its own "Miscellaneous" channel, which does not
// alert, so a push could wait silently until the screen was turned on.
class MainActivity : FlutterFragmentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                getString(R.string.push_channel_id),
                getString(R.string.push_channel_name),
                NotificationManager.IMPORTANCE_HIGH,
            )
            channel.description = getString(R.string.push_channel_description)
            channel.enableVibration(true)
            getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
        }
    }

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        PasskeyChannel(this, flutterEngine.dartExecutor.binaryMessenger)
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "munaxa/secure_screen")
            .setMethodCallHandler { call, result ->
                when (call.method) {
                    "secure" -> {
                        if (call.arguments == true) {
                            window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
                        } else {
                            window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
                        }
                        result.success(null)
                    }
                    else -> result.notImplemented()
                }
            }
    }
}
