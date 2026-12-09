# MILA

A personality-first dating app for adults in Kerala, with three ways to meet people:

1. **Discover**: swipe through ranked profiles, like any dating app.
2. **Join audio match**: a one-minute voice call with one compatible person. Photos stay blurred until you both say yes.
3. **Join random chat**: a five-minute text chat with one compatible person, on the same terms.

This repository is a pnpm monorepo:

| Folder | What it is |
| --- | --- |
| `apps/api` | NestJS API and worker (Prisma, Postgres, Redis/BullMQ, LiveKit) |
| `apps/mobile` | Expo (React Native) app for Android and iOS |
| `packages/shared` | Zod schemas, enums, error codes and helpers shared by both |
| `infra` | Docker Compose for local Postgres, Redis, MinIO and LiveKit |
| `docs` | Plan, task list, design prototype and reports |

Agents: read `.agent/rules/mila.md` before doing anything.

---

## Run it on Windows

### 1. Install the tools (once)

| Tool | Version | Where |
| --- | --- | --- |
| Node.js | 22 LTS or newer | https://nodejs.org |
| pnpm | 10.28 | In PowerShell: `corepack enable` then `corepack prepare pnpm@10.28.0 --activate` |
| Docker Desktop | latest | https://www.docker.com/products/docker-desktop (turn on the WSL 2 backend) |
| Android Studio | latest | https://developer.android.com/studio. In the setup wizard, install the Android SDK, an emulator image (Pixel, API 35 or newer) and the SDK command-line tools. |
| Git | latest | https://git-scm.com |

After installing Android Studio, set these in **System Properties → Environment Variables** and then open a new terminal:

```
ANDROID_HOME = C:\Users\<you>\AppData\Local\Android\Sdk
JAVA_HOME    = C:\Program Files\Android\Android Studio\jbr
Path        += %ANDROID_HOME%\platform-tools
```

Check: `node -v`, `pnpm -v`, `docker version`, `adb version`.

### 2. Install dependencies

```powershell
cd C:\Users\<you>\Dev\projects\Mila
pnpm install
```

### 3. Create the env files (never commit these)

```powershell
copy infra\.env.example infra\.env
copy apps\api\.env.example apps\api\.env
copy apps\mobile\.env.example apps\mobile\.env
```

Then edit them:

- `infra\.env`: pick passwords.
- `apps\api\.env`: use the **same** passwords in `DATABASE_URL`, `DIRECT_DATABASE_URL`, `REDIS_URL` and `S3_SECRET_KEY`. Generate the secrets with the commands written in the file (`JWT_ACCESS_SECRET`, `OTP_PEPPER`, `PHONE_HASH_KEY`, `PHONE_ENC_KEYS`).

### 4. Start the databases

Open Docker Desktop first, then:

```powershell
pnpm infra:up
docker ps      # postgres, redis, minio and livekit should be "healthy"
```

### 5. Create the tables and sample data

```powershell
pnpm db:migrate
pnpm db:seed     # base data + 200 fake people with photos (takes about 2 minutes)
```

### 6. Start the API

```powershell
pnpm dev:api     # http://localhost:3000/v1/health should say ok
```

`RUN_WORKERS_IN_API=true` in `.env` runs the photo, outbox and Live matcher workers inside the API. To run them separately, set it to `false` and run `pnpm dev:worker` in a second terminal.

### 7. Run the app on the Android emulator

Start an emulator from Android Studio (Device Manager → ▶), then in a new terminal:

```powershell
pnpm android      # first time: builds and installs the MILA dev build (5–10 minutes)
```

After the first build, you only need `pnpm dev:mobile` and the installed MILA app on the emulator. Rebuild with `pnpm android` only when a native package is added.

**Demo logins** (the dev code is shown on the code screen):

| Phone | Who |
| --- | --- |
| `99990 00001` | Nikhil, has 30 people who already liked him |
| `99990 00002` | Anjali |
| Any other number | A new account that goes through onboarding |

### Real phone instead of the emulator

Plug the phone in with USB (Developer options → USB debugging on), then:

```powershell
adb reverse tcp:3000 tcp:3000
adb reverse tcp:9000 tcp:9000
```

Set `EXPO_PUBLIC_API_URL=http://localhost:3000` in `apps\mobile\.env` and `S3_PUBLIC_ENDPOINT=http://localhost:9000` in `apps\api\.env`, restart the API and run `pnpm android`. Run the two `adb reverse` commands again each time you reconnect the phone.

### Work on screens without the API

Set `EXPO_PUBLIC_MOCK=1` (and `EXPO_PUBLIC_MOCK_AUTOLOGIN=1` to skip sign-in) in `apps\mobile\.env`. The app then uses built-in sample people and fake Live sessions. `pnpm preview:web` opens the same thing in a browser for a quick look.

---

## Checks

```powershell
pnpm lint
pnpm typecheck
pnpm test         # API tests need Docker running (they use the mila_test database and Redis db 15)
```

## Troubleshooting

- **`EADDRINUSE` on 5432, 6379 or 9000**: another Postgres, Redis or MinIO is running. Stop it, or change the port in `infra\docker-compose.yml` and in `apps\api\.env`.
- **App shows "Can't reach MILA"**: the API isn't running, or `EXPO_PUBLIC_API_URL` is wrong for your device (emulator = `10.0.2.2`, USB phone = `localhost` with `adb reverse`). Restart Metro after editing `.env`.
- **Photos don't load in the app**: `S3_PUBLIC_ENDPOINT` must be an address the phone can reach (see above). Restart the API after changing it.
- **`pnpm android` fails with "SDK location not found"**: `ANDROID_HOME` isn't set, or the terminal was opened before you set it.
- **Antigravity's terminal can't find node or pnpm**: restart Antigravity after installing tools.

## What isn't built yet

See `docs/reports/REBUILD-2026-12-09.md` and `docs/plan/TASKS.md`. The main gaps are real audio in calls (LiveKit client on the phone), Firebase phone login on the device, push notifications, the admin console and CI.
