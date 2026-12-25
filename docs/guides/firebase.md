# Real SMS sign-in and notifications in the installed app (Firebase)

For the version that runs in Safari, follow [sms-sign-in.md](sms-sign-in.md) instead. It needs less, and no private key.

The code is ready and stays off until the files below exist. The test server with fake people doesn't need any of this.

**Cost:** SMS sign-in needs Firebase's pay-as-you-go plan (Blaze). Google charges about **$0.07 per SMS to India**; the
first 10 a day are free (checked in December 2026 at https://cloud.google.com/identity-platform/pricing). Set a budget alert
first. App Check and notifications are free.

## 1. In the Firebase console (about 20 minutes, works in a phone browser)

1. Create a project at https://console.firebase.google.com. Turn Google Analytics off, MILA doesn't use it.
2. Upgrade to **Blaze** and set a budget alert.
3. **Authentication → Sign-in method**: turn on **Phone**. Under *Phone numbers for testing*, add a made-up number with a code,
   so you can test without paying for SMS.
4. **Authentication → Settings → SMS region policy**: allow **India only**. New projects allow no country, so nothing is sent
   until you do this. It also stops people from running up the bill with foreign numbers.
5. **Project settings → Your apps → Add app → Android**, package name `app.mila.dating`. Add both fingerprints of the test
   build. They belong to Android's public debug key, so add the Play Store fingerprints as well before the beta:
   - SHA-1 `5E:8F:16:06:2E:A3:CD:2C:4A:0D:54:78:76:BA:A6:F3:8C:AB:F6:25`
   - SHA-256 `FA:C6:17:45:DC:09:03:78:6F:B9:ED:E6:2A:96:2B:39:9F:73:48:F0:BB:6F:89:9B:83:32:66:75:91:03:3B:9C`
6. Download **google-services.json**.
7. iPhone (needs the paid Apple Developer account): add an iOS app with bundle ID `app.mila.dating`, download
   **GoogleService-Info.plist**, and upload an APNs key under **Cloud Messaging**. Without the key, iPhones get no notifications.
8. **App Check**: register the Android app with Play Integrity and the iPhone app with App Attest.
9. Only for notifications and App Check: **Project settings → Service accounts → Generate new private key**. This file is a password for the whole project. It goes
   on the server only: never into GitHub, a chat or the app.

## 2. In the app build

| File | Local build | GitHub build |
| --- | --- | --- |
| `google-services.json` | `apps/mobile/firebase/` | repository secret `GOOGLE_SERVICES_JSON` (paste the whole file) |
| `GoogleService-Info.plist` | `apps/mobile/firebase/` | no iPhone build exists yet |

Then run **Android test APK** with the server address and tick **Real SMS sign-in**. `apps/mobile/app.config.ts` adds Firebase
only to the platforms whose file is present. A build without the files has no Firebase code inside and signs in with the
server's test code, so it can't sign in to a server where SMS is on.

## 3. On the server

1. For notifications and App Check, put the private key at `/opt/mila/infra/beta/secrets/firebase.json`, readable by the container:
   `sudo chown 1000 secrets/firebase.json && sudo chmod 400 secrets/firebase.json`
2. In `/opt/mila/infra/beta/.env`:

   ```
   AUTH_PROVIDERS=firebase
   FIREBASE_PROJECT_ID=<project ID from Project settings>
   GOOGLE_APPLICATION_CREDENTIALS=/secrets/firebase.json
   ```

   `AUTH_PROVIDERS=otp,firebase` keeps the test code for the fake people only. Real numbers get an SMS.
3. `sudo docker compose up -d`

`APP_CHECK_ENFORCE=true` makes the server refuse apps that can't prove they are the real MILA. Production requires it. Leave it
off for APKs from GitHub: they don't come from the Play Store, so they can't pass.

## 4. Check it on phones

- A new number gets an SMS and signs in. A wrong code shows "That code isn't right".
- After the first match, the Matches tab offers notifications. With the app closed, a message shows "You have a new message",
  with no name or text. Tapping it opens Matches.
- After signing out, that phone gets no more notifications.
