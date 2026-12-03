#!/bin/sh
# Runs before nginx starts (nginx image /docker-entrypoint.d). Picks the TLS certificate:
#   1. Let's Encrypt:  /etc/letsencrypt/live/$DOMAIN/{fullchain,privkey}.pem (certbot service)
#   2. Your own files: /etc/nginx/certs/{fullchain,privkey}.pem (mount ops/nginx/certs)
#   3. Otherwise a self-signed certificate for $DOMAIN, so the site still runs over HTTPS
#      (browsers warn; fine for a first start or UAT, not for go-live).
set -eu

le="/etc/letsencrypt/live/${DOMAIN}"
own="/etc/nginx/certs"
self="/etc/nginx/self-signed"

if [ -s "$le/fullchain.pem" ] && [ -s "$le/privkey.pem" ]; then
  cert="$le/fullchain.pem" key="$le/privkey.pem" source="Let's Encrypt"
elif [ -s "$own/fullchain.pem" ] && [ -s "$own/privkey.pem" ]; then
  cert="$own/fullchain.pem" key="$own/privkey.pem" source="ops/nginx/certs"
else
  mkdir -p "$self"
  if [ ! -s "$self/fullchain.pem" ]; then
    openssl req -x509 -nodes -newkey rsa:2048 -days 30 \
      -subj "/CN=${DOMAIN}" -addext "subjectAltName=DNS:${DOMAIN}" \
      -keyout "$self/privkey.pem" -out "$self/fullchain.pem" 2> /dev/null
  fi
  cert="$self/fullchain.pem" key="$self/privkey.pem" source="SELF-SIGNED (not for go-live)"
fi

printf 'ssl_certificate %s;\nssl_certificate_key %s;\n' "$cert" "$key" > /etc/nginx/snippets/certificate.conf
echo "[web] TLS certificate for ${DOMAIN}: ${source}"
