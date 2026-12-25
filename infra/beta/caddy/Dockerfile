# Caddy plus the layer-4 plugin, so TURN over TLS can share port 443 with HTTPS.
FROM caddy:2.11.9-builder AS build
RUN xcaddy build v2.11.9 --with github.com/mholt/caddy-l4@v0.1.3
FROM caddy:2.11.9
COPY --from=build /usr/bin/caddy /usr/bin/caddy
