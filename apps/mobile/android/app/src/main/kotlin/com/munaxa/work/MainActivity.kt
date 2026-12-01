package com.munaxa.work

import android.view.WindowManager
import io.flutter.embedding.android.FlutterFragmentActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

// FlutterFragmentActivity, because the fingerprint or face lock (local_auth) needs a fragment host.
//
// "munaxa/secure_screen" lets a screen that shows pay keep itself out of screenshots and the
// recent-apps preview (FLAG_SECURE) while it is open, and only then (Phase 19.1, Security).
class MainActivity : FlutterFragmentActivity() {
    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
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
