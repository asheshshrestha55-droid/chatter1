# Android APK releases and updates

Chatter publishes Android APKs through GitHub Releases. The app checks the latest public release and shows a download notice when a newer APK is available. Android still asks the user to approve installation; updates are not silently installed.

## One-time signing setup

Android requires every update to be signed with the same private key. Keep this key in a safe backup. If it is lost, users cannot install future APKs over the existing installation.

1. Install a Java JDK (which provides `keytool`) on your computer.
2. In PowerShell, create the signing key in a safe folder **outside this repository**:

   ```powershell
   keytool -genkeypair -v -keystore chatter-release.keystore -alias chatter -keyalg RSA -keysize 2048 -validity 10000
   ```

   Choose and save a strong keystore password and key password. Do not share them in chat or commit the keystore.
3. Convert the keystore to Base64 and copy it:

   ```powershell
   [Convert]::ToBase64String([IO.File]::ReadAllBytes(".\chatter-release.keystore")) | Set-Clipboard
   ```

4. In GitHub, open **Settings → Secrets and variables → Actions → New repository secret**. Add these four repository secrets:

   - `ANDROID_KEYSTORE_BASE64`: the Base64 value copied in step 3
   - `ANDROID_KEYSTORE_PASSWORD`: the keystore password
   - `ANDROID_KEY_ALIAS`: `chatter`
   - `ANDROID_KEY_PASSWORD`: the key password

   Never put these values in source code, issues, pull requests, or chat.

## Publish a new APK

After the workflow and signing secrets are ready, create and push a version tag from the latest `main` branch, for example `v1.0.0`. GitHub Actions builds a signed APK and attaches it to the matching GitHub Release. For the next update, use a higher version such as `v1.0.1`.

The release workflow uses its run number as Android's increasing version code and the tag as the user-visible version name. Do not delete or replace the signing key after distributing the first APK.

## How users update

When Chatter finds a newer public release containing an APK, it shows a download notice. The user downloads the APK, opens it, and approves Android's installer prompt. Android may require the browser or file manager to be allowed to install unknown apps.
