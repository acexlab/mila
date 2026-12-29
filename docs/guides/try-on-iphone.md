# Try the whole app on an iPhone

MILA runs in Safari. One free test server carries everything: the app, sign-in, photos, matching, chat and real
voice calls. Everything below can be done on the iPhone, with no card and no Apple Developer account.

The server holds fake people only: 20 women and 20 men, plus the two accounts below. Never invite real users to it.

## Set it up once (about 10 minutes, mostly waiting)

1. Open **railway.com** in Safari and choose **Login with GitHub**. A new account gets a one-time $5 trial credit
   without a card.
2. **New Project → Deploy from GitHub repo → acexlab/mila.** Allow Railway to read that repository when GitHub asks.
3. Open the new service, then **Settings**:
   - **Source → Branch:** choose `main`. GitHub may offer an older branch first, and that one won't work.
   - **Networking → Generate Domain**, port `8080`.
   - **Networking → TCP Proxy**, port `7881`. Calls travel through this one.
   - Optional, for less delay from India: **Region → Southeast Asia**.
4. **Variables → New Variable:** name `TEST_LOGIN_CODE`, value 6 digits you choose. This is the sign-in code for
   everyone who tests, so don't use a code you use elsewhere.
5. Tap **Deploy**. The first build takes several minutes.
6. Open the domain in Safari. If something is missing, the page says what. When it is ready, the app opens.
7. Optional: **Share → Add to Home Screen**. MILA then opens full screen like an app.

## Try it

| What | How |
|---|---|
| Start as a new person | Any 10-digit number that is not in the next row, and your code. You go through the whole sign-up: your own photos, then the personal questions that decide who you see first. |
| Start with a full profile | `99990 00001` (Nikhil, 20 people already like him) or `99990 00002` (Anjali) |
| A voice call alone | **Live → Join audio match**, allow the microphone, and wait about 15 seconds. The test partner plays three notes, then repeats what you say about a second later. |
| A voice call with a friend | Both open the link, sign in with two numbers (for example the two above) and join at the same time. Real people are paired first. |
| Random chat | **Live → Join random chat**. The test partner writes, and taps Like after a few lines. |
| Verified badge | **You → Verify My Photos.** Take a selfie in the pose it shows. This test server approves it by itself. |
| Swipe match and messages | Like a few people. Most like you back within 10 seconds, and answer when you write. |

Stay on the call for the full minute to reach "Keep in touch?". Leaving early ends it without a decision, as designed.

## Good to know

- **Cost:** the trial credit lasts up to 30 days. After that the service stops or moves to Railway's small free plan;
  it never charges without a card. Delete the project in Railway when you are done.
- **"Limited trial":** Railway shows this when it can't verify a GitHub account by itself. It limits what the server
  can call on the internet. This server calls nothing outside, so it should run the same (not tried yet).
- **Data:** without a volume, every new deploy starts empty again: accounts, photos and chats are gone. To keep
  them, add a volume mounted at `/data`.
- **Leaving Safari for more than 10 seconds ends a call,** and the phone must stay unlocked. That is how iPhone browsers work.
- **No push notifications** in this build. Real SMS codes are optional: [sms-sign-in.md](sms-sign-in.md).
- Safari asks for the microphone again now and then. Choose Allow.

## How it works

`Dockerfile` at the repo root builds one image; `infra/one/start.mjs` starts Postgres, Redis, the API with its
workers, LiveKit, the test people and Caddy, and creates its own secrets on the first start. Sound goes over TCP
through the platform's TCP proxy, because platforms like this don't offer UDP. On bad mobile networks TCP is less
smooth than the Oracle server in [go-online.md](go-online.md), which stays the plan for the beta.

Without any server: `scripts/demo-page.mjs` in `apps/mobile` packs the demo build into one page with ten women and ten
men, where people, chats and calls are simulated. A page like that can't use the microphone, so its calls have no sound.
