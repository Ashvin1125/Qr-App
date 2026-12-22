# PC Setup Checklist — Web App + Android APK (Capacitor 8)

Checked on **2026-12-21** for Windows (`c:\Users\Ashvin\Qr-App`).

---

## 1. Current Status on Your PC

| Tool | Status | Details |
|---|---|---|
| **Node.js** | ✅ Installed | `v26.13.1` (`C:\Program Files\nodejs\node.exe`) — exceeds Capacitor 8 requirement (`22+`) |
| **npm** | ✅ Installed | `11.20.0` |
| **Git** | ✅ Installed | `2.52.0.windows.1` |
| **Java JDK 21** | ⚠️ Installed, needs `JAVA_HOME` | Found at `C:\Program Files\Java\jdk-21`, but `JAVA_HOME` env var is currently **empty** |
| **Chrome / Edge** | ✅ Installed | Both available for testing & PWA verification |
| **Android Studio** | ❌ Missing | Not found in `C:\Program Files\Android\Android Studio` |
| **Android SDK** | ❌ Missing | Not found in `%LOCALAPPDATA%\Android\Sdk` (`platform-tools`, `platforms`, `build-tools`, `cmdline-tools` all missing) |
| **`ANDROID_HOME`** | ❌ Not Set | Required by Gradle & Capacitor to locate the Android SDK |
| **`adb` / `android` CLI** | ❌ Missing | Will come automatically once Android SDK (`platform-tools`) is installed |
| **Gradle** | ➖ No download needed | Capacitor ships `gradlew.bat`, which auto-downloads Gradle on the first APK build |
| **pnpm / yarn** | ➖ Optional | Not needed — `npm` works fine |

> **Summary:**
> - **For building the Web App / PWA (Phases 1–5):** **Nothing is missing.** You can start immediately.
> - **For building the Android APK (Phase 6):** You only need the **Android SDK (API 36)** + setting **`JAVA_HOME`** and **`ANDROID_HOME`**.

---

## 2. What to Download (Choose ONE Option for Android SDK)

### Option A — Android Studio *(Recommended / Easiest)*
Best if you want a visual SDK Manager, built-in Android emulator, and easy APK signing.
1. Download **Android Studio** (Otter `2025.2.1` or newer):
   https://developer.android.com/studio
2. Run the installer and keep default components enabled (**Android SDK**, **Android SDK Platform**, **Android Virtual Device** if you want an emulator).
3. Open Android Studio → **More Actions → SDK Manager**:
   - Under **SDK Platforms**, check **Android API 37** *(exact `compileSdkVersion = 37` / `targetSdkVersion = 37` generated in `android/variables.gradle`)*.
   - Under **SDK Tools**, check:
     - **Android SDK Build-Tools** (`37.x` / latest)
     - **Android SDK Platform-Tools** (includes `adb`)
     - **Android SDK Command-line Tools (latest)**
   - Click **Apply** and wait for the download to finish.

*(Approximate download/disk size: ~3–5 GB without emulator image, ~8–12 GB with an emulator image.)*

---

### Option B — Lightweight CLI-Only *(Smaller Download, No Full IDE)*
Best if you only want to compile `.apk` files and test on a real Android phone over USB.
1. Download **Command-line Tools only** (Windows) from:
   https://developer.android.com/studio#command-line-tools-only
2. Extract it so `sdkmanager.bat` sits at:
   ```text
   %LOCALAPPDATA%\Android\Sdk\cmdline-tools\latest\bin\sdkmanager.bat
   ```
3. Set environment variables (Section 3 below), then run in a **new** PowerShell window:
   ```powershell
   sdkmanager --licenses
   sdkmanager "platform-tools" "platforms;android-37" "build-tools;37.0.0"
   ```

*(Approximate download size: ~500 MB–1 GB.)*

> **Alternative:** You can also use Google's `android` CLI installer:
> `https://dl.google.com/android/cli/latest/windows_x86_64/install.cmd`
> and run `android sdk install platform-tools platforms/android-37 build-tools/37.0.0`.

---

## 3. Environment Variables to Set (Required for Both Options)

Run these commands **once** in PowerShell (sets User-level variables permanently):

```powershell
# 1. Point JAVA_HOME to your already-installed JDK 21
[Environment]::SetEnvironmentVariable("JAVA_HOME", "C:\Program Files\Java\jdk-21", "User")

# 2. Point ANDROID_HOME to the Android SDK
$sdk = "$env:LOCALAPPDATA\Android\Sdk"
[Environment]::SetEnvironmentVariable("ANDROID_HOME", $sdk, "User")

# 3. Add JDK bin and Android platform-tools / cmdline-tools to PATH
$oldPath = [Environment]::GetEnvironmentVariable("Path", "User")
$toAdd = @(
  "C:\Program Files\Java\jdk-21\bin",
  "$sdk\platform-tools",
  "$sdk\cmdline-tools\latest\bin"
) | Where-Object { $oldPath -notlike "*$_*" }

if ($toAdd.Count -gt 0) {
  [Environment]::SetEnvironmentVariable("Path", "$oldPath;$($toAdd -join ';')", "User")
}
```

Close and **reopen** PowerShell (and your editor) after running this.

---

## 4. Verify Everything Is Ready

Run in a fresh PowerShell window:

```powershell
node -v
npm -v
java -version
javac -version
echo "JAVA_HOME=$env:JAVA_HOME"
echo "ANDROID_HOME=$env:ANDROID_HOME"
adb version
```

Expected results:
- `node -v` → `v26.13.1`
- `java -version` → `21.x.x`
- `JAVA_HOME` → `C:\Program Files\Java\jdk-21`
- `ANDROID_HOME` → `C:\Users\Ashvin\AppData\Local\Android\Sdk`
- `adb version` → prints Android Debug Bridge version

---

## 5. Optional (For Testing APK on a Real Android Phone)
No emulator download needed if you have an Android phone:
1. On your phone: **Settings → About phone** → tap **Build number** 7 times to enable Developer options.
2. **Settings → Developer options → USB debugging** → turn **ON**.
3. Connect the phone via USB cable and confirm with `adb devices` (or simply copy the generated `app-debug.apk` to your phone and tap to install).

---

## 6. Note on First Gradle Build
The first time you run `.\gradlew.bat assembleDebug`, **internet is required once** so Gradle can download itself and Android Maven dependencies (~300–600 MB). Subsequent builds are fast and can run with `--offline`.
