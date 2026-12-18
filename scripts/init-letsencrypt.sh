#!/usr/bin/env bash
set -euo pipefail

# Bootstrap Let's Encrypt HTTPS certificates for DuckDNS + Nginx on EC2.
# Usage:
#   1. Copy .env.example to .env (root) and backend/.env and fill in DOMAIN, CERTBOT_EMAIL, DUCKDNS_SUBDOMAINS, DUCKDNS_TOKEN, NVIDIA_API_KEY
#   2. Run: bash scripts/init-letsencrypt.sh

if [ -f .env ]; then
  set -a
  # shellcheck disable=SC1091
  source .env
  set +a
fi

DOMAIN="${DOMAIN:-guardtheweights.duckdns.org}"
EMAIL="${CERTBOT_EMAIL:-}"
RSA_KEY_SIZE=4096
DATA_PATH="./certbot"

if [ -z "$EMAIL" ]; then
  echo "ERROR: Please set CERTBOT_EMAIL in .env before running this script."
  exit 1
fi

echo "==> Bootstrapping Let's Encrypt SSL for ${DOMAIN} (email: ${EMAIL})"

mkdir -p "${DATA_PATH}/conf/live/${DOMAIN}" "${DATA_PATH}/www"

echo "==> Creating temporary self-signed certificate so Nginx can start..."
docker compose run --rm --entrypoint "\
  openssl req -x509 -nodes -newkey rsa:2048 -days 1 \
    -keyout '/etc/letsencrypt/live/${DOMAIN}/privkey.pem' \
    -out '/etc/letsencrypt/live/${DOMAIN}/fullchain.pem' \
    -subj '/CN=localhost'" certbot

echo "==> Starting stack (postgres, redis, backend, duckdns, nginx)..."
docker compose up -d --build postgres redis backend duckdns nginx

echo "==> Waiting 5s for Nginx & DuckDNS..."
sleep 5

echo "==> Removing temporary self-signed certificate..."
docker compose run --rm --entrypoint "\
  rm -rf /etc/letsencrypt/live/${DOMAIN} /etc/letsencrypt/archive/${DOMAIN} /etc/letsencrypt/renewal/${DOMAIN}.conf" certbot

echo "==> Requesting real Let's Encrypt certificate for ${DOMAIN}..."
docker compose run --rm --entrypoint "\
  certbot certonly --webroot -w /var/www/certbot \
    --email ${EMAIL} \
    -d ${DOMAIN} \
    --rsa-key-size ${RSA_KEY_SIZE} \
    --agree-tos \
    --no-eff-email \
    --force-renewal" certbot

echo "==> Reloading Nginx with real SSL certificate..."
docker compose exec nginx nginx -s reload

echo "==> Starting Certbot auto-renewal daemon..."
docker compose up -d certbot

echo ""
echo "Done! Your app should now be live at: https://${DOMAIN}"
