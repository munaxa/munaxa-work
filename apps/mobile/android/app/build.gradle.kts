import java.io.FileInputStream
import java.util.Properties

plugins {
    id("com.android.application")
    // The Flutter Gradle Plugin must be applied after the Android and Kotlin Gradle plugins.
    id("dev.flutter.flutter-gradle-plugin")
}

// Signing, in this order (apps/mobile/README.md, "Signing"):
//  1. the owner's upload key: android/key.properties (gitignored) or the MUNAXA_ANDROID_*
//     environment variables a build machine provides. Store and production builds only.
//  2. -PmunaxaTestingSigning=true: the committed Testing key (apps/mobile/docs/testing_signing.md),
//     for the APK people install against Testing. Never for a store.
//  3. otherwise a release build is UNSIGNED, so it can never reach a store with a stand-in key.
val keyProperties = Properties().apply {
    val file = rootProject.file("key.properties")
    if (file.exists()) FileInputStream(file).use { load(it) }
}
fun signingValue(property: String, env: String): String? =
    keyProperties.getProperty(property) ?: System.getenv(env)
val releaseStoreFile = signingValue("storeFile", "MUNAXA_ANDROID_KEYSTORE")
val hasReleaseKey = releaseStoreFile != null &&
    signingValue("storePassword", "MUNAXA_ANDROID_KEYSTORE_PASSWORD") != null &&
    signingValue("keyAlias", "MUNAXA_ANDROID_KEY_ALIAS") != null &&
    signingValue("keyPassword", "MUNAXA_ANDROID_KEY_PASSWORD") != null
val testingSigning = (project.findProperty("munaxaTestingSigning") as String?) == "true"
val workHost = (project.findProperty("munaxaWorkHost") as String?) ?: "work.test.munaxa.com"
// The Testing key is public. It may only ever sign an app that talks to Testing.
if (testingSigning && workHost != "work.test.munaxa.com") {
    throw GradleException("munaxaTestingSigning is for Testing only, not for host $workHost.")
}
if (testingSigning && hasReleaseKey) {
    throw GradleException("Choose one signing key: the owner's upload key or the Testing key.")
}

android {
    namespace = "com.munaxa.work"
    compileSdk = flutter.compileSdkVersion
    ndkVersion = flutter.ndkVersion

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    defaultConfig {
        applicationId = "com.munaxa.work"
        // flutter_secure_storage and local_auth need API 23 or later.
        minSdk = maxOf(flutter.minSdkVersion, 23)
        targetSdk = flutter.targetSdkVersion
        versionCode = flutter.versionCode
        versionName = flutter.versionName
        // The Work host whose sign-in return link this app claims (AndroidManifest.xml). Testing by
        // default; a production build passes -PmunaxaWorkHost=<the production Work host>.
        manifestPlaceholders["munaxaWorkHost"] = workHost
    }

    signingConfigs {
        if (hasReleaseKey) {
            create("release") {
                storeFile = file(releaseStoreFile!!)
                storePassword = signingValue("storePassword", "MUNAXA_ANDROID_KEYSTORE_PASSWORD")
                keyAlias = signingValue("keyAlias", "MUNAXA_ANDROID_KEY_ALIAS")
                keyPassword = signingValue("keyPassword", "MUNAXA_ANDROID_KEY_PASSWORD")
            }
        }
        create("testing") {
            storeFile = rootProject.file("testing-signing/munaxa-work-testing.jks")
            storePassword = "munaxa-work-testing"
            keyAlias = "munaxa-work-testing"
            keyPassword = "munaxa-work-testing"
        }
    }

    buildTypes {
        release {
            signingConfig = when {
                hasReleaseKey -> signingConfigs.getByName("release")
                testingSigning -> signingConfigs.getByName("testing")
                else -> null
            }
        }
    }
}

kotlin {
    compilerOptions {
        jvmTarget = org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17
    }
}

flutter {
    source = "../.."
}

// Passkeys (Identity ADR-0018): Android's own Credential Manager, called from MainActivity's
// "munaxa/passkeys" channel. The Play services module brings passkeys to Android 9 to 13; on 14 and
// later the system answers itself. Apache 2.0, from Google's Maven repository like the rest of AndroidX.
dependencies {
    implementation("androidx.credentials:credentials:1.5.0")
    implementation("androidx.credentials:credentials-play-services-auth:1.5.0")
}
