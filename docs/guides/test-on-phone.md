# Test the app on an Android phone (no laptop needed)

Every push to a branch other than `main` that touches the app builds a demo APK on GitHub Actions
(`.github/workflows/android-test-apk.yml`). The demo runs on built-in sample data (`EXPO_PUBLIC_MOCK=1`),
so it needs no API, database or Expo account.

## Install it

1. On the phone, open github.com in the browser and sign in (artifacts are only downloadable when signed in).
2. Go to the repo, then **Actions → Android test APK**, and open the newest green run.
3. Under **Artifacts**, tap **mila-demo-apk**. A zip downloads.
4. Open the zip in Files and tap the `.apk` inside. Allow "Install unknown apps" for Files or the browser when Android asks.
5. Open MILA. Sign in with any 10-digit number and any 6-digit code (demo mode accepts every code).

To install a newer build, repeat the steps. It updates the app in place.

## What the demo can and cannot do

- Works: onboarding, Discover swiping, matches and chat, the Live queue and random chat, the You tab, all with sample data.
- Not real: nothing reaches a server and no other person is on the other end. Audio match asks for the microphone but plays a simulated call, because real audio needs the server and LiveKit.

## Safety notes

- The APK is signed with the public Android debug key. It is for testing only. Never upload it to the Play Store
  and never share it as "the app".
- Uninstall it before the real beta, because the beta is signed with a different key and cannot update it.

## iPhone

iOS cannot install a build without an Apple Developer account ($99 a year). Until then, use an Android phone.
