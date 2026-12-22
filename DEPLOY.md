# Publishing Chatter

## 1. Web (Render)
1. Create a GitHub repo and push this folder (`git init`, `git add .`, `git commit`, `git push`).
2. On render.com: New > Blueprint > pick the repo. It reads `render.yaml`.
3. Enter ADMIN_PASSCODE when asked (and RESEND_API_KEY / EMAIL_FROM if you want real emails).
4. Open the URL Render gives you, e.g. https://chatter-xxxx.onrender.com
   The `data/` disk keeps the database and uploads across restarts.

## 2. Android
Android releases are built by GitHub Actions using Capacitor. The project is not an Expo EAS project.
1. The GitHub Actions workflow builds a signed APK from `main`.
2. The workflow publishes the APK under GitHub Releases.
3. Keep the same Android signing key in GitHub Actions secrets. Losing or replacing it prevents in-place updates.
4. For local development: `npm install && npm run cap:sync`, then use Android Studio to build/install.

## 3. iOS
Needs a Mac with Xcode and an Apple Developer account.
Same Capacitor project: `npx cap add ios && npx cap open ios`, then Product > Archive > upload to App Store Connect.
Cheaper alternative: users open the web URL in Safari > Share > Add to Home Screen (this app is a PWA).

## 4. Orbit off-site backups (Cloudflare R2 recommended)
Orbit's backup worker writes compressed daily checkpoints and event copies to an S3-compatible private bucket. It is disabled until the storage account and credentials are configured.

1. In Cloudflare, open **R2 Object Storage** and create a private bucket for Orbit backups.
2. Create an R2 API token scoped to that bucket with **Object Read & Write** permission.
3. Copy the account ID, Access Key ID and Secret Access Key into a password manager. Do not commit them or send them in chat.
4. In Render, open the Chatter service > **Environment** and add these variables:

   - `ORBIT_BACKUP_ENABLED` = `true`
   - `ORBIT_BACKUP_BUCKET` = your bucket name
   - `ORBIT_BACKUP_REGION` = `auto`
   - `ORBIT_BACKUP_ENDPOINT` = `https://<ACCOUNT_ID>.r2.cloudflarestorage.com`
   - `ORBIT_BACKUP_ACCESS_KEY_ID` = your R2 Access Key ID
   - `ORBIT_BACKUP_SECRET_ACCESS_KEY` = your R2 Secret Access Key

5. Save the environment changes and let Render redeploy the service. Verify that new objects appear under the `orbit/YYYY-MM-DD/` prefix in R2.

**Important:** This enables off-site backup uploads. A restore procedure and a restore drill still need to be completed before treating backups as disaster-recovery ready.

## 5. Other required production checks
- Test Android login, push notifications, incoming calls, and Orbit multiplayer on real devices.
- Test account recovery and data persistence after a full server restart.
- Test a backup restore into a separate database before relying on the backup system.
