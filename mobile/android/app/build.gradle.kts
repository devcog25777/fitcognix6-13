import java.io.File
import java.util.Base64
import java.util.Properties

plugins {
    id("com.android.application")
    // The Flutter Gradle Plugin must be applied after the Android and Kotlin Gradle plugins.
    id("dev.flutter.flutter-gradle-plugin")
}

// Release signing, optional. Reads android/key.properties (local builds) or, when that file is
// absent, the ANDROID_KEYSTORE_BASE64 / ANDROID_KEYSTORE_PASSWORD / ANDROID_KEY_ALIAS /
// ANDROID_KEY_PASSWORD environment variables (CI, from repository secrets). With neither, the
// release build falls back to the debug key so `flutter build apk --release` always works.
// How to create the keystore and add the secrets: docs/RELEASE-SIGNING.md.
data class ReleaseKey(val storeFile: File, val storePassword: String, val keyAlias: String, val keyPassword: String)

val releaseKey: ReleaseKey? = run {
    val propsFile = rootProject.file("key.properties")
    if (propsFile.isFile) {
        val p = Properties().apply { propsFile.inputStream().use { load(it) } }
        val store = p.getProperty("storeFile")?.let { rootProject.file(it) }
        val storePassword = p.getProperty("storePassword")
        val alias = p.getProperty("keyAlias")
        val keyPassword = p.getProperty("keyPassword")
        if (store != null && store.isFile && !storePassword.isNullOrEmpty() && !alias.isNullOrEmpty() && !keyPassword.isNullOrEmpty()) {
            return@run ReleaseKey(store, storePassword, alias, keyPassword)
        }
        logger.warn("FitCognix: android/key.properties is incomplete or its storeFile is missing; trying environment variables.")
    }
    val b64 = System.getenv("ANDROID_KEYSTORE_BASE64")?.trim()
    val storePassword = System.getenv("ANDROID_KEYSTORE_PASSWORD")
    val alias = System.getenv("ANDROID_KEY_ALIAS")
    val keyPassword = System.getenv("ANDROID_KEY_PASSWORD")
    if (b64.isNullOrEmpty() || storePassword.isNullOrEmpty() || alias.isNullOrEmpty() || keyPassword.isNullOrEmpty()) return@run null
    val out = layout.buildDirectory.file("release-signing/release.jks").get().asFile
    out.parentFile.mkdirs()
    out.writeBytes(Base64.getMimeDecoder().decode(b64))
    ReleaseKey(out, storePassword, alias, keyPassword)
}

android {
    // `in` is a Java keyword, so the code namespace is com.fitcognix.mobile; the
    // store applicationId can still be in.fitcognix.fitcognix.
    namespace = "com.fitcognix.mobile"
    // health / Health Connect 1.2 need compileSdk 37.
    compileSdk = maxOf(37, flutter.compileSdkVersion)
    ndkVersion = flutter.ndkVersion

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    defaultConfig {
        applicationId = "in.fitcognix.fitcognix"
        // You can update the following values to match your application needs.
        // For more information, see: https://flutter.dev/to/review-gradle-config.
        // health (Health Connect) needs API 26.
        minSdk = maxOf(26, flutter.minSdkVersion)
        targetSdk = flutter.targetSdkVersion
        // Uses the version code from pubspec.yaml. When using split APKs, 1000 * ABI_VERSION
        // is added automatically by Flutter. (https://developer.android.com/studio/build/configure-apk-splits#configure-APK-versions)
        // You can force using the value of versionCode by specifying the `-P force-version-code-ignoring-abi=true`
        // flag during build.
        versionCode = flutter.versionCode
        versionName = flutter.versionName
    }

    signingConfigs {
        val key = releaseKey
        if (key != null) {
            create("release") {
                storeFile = key.storeFile
                storePassword = key.storePassword
                keyAlias = key.keyAlias
                keyPassword = key.keyPassword
            }
        }
    }

    buildTypes {
        release {
            signingConfig = if (releaseKey != null) {
                signingConfigs.getByName("release")
            } else {
                logger.warn("FitCognix: no release keystore configured; the release build is signed with the debug key.")
                signingConfigs.getByName("debug")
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
