# Try the whole app on an iPhone

MILA runs in Safari. One free test server carries everything: the app, sign-in, photos, matching, chat and real
voice calls. Everything below can be done on the iPhone, with no card and no Apple Developer account.

The server holds fake people only. Never invite real users to it.

## Set it up once (about 10 minutes, mostly waiting)

1. Open **railway.com** in Safari and choose **Login with GitHub**. A new account gets a one-time $5 trial credit
   without a card.
2. **New Project → Deploy from GitHub repo → acexlab/mila.** Allow Railway to read that repository when GitHub asks.
3. Open the new service, then **Settings**:
   - **Source → Branch:** choose the branch that holds the root `Dockerfile` (`main` after the pull request is merged).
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
| Start as a new person | Any 10-digit number that is not in the next row, and your code. You go through the whole sign-up, with your own photos. |
| Start with a full profile | `99990 00001` (Nikhil, 20 people already like him) or `99990 00002` (Anjali) |
| The plans | Sign in as Nikhil (Super Premium), Anjali (Premium) or a new number (Free), then **You → Filters** and **You → See plans** |
| A voice call alone | **Live → Join audio match**, allow the microphone, and wait about 15 seconds. The test partner plays three notes, then repeats what you say about a second later. |
| A voice call with a friend | Both open the link, sign in with two numbers (for example the two above) and join at the same time. Real people are paired first. |
| Random chat | **Live → Join random chat**. The test partner writes, and taps Like after a few lines. |
| Swipe match and messages | Like a few people. Most like you back within 10 seconds, and answer when you write. |

Stay on the call for the full minute to reach "Keep in touch?". Leaving early ends it without a decision, as designed.

## Open the admin panel

1. In Railway, add a variable `ADMIN_PASSWORD` with at least 12 characters, and deploy.
2. Open the same address with `/admin/` at the end. Sign in as `admin` with that password and leave the code empty.
3. Add MILA to an authenticator app such as Google Authenticator, type the code it shows, and choose your own password.

You are the **super admin**: you see everything and add other staff under **Staff**. The variable does nothing after
that, so you can delete it. Without a volume (see below), a new deploy also forgets the staff accounts.

## Good to know

- **Cost:** the trial credit lasts up to 30 days. After that the service stops or moves to Railway's small free plan;
  it never charges without a card. Delete the project in Railway when you are done.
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

Without any server: `scripts/demo-page.mjs` in `apps/mobile` packs the demo build into one page, where people, chats
and calls are simulated.
