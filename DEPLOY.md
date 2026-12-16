# Publishing Chatter

## 1. Web (Render)
1. Create a GitHub repo and push this folder (`git init`, `git add .`, `git commit`, `git push`).
2. On render.com: New > Blueprint > pick the repo. It reads `render.yaml`.
3. Enter ADMIN_PASSCODE when asked (and RESEND_API_KEY / EMAIL_FROM if you want real emails).
4. Open the URL Render gives you, e.g. https://chatter-xxxx.onrender.com
   The `data/` disk keeps the SQLite database and uploads across restarts.

## 2. Android (needs the web URL from step 1)
1. Install Node, Android Studio.
2. In capacitor.config.json add inside "server": "url": "https://YOUR-RENDER-URL"
   (the app calls /api with relative paths, so the native app must load the live site).
3. `npm install && npm run cap:sync && npx cap add android && npx cap open android`
4. In Android Studio: Build > Generate Signed Bundle (.aab). Upload to Google Play Console ($25 one-time).
   For quick sharing: Build > Build APK and send the .apk to friends.

## 3. iOS
Needs a Mac with Xcode and an Apple Developer account ($99/year).
Same as Android but `npx cap add ios && npx cap open ios`, then Product > Archive > upload to App Store Connect.
Cheaper alternative: users open the web URL in Safari > Share > Add to Home Screen (this app is a PWA).
