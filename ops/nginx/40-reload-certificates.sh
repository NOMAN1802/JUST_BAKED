#!/bin/sh
# Runs before nginx starts (nginx image /docker-entrypoint.d). Reloads nginx every 12 hours in
# the background, so a certificate renewed by the certbot service is picked up without a restart.
(
  while :; do
    sleep 43200
    nginx -s reload
  done
) > /dev/null 2>&1 &
