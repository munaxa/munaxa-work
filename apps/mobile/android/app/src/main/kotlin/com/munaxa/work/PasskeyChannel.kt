package com.munaxa.work

import android.app.Activity
import android.os.Build
import android.os.CancellationSignal
import androidx.core.content.ContextCompat
import androidx.credentials.CreateCredentialResponse
import androidx.credentials.CreatePublicKeyCredentialRequest
import androidx.credentials.CreatePublicKeyCredentialResponse
import androidx.credentials.CredentialManager
import androidx.credentials.CredentialManagerCallback
import androidx.credentials.GetCredentialRequest
import androidx.credentials.GetCredentialResponse
import androidx.credentials.GetPublicKeyCredentialOption
import androidx.credentials.PublicKeyCredential
import androidx.credentials.exceptions.CreateCredentialCancellationException
import androidx.credentials.exceptions.CreateCredentialException
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.GetCredentialException
import androidx.credentials.exceptions.NoCredentialException
import io.flutter.plugin.common.BinaryMessenger
import io.flutter.plugin.common.MethodChannel

/**
 * "munaxa/passkeys": the phone's passkeys, through Android's Credential Manager (Identity ADR-0018).
 *
 * JSON in, JSON out. `create` takes the options Identity sent for a new passkey and answers the
 * phone's signed registration; `get` takes the sign-in options and answers the signed assertion.
 * Both are passed to Identity unchanged, which checks them. Nothing here keeps or reads a key: the
 * private key never leaves the phone's password manager (Google Password Manager or another one the
 * person chose).
 *
 * A failure answers one of: `cancelled` (the person closed the sheet), `none` (no Munaxa passkey on
 * this phone), `unsupported` (Android older than 9), or `failed`.
 */
class PasskeyChannel(private val activity: Activity, messenger: BinaryMessenger) {
    private val manager = CredentialManager.create(activity)
    private val executor = ContextCompat.getMainExecutor(activity)

    init {
        MethodChannel(messenger, "munaxa/passkeys").setMethodCallHandler { call, result ->
            val options = call.arguments as? String
            when {
                call.method != "create" && call.method != "get" -> result.notImplemented()
                options == null -> result.error("failed", null, null)
                Build.VERSION.SDK_INT < Build.VERSION_CODES.P -> result.error("unsupported", null, null)
                call.method == "create" -> create(options, result)
                else -> get(options, result)
            }
        }
    }

    private fun create(options: String, result: MethodChannel.Result) {
        val request = try {
            CreatePublicKeyCredentialRequest(options)
        } catch (e: Exception) {
            result.error("failed", null, null)
            return
        }
        manager.createCredentialAsync(
            activity,
            request,
            CancellationSignal(),
            executor,
            object : CredentialManagerCallback<CreateCredentialResponse, CreateCredentialException> {
                override fun onResult(response: CreateCredentialResponse) {
                    if (response is CreatePublicKeyCredentialResponse) {
                        result.success(response.registrationResponseJson)
                    } else {
                        result.error("failed", null, null)
                    }
                }

                override fun onError(e: CreateCredentialException) {
                    result.error(if (e is CreateCredentialCancellationException) "cancelled" else "failed", null, null)
                }
            },
        )
    }

    private fun get(options: String, result: MethodChannel.Result) {
        val request = try {
            GetCredentialRequest(listOf(GetPublicKeyCredentialOption(options)))
        } catch (e: Exception) {
            result.error("failed", null, null)
            return
        }
        manager.getCredentialAsync(
            activity,
            request,
            CancellationSignal(),
            executor,
            object : CredentialManagerCallback<GetCredentialResponse, GetCredentialException> {
                override fun onResult(response: GetCredentialResponse) {
                    val credential = response.credential
                    if (credential is PublicKeyCredential) {
                        result.success(credential.authenticationResponseJson)
                    } else {
                        result.error("failed", null, null)
                    }
                }

                override fun onError(e: GetCredentialException) {
                    val code = when (e) {
                        is GetCredentialCancellationException -> "cancelled"
                        is NoCredentialException -> "none"
                        else -> "failed"
                    }
                    result.error(code, null, null)
                }
            },
        )
    }
}
