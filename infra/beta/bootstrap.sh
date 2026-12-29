#!/usr/bin/env bash
# Sets up a fresh Ubuntu server for MILA. Safe to run again: it keeps the existing secrets and data.
#   MILA_TEST_CODE=<6 digits> bash bootstrap.sh
# Optional: MILA_DOMAIN (example: mila.app), MILA_REF (branch or tag), MILA_GITHUB_TOKEN (private repo),
# MILA_ADMIN_PASSWORD (first password for the admin website, user name "admin").
set -euo pipefail
exec > >(tee -a /var/log/mila-setup.log) 2>&1

DIR=/opt/mila
REF="${MILA_REF:-main}"
step() { echo; echo "== $(date -u +%H:%M:%S) $*"; }
[ "$(id -u)" = 0 ] || { echo "Run as root (sudo)."; exit 1; }

step "Installing Docker and security updates"
export DEBIAN_FRONTEND=noninteractive
APT="apt-get -o DPkg::Lock::Timeout=600"   # a new server is often still updating itself
$APT update -q
$APT install -yq docker.io docker-compose-v2 docker-buildx git curl openssl unattended-upgrades iptables-persistent
systemctl enable --now docker unattended-upgrades

step "Opening only the ports MILA needs"
# Oracle's Ubuntu image rejects everything except SSH, so our rules go first.
allow() { iptables -C INPUT "$@" -j ACCEPT 2>/dev/null || iptables -I INPUT 1 "$@" -j ACCEPT; }
allow -p tcp -m multiport --dports 80,443,7881
allow -p udp --dport 3478
allow -p udp --dport 50000:50200
allow -s 172.30.99.0/24 -p tcp --dport 7880   # API to LiveKit; not reachable from outside
iptables-save > /etc/iptables/rules.v4.tmp
grep -v -i -E 'docker|172\.(1[6-9]|2[0-9]|30\.[0-8])' /etc/iptables/rules.v4.tmp > /etc/iptables/rules.v4 || true
rm -f /etc/iptables/rules.v4.tmp

step "Getting the code ($REF)"
AUTH=()
if [ -n "${MILA_GITHUB_TOKEN:-}" ]; then
  AUTH=(-c "http.extraHeader=Authorization: Basic $(printf 'x-access-token:%s' "$MILA_GITHUB_TOKEN" | base64 -w0)")
fi
if [ -d "$DIR/.git" ]; then
  git -C "$DIR" "${AUTH[@]}" fetch --depth 1 origin "$REF" && git -C "$DIR" checkout -qf FETCH_HEAD
else
  git "${AUTH[@]}" clone --depth 1 --branch "$REF" https://github.com/acexlab/mila.git "$DIR"
fi
cd "$DIR/infra/beta"

if [ ! -f .env ]; then
  step "Creating secrets"
  [[ "${MILA_TEST_CODE:-}" =~ ^[0-9]{6}$ ]] || { echo "Set MILA_TEST_CODE to 6 digits."; exit 1; }
  IP="$(curl -4fsS https://checkip.amazonaws.com | tr -d '[:space:]')"
  BASE="${MILA_DOMAIN:-${IP//./-}.sslip.io}"
  PG="$(openssl rand -hex 24)"; RD="$(openssl rand -hex 24)"
  ( umask 077; cat > .env <<ENV
COMPOSE_PROFILES=localdb,bots
PUBLIC_IP=$IP
API_DOMAIN=api.$BASE
LIVEKIT_DOMAIN=livekit.$BASE
TURN_DOMAIN=turn.$BASE
POSTGRES_PASSWORD=$PG
REDIS_PASSWORD=$RD
NODE_ENV=staging
PORT=3000
LOG_LEVEL=info
DATABASE_URL=postgresql://mila:$PG@postgres:5432/mila
DIRECT_DATABASE_URL=postgresql://mila:$PG@postgres:5432/mila
REDIS_URL=redis://:$RD@redis:6379/0
JWT_ACCESS_SECRET=$(openssl rand -hex 48)
OTP_PEPPER=$(openssl rand -hex 32)
PHONE_HASH_KEY=$(openssl rand -base64 32)
PHONE_ENC_KEYS=1:$(openssl rand -base64 32)
PHONE_ENC_ACTIVE_VERSION=1
AUTH_PROVIDERS=otp
TEST_LOGIN_CODE=$MILA_TEST_CODE
STORAGE_DRIVER=local
LOCAL_STORAGE_DIR=/data/storage
MEDIA_SIGNING_SECRET=$(openssl rand -hex 32)
PUBLIC_API_URL=https://api.$BASE
LIVEKIT_URL=ws://host.docker.internal:7880
LIVEKIT_PUBLIC_URL=wss://livekit.$BASE
LIVEKIT_API_KEY=mila$(openssl rand -hex 6)
LIVEKIT_API_SECRET=$(openssl rand -hex 32)
BOT_API_URL=http://api:3000
BOT_LIVEKIT_URL=ws://host.docker.internal:7880
ENV
  )
fi
val() { grep -m1 "^$1=" .env | cut -d= -f2-; }
sed -e "s|__PUBLIC_IP__|$(val PUBLIC_IP)|" -e "s|__TURN_DOMAIN__|$(val TURN_DOMAIN)|" -e "s|__API_KEY__|$(val LIVEKIT_API_KEY)|" \
  livekit.yaml.tmpl > livekit.generated.yaml

step "Building (about 10 minutes the first time)"
docker compose --profile tooling build

step "Database"
docker compose up -d --wait redis $(val COMPOSE_PROFILES | grep -q localdb && echo postgres)
docker compose run --rm tooling pnpm prisma:deploy
docker compose run --rm tooling pnpm seed

step "Starting"
docker compose up -d --wait api
docker compose up -d worker livekit caddy
if [ "$(val NODE_ENV)" = staging ]; then
  docker compose run --rm tooling pnpm seed:dev   # 200 fake people; skips the ones that exist
fi
docker compose up -d --remove-orphans
if [ -n "${MILA_ADMIN_PASSWORD:-}" ]; then
  STAFF="$(docker compose run --rm tooling pnpm -s staff list 2>&1)"
  if ! grep -q '^admin  ' <<<"$STAFF"; then
    STAFF_PASSWORD="$MILA_ADMIN_PASSWORD" docker compose run --rm -e STAFF_PASSWORD tooling pnpm -s staff create admin super_admin
  fi
fi
docker image prune -f >/dev/null

step "Done"
echo "Server address for the app build: https://$(val API_DOMAIN)"
echo "Admin website: https://$(val API_DOMAIN)/admin/"
curl -fsS --retry 20 --retry-delay 6 --retry-all-errors "http://127.0.0.1:3000/v1/health" && echo
