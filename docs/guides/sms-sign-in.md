# Real SMS codes in the Safari version

Everything works from an iPhone. In Safari, tap **aA → Request Desktop Website** if a Firebase page looks cut off.
No private key is needed. If any page offers you a "service account" or "private key" file, you don't need it here.

**Cost:** about **$0.07 per SMS to India**, the first 10 a day free (checked December 2026,
https://cloud.google.com/identity-platform/pricing). It needs Firebase's Blaze plan.

## 1. Firebase console (https://console.firebase.google.com)

1. Create the project, upgrade it to **Blaze**, and set a budget alert. The alert only sends a mail. It doesn't stop the spending.
2. **Authentication → Sign-in method → Phone**: turn it on. Under *Phone numbers for testing*, add a made-up number that the
   app accepts, such as `+91 98765 43210`, with a 6-digit code. It never sends an SMS or costs anything.
3. **Authentication → Settings → SMS region policy → Allow**: India only. New projects allow no country at all.
4. **Authentication → Settings → Authorized domains → Add domain**: your Railway address without `https://`, for example
   `mila-production.up.railway.app`. Do this again if the address ever changes.
5. **Project settings (the gear) → General → Your apps → Web (`</>`)**: name it `MILA web`. Leave Firebase Hosting off.
   Copy the block that starts with `const firebaseConfig = {`. These values are public and safe to paste.

## 2. Railway

Open the service, then **Variables**, and add one:

| Name | Value |
|---|---|
| `FIREBASE_WEB_CONFIG` | the whole block from step 5, as copied |

Keep `TEST_LOGIN_CODE`. Tap **Deploy**. To go back to the test code for everyone, delete `FIREBASE_WEB_CONFIG` and deploy again.

## 3. Try it

- **Your own number:** a real SMS arrives. Google may show a picture puzzle first.
- **The test number from step 2:** type the code you chose. No SMS.
- **The fake people** `99990 00001` and `99990 00002`: still your `TEST_LOGIN_CODE`. That code no longer works for any other
  number, because otherwise every tester could sign in as any real person.

Without a volume, every deploy starts empty, so real testers have to sign up again. Invite only people you know: this is
still a test server.

| The app says | Do this |
|---|---|
| "…isn't switched on for this number's country yet" | Steps 2 and 3: Phone turned on, India allowed |
| "…the Firebase project has no billing" | Step 1: upgrade to Blaze |
| "We couldn't check that you're a person" | Step 4: the domain is missing or misspelled |
| "We can't send more codes today" | The daily limit below is reached |

## What stops people from running up the bill

- Our server allows 3 codes per number in 10 minutes and 6 a day, 10 an hour per network, and **100 SMS a day in total**.
  At most that is about $7 a day through the app. The total is a setting (`sms_per_day`), and `login_enabled` turns sign-in off.
- Google sends only to India, checks each request with reCAPTCHA, and allows 5 SMS per number in 4 hours.
- **What is left:** the browser asks Google directly for the SMS, so an attacker who solves the puzzles can skip our server.
  Then only Google's own limit of 3,000 SMS a day applies, about $210. Before the public launch, turn on
  [reCAPTCHA SMS defense](https://docs.cloud.google.com/identity-platform/docs/recaptcha-tfp) or App Check for sign-in.
