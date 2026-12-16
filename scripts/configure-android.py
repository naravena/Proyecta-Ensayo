#!/usr/bin/env python3
"""Apply reproducible Proyecta settings after `bun run android:init` (CLI pinned)."""
from pathlib import Path
import re
import os
import shutil
import subprocess
import xml.etree.ElementTree as ET

root = Path(__file__).resolve().parents[1]
android = root / 'src-tauri/gen/android'
# Keep Gradle optimizations explicit and idempotent after every Tauri init.
properties = android / 'gradle.properties'
settings = properties.read_text() if properties.exists() else ''
gradle_props = {
    'org.gradle.caching': 'true',
    'org.gradle.parallel': 'true',
    'org.gradle.configuration-cache': 'false',
    'org.gradle.workers.max': '4',
}
lines = [line for line in settings.splitlines()
         if not any(re.match(rf'\s*{re.escape(name)}\s*=', line) for name in gradle_props)]
settings = '\n'.join(lines).rstrip() + '\n' + ''.join(f'{k}={v}\n' for k, v in gradle_props.items())
properties.write_text(settings)

# Prepend Google's official Maven Central mirror to avoid Maven Central 429 rate limits on CI.
mirror_url = 'https://maven-central.storage-download.googleapis.com/maven2/'
for rel in ['settings.gradle', 'settings.gradle.kts', 'build.gradle.kts', 'buildSrc/build.gradle.kts']:
    gradle_file = android / rel
    if not gradle_file.exists():
        continue
    content = gradle_file.read_text()
    if mirror_url in content or 'mavenCentral()' not in content:
        continue
    mirror_expr = (
        f'maven {{ url = uri("{mirror_url}") }}'
        if rel.endswith('.kts')
        else f'maven {{ url "{mirror_url}" }}'
    )
    content = re.sub(
        r'^([ \t]*)mavenCentral\(\)',
        lambda m: f'{m.group(1)}{mirror_expr}\n{m.group(1)}mavenCentral()',
        content,
        flags=re.MULTILINE,
    )
    gradle_file.write_text(content)
# An explicit preview key avoids depending on Gradle's default keystore path.
# The private file stays outside Git and is cached by the preview workflow.
keystore = Path.home() / '.android/proyecta-ensayo-preview.jks'
keystore.parent.mkdir(parents=True, exist_ok=True)
if not keystore.exists():
    java_home = os.environ.get('JAVA_HOME')
    keytool = str(Path(java_home) / 'bin' / ('keytool.exe' if os.name == 'nt' else 'keytool')) if java_home else shutil.which('keytool')
    if not keytool:
        raise SystemExit('Configura JAVA_HOME con un JDK 21 para generar la firma de pruebas.')
    subprocess.run([keytool, '-genkeypair', '-noprompt', '-keystore', str(keystore),
                    '-storepass', 'android', '-keypass', 'android', '-alias', 'androiddebugkey',
                    '-keyalg', 'RSA', '-keysize', '2048', '-validity', '10000',
                    '-dname', 'CN=Proyecta Ensayo Preview,OU=Development,O=Proyecta,C=ES'],
                   check=True, capture_output=True)
    keystore.chmod(0o600)
gradle = android / 'app/build.gradle.kts'
text = gradle.read_text()
if 'proyecta-ensayo-preview.jks' not in text:
    text = text.replace('    buildTypes {', """    signingConfigs {
        getByName("debug") {
            storeFile = file(System.getProperty("user.home") + "/.android/proyecta-ensayo-preview.jks")
            storePassword = "android"
            keyAlias = "androiddebugkey"
            keyPassword = "android"
        }
    }
    buildTypes {""")
text = text.replace('compileSdk = 37', 'compileSdk = 36').replace('targetSdk = 37', 'targetSdk = 36')
# Preview builds can be installed without store credentials. Keep a separate app ID
# so these test signatures never conflict with a future production release.
text = text.replace('applicationId = "es.proyecta.ensayo"', 'applicationId = "es.proyecta.ensayo.preview"')
text = text.replace('getByName("release") {\n            signingConfig = signingConfigs.getByName("debug")', 'getByName("release") {')
text = text.replace('getByName("release") {', 'getByName("release") {\n            signingConfig = signingConfigs.getByName("debug")')
# HTTP is used only by the native, IP-restricted, local-network download command.
# The WebView CSP still forbids remote scripts, pages and arbitrary fetch requests.
text = text.replace('manifestPlaceholders["usesCleartextTraffic"] = "false"', 'manifestPlaceholders["usesCleartextTraffic"] = "true"')
gradle.write_text(text)
hook = android / 'buildSrc/src/main/java/es/proyecta/ensayo/kotlin/BuildTask.kt'
text = hook.read_text()
# Tauri init records the invoking package manager (bun, node, cargo...).
# This hook always passes a JS entry point, so its executable must be Node.
text = re.sub(r'val executable = [^\n]+', 'val executable = """node""";', text, count=1)
start = text.index('        val args = listOf(')
end = text.index('\n', start)
text = text[:start] + '        val args = listOf("../node_modules/@tauri-apps/cli/tauri.js", "android", "android-studio-script");' + text[end:]
hook.write_text(text)
activity = android / 'app/src/main/java/es/proyecta/ensayo/MainActivity.kt'
activity.write_text('''package es.proyecta.ensayo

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
''')
# ML Kit discovers Firebase component registrars from manifest metadata via reflection.
# Retain their public constructors in optimized APKs, including barcode dependencies.
proguard = android / 'app/proguard-rules.pro'
rules = proguard.read_text(encoding='utf-8') if proguard.exists() else ''
keep_registrars = '-keep public class * implements com.google.firebase.components.ComponentRegistrar { public <init>(); }'
if keep_registrars not in rules:
    proguard.write_text(rules.rstrip() + '\n' + keep_registrars + '\n', encoding='utf-8')

# A compact vector app icon; no generated binaries need to be committed.
res = android / 'app/src/main/res'
(res / 'drawable/proyecta_icon.xml').write_text('''<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="108dp" android:height="108dp" android:viewportWidth="108" android:viewportHeight="108">
<path android:fillColor="#6154C7" android:pathData="M0,0h108v108h-108z"/>
<path android:fillColor="#FFFFFF" android:pathData="M35,29h22c15,0 23,8 23,21s-8,21 -23,21h-9v15h-13zM48,41v18h9c7,0 10,-3 10,-9s-3,-9 -10,-9z"/>
</vector>''')
manifest = android / 'app/src/main/AndroidManifest.xml'
text = manifest.read_text().replace('@mipmap/ic_launcher', '@drawable/proyecta_icon')
if 'android.permission.CAMERA' not in text:
    text = text.replace('<application', '<uses-permission android:name="android.permission.CAMERA" />\n    <application', 1)
# The private database now stores a runtime Turso token: exclude it from backups.
text = text.replace('android:allowBackup="true"', 'android:allowBackup="false"')
if 'android:allowBackup=' not in text:
    text = text.replace('<application', '<application android:allowBackup="false"', 1)
if 'android:windowSoftInputMode=' not in text:
    text = text.replace('android:exported="true">', 'android:exported="true"\n            android:windowSoftInputMode="adjustResize">')
if 'android:launchMode=' not in text:
    text = text.replace('android:windowSoftInputMode=', 'android:launchMode="singleTop"\n            android:windowSoftInputMode=')
if '<data android:scheme="http"' not in text:
    intent_filter = """            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="http" />
            </intent-filter>
        </activity>"""
    text = text.replace('</activity>', intent_filter, 1)
# Exclude private credentials and SQLite WALs from both cloud and device transfer.
xml = res / 'xml'
xml.mkdir(exist_ok=True)
exclusions = ''.join(f'<exclude domain="{domain}" path="."/>' for domain in ['root','file','database','sharedpref'])
(xml / 'proyecta_backup_rules.xml').write_text('<full-backup-content>'+exclusions+'</full-backup-content>')
(xml / 'proyecta_data_extraction_rules.xml').write_text('<data-extraction-rules><cloud-backup>'+exclusions+'</cloud-backup><device-transfer>'+exclusions+'</device-transfer></data-extraction-rules>')
if 'android:fullBackupContent=' not in text:
    text = text.replace('<application', '<application android:fullBackupContent="@xml/proyecta_backup_rules"', 1)
if 'android:dataExtractionRules=' not in text:
    text = text.replace('<application', '<application android:dataExtractionRules="@xml/proyecta_data_extraction_rules"', 1)
ET.fromstring(text)
manifest.write_text(text)
# Do not leave an unused generated raster icon in the preview package.
print('Android configurado: API 36, APK de pruebas, red local y áreas seguras.')
