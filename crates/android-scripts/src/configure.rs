use std::env;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

use crate::xml::validate_xml;

const MAIN_ACTIVITY_KT: &str = r#"package es.proyecta.ensayo

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.activity.enableEdgeToEdge
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import org.json.JSONObject

class MainActivity : TauriActivity() {
  @Volatile private var webViewRef: WebView? = null
  @Volatile private var pendingLanUrl: String? = null

  private inner class AndroidBridge {
    @JavascriptInterface
    fun setViewerFullscreen(enabled: Boolean) {
      runOnUiThread {
        val controller = WindowInsetsControllerCompat(window, window.decorView)
        controller.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        if (enabled) controller.hide(WindowInsetsCompat.Type.systemBars())
        else controller.show(WindowInsetsCompat.Type.systemBars())
      }
    }

    @JavascriptInterface
    fun consumePendingLanUrl(): String? {
      val current = pendingLanUrl
      pendingLanUrl = null
      return current
    }
  }

  private fun isProyectaLanUri(raw: String?): Boolean {
    if (raw.isNullOrBlank()) return false
    val uri = runCatching { Uri.parse(raw.trim()) }.getOrNull() ?: return false
    if (uri.scheme != "http" || !uri.userInfo.isNullOrEmpty()) return false
    val host = uri.host ?: return false
    val parts = host.split('.')
    if (parts.size != 4) return false
    val octets = parts.map { it.toIntOrNull() ?: return false }
    if (octets.any { it !in 0..255 }) return false
    val isPrivate = octets[0] == 10
      || (octets[0] == 172 && octets[1] in 16..31)
      || (octets[0] == 192 && octets[1] == 168)
      || octets[0] == 127
      || (octets[0] == 169 && octets[1] == 254)
    if (!isPrivate) return false
    val role = uri.getQueryParameter("role")
    val key = uri.getQueryParameter("key")
    return (role == "remote" || role == "stage") && key != null && key.length == 32 && key.all { it.isDigit() || it in 'a'..'f' || it in 'A'..'F' }
  }

  private fun captureIntent(intent: Intent?, dispatchLive: Boolean) {
    if (intent?.action != Intent.ACTION_VIEW) return
    val raw = intent.dataString ?: return
    if (!isProyectaLanUri(raw)) return
    pendingLanUrl = raw
    if (dispatchLive) {
      val webView = webViewRef ?: return
      val quoted = JSONObject.quote(raw)
      webView.post {
        webView.evaluateJavascript("window.__PROYECTA_RECEIVE_LAN_URL__?.($quoted)", null)
      }
    }
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
    captureIntent(intent, dispatchLive = false)
    ViewCompat.setOnApplyWindowInsetsListener(findViewById(android.R.id.content)) { view, insets ->
      val padding = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout() or WindowInsetsCompat.Type.ime())
      view.setPadding(padding.left, padding.top, padding.right, padding.bottom)
      WindowInsetsCompat.CONSUMED
    }
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    setIntent(intent)
    captureIntent(intent, dispatchLive = true)
  }

  override fun onWebViewCreate(webView: WebView) {
    super.onWebViewCreate(webView)
    webViewRef = webView
    webView.addJavascriptInterface(AndroidBridge(), "ProyectaAndroidBridge")
  }
}
"#;

const PROYECTA_ICON_XML: &str = r##"<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="108dp" android:height="108dp" android:viewportWidth="108" android:viewportHeight="108">
<path android:fillColor="#6154C7" android:pathData="M0,0h108v108h-108z"/>
<path android:fillColor="#FFFFFF" android:pathData="M35,29h22c15,0 23,8 23,21s-8,21 -23,21h-9v15h-13zM48,41v18h9c7,0 10,-3 10,-9s-3,-9 -10,-9z"/>
</vector>"##;

pub fn default_repo_root() -> PathBuf {
    if let Ok(cwd) = env::current_dir() {
        if cwd.join("src-tauri/gen/android").exists() {
            return cwd;
        }
    }
    Path::new(env!("CARGO_MANIFEST_DIR"))
        .ancestors()
        .nth(2)
        .expect("workspace root")
        .to_path_buf()
}

pub fn home_dir() -> Result<PathBuf, String> {
    if cfg!(windows) {
        if let Some(profile) = env::var_os("USERPROFILE").filter(|v| !v.is_empty()) {
            return Ok(PathBuf::from(profile));
        }
        if let (Some(drive), Some(path)) = (env::var_os("HOMEDRIVE"), env::var_os("HOMEPATH")) {
            let mut combined = PathBuf::from(drive);
            combined.push(path);
            return Ok(combined);
        }
    }
    env::var_os("HOME")
        .filter(|v| !v.is_empty())
        .map(PathBuf::from)
        .ok_or_else(|| "No se pudo determinar el directorio de usuario.".to_string())
}

pub fn configure_android(root: &Path, home: &Path) -> Result<(), String> {
    let android = root.join("src-tauri/gen/android");

    // Keep Gradle optimizations explicit and idempotent after every Tauri init.
    let properties = android.join("gradle.properties");
    let settings = if properties.exists() {
        fs::read_to_string(&properties)
            .map_err(|e| format!("No se pudo leer gradle.properties: {e}"))?
    } else {
        String::new()
    };
    let gradle_props = [
        ("org.gradle.caching", "true"),
        ("org.gradle.parallel", "true"),
        ("org.gradle.configuration-cache", "false"),
        ("org.gradle.workers.max", "4"),
    ];
    let prop_names: Vec<&str> = gradle_props.iter().map(|(k, _)| *k).collect();
    let kept_lines: Vec<&str> = settings
        .lines()
        .filter(|line| !matches_any_gradle_prop(line, &prop_names))
        .collect();
    let mut new_settings = kept_lines.join("\n").trim_end().to_string();
    new_settings.push('\n');
    for (k, v) in gradle_props {
        new_settings.push_str(&format!("{k}={v}\n"));
    }
    fs::write(&properties, new_settings)
        .map_err(|e| format!("No se pudo escribir gradle.properties: {e}"))?;

    // Prepend Google's official Maven Central mirror to avoid Maven Central 429 rate limits on CI.
    let mirror_url = "https://maven-central.storage-download.googleapis.com/maven2/";
    for rel in [
        "settings.gradle",
        "settings.gradle.kts",
        "build.gradle.kts",
        "buildSrc/build.gradle.kts",
    ] {
        let gradle_file = android.join(rel);
        if !gradle_file.exists() {
            continue;
        }
        let content = fs::read_to_string(&gradle_file)
            .map_err(|e| format!("No se pudo leer {rel}: {e}"))?;
        if content.contains(mirror_url) || !content.contains("mavenCentral()") {
            continue;
        }
        let mirror_expr = if rel.ends_with(".kts") {
            format!("maven {{ url = uri(\"{mirror_url}\") }}")
        } else {
            format!("maven {{ url \"{mirror_url}\" }}")
        };
        let updated = prepend_maven_mirror(&content, &mirror_expr);
        fs::write(&gradle_file, updated)
            .map_err(|e| format!("No se pudo escribir {rel}: {e}"))?;
    }

    // An explicit preview key avoids depending on Gradle's default keystore path.
    // The private file stays outside Git and is cached by the preview workflow.
    let keystore = home.join(".android/proyecta-ensayo-preview.jks");
    if let Some(parent) = keystore.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("No se pudo crear {}: {e}", parent.display()))?;
    }
    if !keystore.exists() {
        ensure_preview_keystore(&keystore)?;
    }

    let gradle = android.join("app/build.gradle.kts");
    let mut text = fs::read_to_string(&gradle)
        .map_err(|e| format!("No se pudo leer app/build.gradle.kts: {e}"))?;
    if !text.contains("proyecta-ensayo-preview.jks") {
        text = text.replace(
            "    buildTypes {",
            r#"    signingConfigs {
        getByName("debug") {
            storeFile = file(System.getProperty("user.home") + "/.android/proyecta-ensayo-preview.jks")
            storePassword = "android"
            keyAlias = "androiddebugkey"
            keyPassword = "android"
        }
    }
    buildTypes {"#,
        );
    }
    text = text
        .replace("compileSdk = 37", "compileSdk = 36")
        .replace("targetSdk = 37", "targetSdk = 36");
    // Preview builds can be installed without store credentials. Keep a separate app ID
    // so these test signatures never conflict with a future production release.
    text = text.replace(
        "applicationId = \"es.proyecta.ensayo\"",
        "applicationId = \"es.proyecta.ensayo.preview\"",
    );
    text = text.replace(
        "getByName(\"release\") {\n            signingConfig = signingConfigs.getByName(\"debug\")",
        "getByName(\"release\") {",
    );
    text = text.replace(
        "getByName(\"release\") {",
        "getByName(\"release\") {\n            signingConfig = signingConfigs.getByName(\"debug\")",
    );
    // HTTP is used only by the native, IP-restricted, local-network download command.
    // The WebView CSP still forbids remote scripts, pages and arbitrary fetch requests.
    text = text.replace(
        "manifestPlaceholders[\"usesCleartextTraffic\"] = \"false\"",
        "manifestPlaceholders[\"usesCleartextTraffic\"] = \"true\"",
    );
    fs::write(&gradle, text)
        .map_err(|e| format!("No se pudo escribir app/build.gradle.kts: {e}"))?;

    let hook = android.join("buildSrc/src/main/java/es/proyecta/ensayo/kotlin/BuildTask.kt");
    let text = fs::read_to_string(&hook)
        .map_err(|e| format!("No se pudo leer BuildTask.kt: {e}"))?;
    // Tauri init records the invoking package manager (bun, node, cargo...).
    // This hook always passes a JS entry point, so its executable must be Node.
    let mut text = replace_first_executable_line(&text);
    let start = text
        .find("        val args = listOf(")
        .ok_or_else(|| "No se encontró 'val args = listOf(' en BuildTask.kt".to_string())?;
    let end_rel = text[start..]
        .find('\n')
        .ok_or_else(|| "No se encontró fin de línea de 'val args' en BuildTask.kt".to_string())?;
    let end = start + end_rel;
    text = format!(
        "{}        val args = listOf(\"../node_modules/@tauri-apps/cli/tauri.js\", \"android\", \"android-studio-script\");{}",
        &text[..start],
        &text[end..]
    );
    fs::write(&hook, text).map_err(|e| format!("No se pudo escribir BuildTask.kt: {e}"))?;

    let activity = android.join("app/src/main/java/es/proyecta/ensayo/MainActivity.kt");
    fs::write(&activity, MAIN_ACTIVITY_KT)
        .map_err(|e| format!("No se pudo escribir MainActivity.kt: {e}"))?;

    // ML Kit discovers Firebase component registrars from manifest metadata via reflection.
    // Retain their public constructors in optimized APKs, including barcode dependencies.
    let proguard = android.join("app/proguard-rules.pro");
    let rules = if proguard.exists() {
        fs::read_to_string(&proguard)
            .map_err(|e| format!("No se pudo leer proguard-rules.pro: {e}"))?
    } else {
        String::new()
    };
    let keep_registrars =
        "-keep public class * implements com.google.firebase.components.ComponentRegistrar { public <init>(); }";
    if !rules.contains(keep_registrars) {
        let updated = format!("{}\n{}\n", rules.trim_end(), keep_registrars);
        fs::write(&proguard, updated)
            .map_err(|e| format!("No se pudo escribir proguard-rules.pro: {e}"))?;
    }

    // A compact vector app icon; no generated binaries need to be committed.
    let res = android.join("app/src/main/res");
    fs::write(res.join("drawable/proyecta_icon.xml"), PROYECTA_ICON_XML)
        .map_err(|e| format!("No se pudo escribir proyecta_icon.xml: {e}"))?;

    let manifest = android.join("app/src/main/AndroidManifest.xml");
    let mut text = fs::read_to_string(&manifest)
        .map_err(|e| format!("No se pudo leer AndroidManifest.xml: {e}"))?
        .replace("@mipmap/ic_launcher", "@drawable/proyecta_icon");
    if !text.contains("android.permission.CAMERA") {
        text = text.replacen(
            "<application",
            "<uses-permission android:name=\"android.permission.CAMERA\" />\n    <application",
            1,
        );
    }
    // The private database now stores a runtime Turso token: exclude it from backups.
    text = text.replace("android:allowBackup=\"true\"", "android:allowBackup=\"false\"");
    if !text.contains("android:allowBackup=") {
        text = text.replacen("<application", "<application android:allowBackup=\"false\"", 1);
    }
    if !text.contains("android:windowSoftInputMode=") {
        text = text.replace(
            "android:exported=\"true\">",
            "android:exported=\"true\"\n            android:windowSoftInputMode=\"adjustResize\">",
        );
    }
    if !text.contains("android:launchMode=") {
        text = text.replace(
            "android:windowSoftInputMode=",
            "android:launchMode=\"singleTop\"\n            android:windowSoftInputMode=",
        );
    }
    if !text.contains("<data android:scheme=\"http\"") {
        let intent_filter = r#"            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="http" />
            </intent-filter>
        </activity>"#;
        text = text.replacen("</activity>", intent_filter, 1);
    }
    // Exclude private credentials and SQLite WALs from both cloud and device transfer.
    let xml = res.join("xml");
    fs::create_dir_all(&xml).map_err(|e| format!("No se pudo crear res/xml: {e}"))?;
    let exclusions: String = ["root", "file", "database", "sharedpref"]
        .iter()
        .map(|domain| format!("<exclude domain=\"{domain}\" path=\".\"/>"))
        .collect();
    fs::write(
        xml.join("proyecta_backup_rules.xml"),
        format!("<full-backup-content>{exclusions}</full-backup-content>"),
    )
    .map_err(|e| format!("No se pudo escribir proyecta_backup_rules.xml: {e}"))?;
    fs::write(
        xml.join("proyecta_data_extraction_rules.xml"),
        format!(
            "<data-extraction-rules><cloud-backup>{exclusions}</cloud-backup><device-transfer>{exclusions}</device-transfer></data-extraction-rules>"
        ),
    )
    .map_err(|e| format!("No se pudo escribir proyecta_data_extraction_rules.xml: {e}"))?;

    if !text.contains("android:fullBackupContent=") {
        text = text.replacen(
            "<application",
            "<application android:fullBackupContent=\"@xml/proyecta_backup_rules\"",
            1,
        );
    }
    if !text.contains("android:dataExtractionRules=") {
        text = text.replacen(
            "<application",
            "<application android:dataExtractionRules=\"@xml/proyecta_data_extraction_rules\"",
            1,
        );
    }
    validate_xml(&text)
        .map_err(|e| format!("AndroidManifest.xml inválido tras configurar: {e}"))?;
    fs::write(&manifest, text)
        .map_err(|e| format!("No se pudo escribir AndroidManifest.xml: {e}"))?;

    println!("Android configurado: API 36, APK de pruebas, red local y áreas seguras.");
    Ok(())
}

fn matches_any_gradle_prop(line: &str, names: &[&str]) -> bool {
    let trimmed = line.trim_start();
    names.iter().any(|name| {
        trimmed
            .strip_prefix(name)
            .is_some_and(|rest| rest.trim_start().starts_with('='))
    })
}

fn prepend_maven_mirror(content: &str, mirror_expr: &str) -> String {
    let mut out = String::with_capacity(content.len() + mirror_expr.len() * 2);
    for line in content.split_inclusive('\n') {
        let indent_len = line.bytes().take_while(|b| *b == b' ' || *b == b'\t').count();
        let indent = &line[..indent_len];
        let rest = &line[indent_len..];
        if let Some(after) = rest.strip_prefix("mavenCentral()") {
            out.push_str(indent);
            out.push_str(mirror_expr);
            out.push('\n');
            out.push_str(indent);
            out.push_str("mavenCentral()");
            out.push_str(after);
        } else {
            out.push_str(line);
        }
    }
    out
}

fn replace_first_executable_line(text: &str) -> String {
    if let Some(start) = text.find("val executable = ") {
        let after = &text[start + "val executable = ".len()..];
        let line_len = after.find('\n').unwrap_or(after.len());
        if line_len > 0 {
            let end = start + "val executable = ".len() + line_len;
            return format!("{}val executable = \"\"\"node\"\"\";{}", &text[..start], &text[end..]);
        }
    }
    text.to_string()
}

fn find_keytool() -> Option<PathBuf> {
    if let Some(java_home) = env::var_os("JAVA_HOME").filter(|v| !v.is_empty()) {
        let bin = if cfg!(windows) { "keytool.exe" } else { "keytool" };
        return Some(PathBuf::from(java_home).join("bin").join(bin));
    }
    let path_var = env::var_os("PATH")?;
    let candidates: Vec<&str> = if cfg!(windows) {
        vec!["keytool.exe", "keytool.cmd", "keytool.bat", "keytool"]
    } else {
        vec!["keytool"]
    };
    for dir in env::split_paths(&path_var) {
        for name in &candidates {
            let candidate = dir.join(name);
            if candidate.is_file() {
                return Some(candidate);
            }
        }
    }
    None
}

fn ensure_preview_keystore(keystore: &Path) -> Result<(), String> {
    let keytool = find_keytool().ok_or_else(|| {
        "Configura JAVA_HOME con un JDK 21 para generar la firma de pruebas.".to_string()
    })?;
    let ks_str = keystore.to_string_lossy().into_owned();
    let output = Command::new(&keytool)
        .args([
            "-genkeypair",
            "-noprompt",
            "-keystore",
            &ks_str,
            "-storepass",
            "android",
            "-keypass",
            "android",
            "-alias",
            "androiddebugkey",
            "-keyalg",
            "RSA",
            "-keysize",
            "2048",
            "-validity",
            "10000",
            "-dname",
            "CN=Proyecta Ensayo Preview,OU=Development,O=Proyecta,C=ES",
        ])
        .output()
        .map_err(|e| format!("No se pudo ejecutar keytool: {e}"))?;
    if !output.status.success() {
        return Err(format!(
            "keytool falló ({}): {}",
            output.status,
            String::from_utf8_lossy(&output.stderr).trim()
        ));
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(keystore, fs::Permissions::from_mode(0o600))
            .map_err(|e| format!("No se pudieron fijar permisos del keystore: {e}"))?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::adb::create_temp_dir;

    #[test]
    fn configures_synthetic_android_project_idempotently() {
        let root = create_temp_dir("proyecta-cfg-test-").unwrap();
        let home = root.join("home");
        let android = root.join("src-tauri/gen/android");
        fs::create_dir_all(android.join("app/src/main/java/es/proyecta/ensayo")).unwrap();
        fs::create_dir_all(android.join("app/src/main/res/drawable")).unwrap();
        fs::create_dir_all(android.join("buildSrc/src/main/java/es/proyecta/ensayo/kotlin")).unwrap();
        fs::create_dir_all(home.join(".android")).unwrap();
        fs::write(home.join(".android/proyecta-ensayo-preview.jks"), b"stub").unwrap();

        fs::write(
            android.join("gradle.properties"),
            "org.gradle.jvmargs=-Xmx2g\n  org.gradle.caching = false\n",
        )
        .unwrap();
        fs::write(
            android.join("settings.gradle.kts"),
            "dependencyResolutionManagement {\n    repositories {\n        mavenCentral()\n    }\n}\n",
        )
        .unwrap();
        fs::write(
            android.join("app/build.gradle.kts"),
            r#"android {
    compileSdk = 37
    defaultConfig {
        applicationId = "es.proyecta.ensayo"
        targetSdk = 37
        manifestPlaceholders["usesCleartextTraffic"] = "false"
    }
    buildTypes {
        getByName("release") {
        }
    }
}
"#,
        )
        .unwrap();
        fs::write(
            android.join("buildSrc/src/main/java/es/proyecta/ensayo/kotlin/BuildTask.kt"),
            "val executable = \"\"\"bun\"\"\";\n        val args = listOf(\"tauri\", \"android\");\n",
        )
        .unwrap();
        fs::write(
            android.join("app/src/main/AndroidManifest.xml"),
            r#"<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <application android:icon="@mipmap/ic_launcher" android:allowBackup="true">
        <activity android:exported="true">
        </activity>
    </application>
</manifest>
"#,
        )
        .unwrap();

        configure_android(&root, &home).unwrap();
        // Second run must stay idempotent and produce valid XML.
        configure_android(&root, &home).unwrap();

        let props = fs::read_to_string(android.join("gradle.properties")).unwrap();
        assert!(props.contains("org.gradle.jvmargs=-Xmx2g"));
        assert!(props.contains("org.gradle.caching=true"));
        assert!(props.contains("org.gradle.configuration-cache=false"));
        assert_eq!(props.matches("org.gradle.caching=").count(), 1);

        let settings_kts = fs::read_to_string(android.join("settings.gradle.kts")).unwrap();
        assert_eq!(
            settings_kts
                .matches("https://maven-central.storage-download.googleapis.com/maven2/")
                .count(),
            1
        );

        let build_kts = fs::read_to_string(android.join("app/build.gradle.kts")).unwrap();
        assert!(build_kts.contains("applicationId = \"es.proyecta.ensayo.preview\""));
        assert!(build_kts.contains("compileSdk = 36"));
        assert!(build_kts.contains("targetSdk = 36"));
        assert!(build_kts.contains("manifestPlaceholders[\"usesCleartextTraffic\"] = \"true\""));
        assert_eq!(build_kts.matches("proyecta-ensayo-preview.jks").count(), 1);

        let manifest = fs::read_to_string(android.join("app/src/main/AndroidManifest.xml")).unwrap();
        assert!(manifest.contains("android.permission.CAMERA"));
        assert!(manifest.contains("android:allowBackup=\"false\""));
        assert!(manifest.contains("android:launchMode=\"singleTop\""));
        assert!(manifest.contains("android:windowSoftInputMode=\"adjustResize\""));
        assert!(manifest.contains("<data android:scheme=\"http\" />"));
        assert_eq!(manifest.matches("android:fullBackupContent=").count(), 1);
        assert_eq!(manifest.matches("android:dataExtractionRules=").count(), 1);
        assert!(validate_xml(&manifest).is_ok());

        let proguard = fs::read_to_string(android.join("app/proguard-rules.pro")).unwrap();
        assert_eq!(proguard.matches("ComponentRegistrar").count(), 1);

        let _ = fs::remove_dir_all(&root);
    }
}
