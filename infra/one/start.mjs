/**
 * Starts and watches everything in the one-container test server.
 * Until it is configured and ready, the web address shows a page that says what is missing.
 *
 * TEST_LOGIN_CODE  the 6-digit code testers sign in with (the only thing that must be set by hand)
 * FIREBASE_WEB_CONFIG  optional: the firebaseConfig block of the Firebase web app. Real numbers then get a real SMS,
 *                  and the test code works for the fake people only (docs/guides/sms-sign-in.md)
 * ADMIN_PASSWORD   optional: at least 12 characters. The first start with it makes the super admin `admin` for /admin/,
 *                  who then chooses another password. It does nothing once there is any staff account
 * Railway fills in the rest. Elsewhere set PUBLIC_DOMAIN, MEDIA_HOST and MEDIA_PORT.
 */
import { execFileSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { chownSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer as createHttpServer } from 'node:http';
import { createRequire } from 'node:module';
import { connect, createServer as createTcpServer, isIP } from 'node:net';

const env = process.env;
/** The guide says 8080; the platform may also ask for a port of its own. Answer on both. */
const WEB_PORTS = [...new Set([8080, Number(env.PORT) || 8080])];
const DOMAIN = env.PUBLIC_DOMAIN || env.RAILWAY_PUBLIC_DOMAIN;
const MEDIA_HOST = env.MEDIA_HOST || env.RAILWAY_TCP_PROXY_DOMAIN;
const MEDIA_PORT = Number(env.MEDIA_PORT || env.RAILWAY_TCP_PROXY_PORT);
const MEDIA_LOCAL_PORT = Number(env.RAILWAY_TCP_APPLICATION_PORT) || 7881;
const DATA = env.RAILWAY_VOLUME_MOUNT_PATH || '/data';
const PG_BIN = '/usr/lib/postgresql/16/bin';
const API_DIR = '/app/apps/api';

/** What the page may load from Google, only when SMS sign-in is on: reCAPTCHA and the sign-in service. */
const GOOGLE = {
  CSP_SCRIPT: 'https://www.google.com/recaptcha/ https://www.gstatic.com/recaptcha/',
  CSP_FRAME: 'https://www.google.com/recaptcha/ https://recaptcha.google.com/recaptcha/',
  CSP_CONNECT: 'https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://www.google.com/recaptcha/',
};

const log = (m) => console.log(`[mila] ${m}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const idOf = (user) => ({ uid: Number(execFileSync('id', ['-u', user])), gid: Number(execFileSync('id', ['-g', user])) });
const MILA = idOf('mila');
const PG = idOf('postgres');

// ------------------------------------------------------------ the waiting page
const SMS = !!env.FIREBASE_WEB_CONFIG?.trim();
const smsBroken = SMS && (/PRIVATE KEY|private_key/.test(env.FIREBASE_WEB_CONFIG)
  ? 'FIREBASE_WEB_CONFIG holds a private key. Remove it here, delete that key in the Google console, and paste the firebaseConfig block instead.'
  : !['apiKey', 'authDomain', 'projectId', 'appId'].every((k) => env.FIREBASE_WEB_CONFIG.includes(k))
    && 'FIREBASE_WEB_CONFIG is not complete. Paste the whole firebaseConfig block from the Firebase console, or remove the variable.');
const missing = [
  smsBroken,
  !/^\d{6}$/.test(env.TEST_LOGIN_CODE ?? '') && 'Add a variable named TEST_LOGIN_CODE with 6 digits of your choice.',
  env.ADMIN_PASSWORD && env.ADMIN_PASSWORD.length < 12 && 'ADMIN_PASSWORD needs at least 12 characters.',
  !DOMAIN && 'Under Settings, Networking, tap Generate Domain.',
  !(MEDIA_HOST && MEDIA_PORT) && 'Under Settings, Networking, add a TCP Proxy for port 7881.',
].filter(Boolean);

const waitingPage = () => `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="refresh" content="5"><title>MILA</title><style>
body{margin:0;min-height:100vh;display:grid;place-content:center;padding:32px;box-sizing:border-box;background:#0B1C19;color:#fff;font:17px/1.5 -apple-system,system-ui,sans-serif}
h1{font-size:30px;line-height:1.15;margin:0 0 12px}main{max-width:340px}li{margin:10px 0}p{color:rgba(255,255,255,.75);margin:0}</style>
<main>${missing.length ? `<h1>Almost there</h1><p>In Railway, finish these and then deploy again:</p><ol>${missing.map((m) => `<li>${m}</li>`).join('')}</ol>`
    : '<h1>MILA is starting</h1><p>This takes about two minutes the first time. The page opens the app by itself.</p>'}</main></html>`;

const waiting = WEB_PORTS.map(() => createHttpServer((_req, res) => {
  res.writeHead(503, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'retry-after': '5' });
  res.end(waitingPage());
}));
await Promise.all(waiting.map((w, i) => new Promise((r) => w.listen(WEB_PORTS[i], r))));

if (missing.length) {
  log(`not configured yet:\n - ${missing.join('\n - ')}`);
  for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => process.exit(0));
  await new Promise(() => {});
}

// ------------------------------------------------------------ secrets
mkdirSync(`${DATA}/storage`, { recursive: true });
chownSync(`${DATA}/storage`, MILA.uid, MILA.gid);
const secretsFile = `${DATA}/secrets.json`;
if (!existsSync(secretsFile)) {
  const hex = (n) => randomBytes(n).toString('hex');
  const key = () => randomBytes(32).toString('base64');
  writeFileSync(secretsFile, JSON.stringify({
    JWT_ACCESS_SECRET: hex(48), OTP_PEPPER: hex(32), PHONE_HASH_KEY: key(), PHONE_ENC_KEYS: `1:${key()}`, MEDIA_SIGNING_SECRET: hex(32),
    LIVEKIT_API_KEY: `mila${hex(6)}`, LIVEKIT_API_SECRET: hex(32), POSTGRES_PASSWORD: hex(24), REDIS_PASSWORD: hex(24),
  }), { mode: 0o600 });
}
const { POSTGRES_PASSWORD, REDIS_PASSWORD, ...secrets } = JSON.parse(readFileSync(secretsFile, 'utf8'));
const db = `postgresql://postgres:${POSTGRES_PASSWORD}@127.0.0.1:5432/mila`;

const base = { PATH: env.PATH, HOME: '/tmp', TZ: 'UTC' };
const appEnv = {
  ...base, ...secrets, NODE_ENV: 'staging', HOST: '127.0.0.1', PORT: '3000', LOG_LEVEL: env.LOG_LEVEL || 'warn',
  DATABASE_URL: `${db}?connection_limit=8`, DIRECT_DATABASE_URL: db, REDIS_URL: `redis://:${REDIS_PASSWORD}@127.0.0.1:6379/0`,
  PHONE_ENC_ACTIVE_VERSION: '1', AUTH_PROVIDERS: SMS ? 'otp,firebase' : 'otp', TEST_LOGIN_CODE: env.TEST_LOGIN_CODE, TEST_SELFIE_REVIEW: 'true',
  ...(SMS ? { FIREBASE_WEB_CONFIG: env.FIREBASE_WEB_CONFIG } : {}),
  STORAGE_DRIVER: 'local', LOCAL_STORAGE_DIR: `${DATA}/storage`, PUBLIC_API_URL: `https://${DOMAIN}`,
  LIVEKIT_URL: 'ws://127.0.0.1:7880', LIVEKIT_PUBLIC_URL: `wss://${DOMAIN}`, BOT_LIVEKIT_URL: 'ws://127.0.0.1:7880',
  ADMIN_DIR: '/srv/admin', RUN_WORKERS_IN_API: 'true', SEED_USERS: '40', SEED_PHOTOS_DIR: '/srv/seed-photos', NODE_OPTIONS: '--max-old-space-size=220',
};

// ------------------------------------------------------------ processes
const children = new Map();
let stopping = false;

function start(name, cmd, args, { user = MILA, childEnv = base, cwd = '/tmp', restart = false } = {}) {
  const p = spawn(cmd, args, { ...user, cwd, env: childEnv, stdio: ['ignore', 'inherit', 'inherit'] });
  children.set(name, p);
  p.on('exit', (code, signal) => {
    children.delete(name);
    if (stopping) return;
    log(`${name} stopped (${signal ?? code})`);
    if (restart) setTimeout(() => !stopping && start(name, cmd, args, { user, childEnv, cwd, restart }), 3000);
    else void stop(1); // the platform starts the container again
  });
}
function run(name, cmd, args, { user = MILA, childEnv = base, cwd = API_DIR } = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { ...user, cwd, env: childEnv, stdio: ['ignore', 'inherit', 'inherit'] });
    p.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`${name} failed (${code})`))));
  });
}
async function stop(code) {
  if (stopping) return;
  stopping = true;
  for (const [name, p] of children) p.kill(name === 'postgres' ? 'SIGINT' : 'SIGTERM');
  for (let i = 0; i < 40 && children.size; i++) await sleep(200);
  process.exit(code);
}
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => void stop(0));

async function until(what, ok, ms = 60_000) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(300)) if (!stopping && (await ok().catch(() => false))) return;
  throw new Error(`${what} did not start`);
}

try {
  // Postgres
  const pg = `${DATA}/postgres`;
  if (!existsSync(`${pg}/PG_VERSION`)) {
    log('creating the database');
    mkdirSync(pg, { recursive: true, mode: 0o700 });
    chownSync(pg, PG.uid, PG.gid);
    writeFileSync('/tmp/pgpass', POSTGRES_PASSWORD, { mode: 0o600 });
    chownSync('/tmp/pgpass', PG.uid, PG.gid);
    await run('initdb', `${PG_BIN}/initdb`, ['-D', pg, '-U', 'postgres', '-E', 'UTF8', '--locale=C.UTF-8', '-A', 'scram-sha-256', '--pwfile=/tmp/pgpass'], { user: PG, cwd: '/tmp' });
    execFileSync('rm', ['-f', '/tmp/pgpass']);
  }
  start('postgres', `${PG_BIN}/postgres`, ['-D', pg, '-c', 'listen_addresses=127.0.0.1', '-c', 'unix_socket_directories=/tmp', '-c', 'shared_buffers=48MB',
    '-c', 'max_connections=40', '-c', 'log_min_messages=error', '-c', 'jit=off'], { user: PG });
  await until('Postgres', async () => (execFileSync(`${PG_BIN}/pg_isready`, ['-q', '-h', '127.0.0.1', '-U', 'postgres']), true));

  // Redis reads its password from a file, so it is not visible in the process list.
  writeFileSync('/tmp/redis.conf', `bind 127.0.0.1\nport 6379\nrequirepass ${REDIS_PASSWORD}\ndir /tmp\nsave ""\nappendonly no\nloglevel warning\n`, { mode: 0o600 });
  chownSync('/tmp/redis.conf', MILA.uid, MILA.gid);
  start('redis', 'redis-server', ['/tmp/redis.conf']);

  log('preparing the database and the fake people');
  await run('migrations', 'node', [createRequire(`${API_DIR}/package.json`).resolve('prisma/build/index.js'), 'migrate', 'deploy'], { childEnv: appEnv });
  await run('seed', 'node', ['dist/prisma/seed-dev.js'], { childEnv: appEnv });
  if (env.ADMIN_PASSWORD) await run('first admin', 'node', ['dist/scripts/staff.js', 'first', 'admin'], { childEnv: { ...appEnv, RUN_WORKERS_IN_API: 'false', STAFF_PASSWORD: env.ADMIN_PASSWORD } });

  // Calls. LiveKit must listen on the port that phones see, so the proxy's inside port is forwarded to it.
  const address = async () => (isIP(MEDIA_HOST) ? MEDIA_HOST : (await lookup(MEDIA_HOST, { family: 4 })).address);
  const mediaIp = await address();
  writeFileSync('/tmp/livekit.yaml', `port: 7880
bind_addresses: ["127.0.0.1"]
rtc:
  tcp_port: ${MEDIA_PORT}
  udp_port: 7882
  node_ip: ${mediaIp}
  use_external_ip: false
  enable_loopback_candidate: true
room:
  auto_create: false
  max_participants: 2
  empty_timeout: 30
keys:
  ${secrets.LIVEKIT_API_KEY}: ${secrets.LIVEKIT_API_SECRET}
webhook:
  api_key: ${secrets.LIVEKIT_API_KEY}
  urls: ["http://127.0.0.1:3000/v1/livekit/webhook"]
logging:
  level: ${env.LIVEKIT_LOG_LEVEL || 'warn'}
`, { mode: 0o600 });
  chownSync('/tmp/livekit.yaml', MILA.uid, MILA.gid);
  start('livekit', 'livekit-server', ['--config', '/tmp/livekit.yaml']);
  if (MEDIA_LOCAL_PORT !== MEDIA_PORT) {
    createTcpServer({ noDelay: true }, (from) => {
      const to = connect({ port: MEDIA_PORT, host: '127.0.0.1', noDelay: true });
      from.pipe(to).pipe(from);
      for (const [a, b] of [[from, to], [to, from]]) a.on('error', () => b.destroy()).on('close', () => b.destroy());
    }).listen(MEDIA_LOCAL_PORT);
  }
  // If the platform moves the proxy to another address, start again with the new one.
  setInterval(async () => {
    const now = await address().catch(() => mediaIp);
    if (now !== mediaIp) {
      log('the call address changed, restarting');
      void stop(1);
    }
  }, 5 * 60_000).unref();

  start('api', 'node', ['dist/src/main.js'], { childEnv: appEnv, cwd: API_DIR });
  await until('The API', async () => (await fetch('http://127.0.0.1:3000/v1/health')).ok, 120_000);
  start('bots', 'node', ['dist/scripts/bots.js', '--mode', 'both', '--count', '24'], { childEnv: appEnv, cwd: API_DIR, restart: true });

  await Promise.all(waiting.map((w) => new Promise((r) => {
    w.close(r);
    w.closeAllConnections();
  })));
  start('web', 'caddy', ['run', '--config', '/srv/one/Caddyfile', '--adapter', 'caddyfile'], { childEnv: { ...base, WEB_ADDRESS: WEB_PORTS.map((p) => `:${p}`).join(', '), ...(SMS ? GOOGLE : {}) } });
  log(`ready: https://${DOMAIN}`);
} catch (e) {
  log(e.message);
  void stop(1);
}
