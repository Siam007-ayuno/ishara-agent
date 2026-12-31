#!/usr/bin/env bash
# Ishara Agent — deploy to a Fly.io Sprite (Hack-mas 2026)
#
# Run these from your own machine, in order. Steps marked UNVERIFIED could not
# be confirmed from the official Fly.io docs without an account — check them
# with `fly sprites --help` / `sprite-env --help` before relying on them.
# Verified against https://docs.fly.io/sprites/quickstart (Sprites 2, 27 Dec 2026).
#
# Prereqs: a Fly.io account + flyctl v0.5.34 or later.
#   curl -L https://fly.io/install.sh | sh
#   fly auth login
#   fly version        # must be >= v0.5.34
#
# Org: replace MY-ORG with your Sprites 2 organisation slug.
# The Sprite name is fixed by the design: ishara-agent.
set -euo pipefail
ORG="${ORG:-MY-ORG}"
SPRITE="ishara-agent"

# 1. Create the Sprite. [VERIFIED — docs.fly.io/sprites/quickstart]
#    Returns once the Sprite is running; --skip-console keeps your shell.
fly sprites create -o "$ORG" "$SPRITE" --skip-console

# 2. Copy the code in. Primary path: clone the repo inside the Sprite.
#    (Avoids the file-copy command, whose exact form was not in the quickstart.)
#    [VERIFIED command shape: fly sprites exec -o <org> -s <name> -- <cmd>]
fly sprites exec -o "$ORG" -s "$SPRITE" -- git clone https://github.com/Siam007-ayuno/ishara-agent.git /home/sprite/ishara-agent

#    Alternative (UNVERIFIED): copy files directly with flyctl, if your
#    flyctl supports it — check `fly sprites cp --help` first.
#    fly sprites cp -o "$ORG" -s "$SPRITE" ./server.js /home/sprite/ishara-agent/server.js
#    fly sprites cp -o "$ORG" -s "$SPRITE" -r ./public /home/sprite/ishara-agent/public
#    fly sprites cp -o "$ORG" -s "$SPRITE" -r ./data /home/sprite/ishara-agent/data

# 3. Start the server as a service on port 8080.
#    The quickstart says: register a service on port 8080; a service named
#    `http` is the Sprite's main web server; from a shell inside the Sprite,
#    `sprite-env service register` does the same. [VERIFIED as far as the docs go]
#    The exact flags were elided in the doc text, so confirm inside the Sprite:
#      fly sprites console -s "$SPRITE"
#      sprite-env --help
#    Community form (UNVERIFIED against official docs):
fly sprites exec -o "$ORG" -s "$SPRITE" -- sprite-env services create http \
  --cmd node --args /home/sprite/ishara-agent/server.js --http-port 8080

# 4. Make the URL public. [UNVERIFIED — third-party tutorials only]
#    Default is private (org admins only). One of these should do it; check
#    `sprite --help` / `sprite url --help` on your machine first:
#      sprite url update --auth public -s "$SPRITE"
#    or:
#      sprite config update --url-auth public -s "$SPRITE"
#    The Sprite URL is then https://<name>-<orgcode>.sprites.app/
#    (exact URL: `fly sprites info -o "$ORG" "$SPRITE"`).

# 5. Tell the page its own URL (footer line) and point it at the connectors.
#    [UNVERIFIED — exact mechanism for connector env vars on a Sprite]
#    Set these in the Sprite however your dashboard exposes them; if the
#    dashboard injects connector URLs automatically, skip this step.
#    Expected shape: https://api.sprites.dev/v1/gateway/<connector>/<connector-id>
#      DEEPGRAM_CONNECTOR_URL=...
#      OPENROUTER_CONNECTOR_URL=...
#      SPRITE_URL=https://<name>-<orgcode>.sprites.app
#    Then restart the service so it picks them up:
#      fly sprites exec -o "$ORG" -s "$SPRITE" -- sprite-env services restart http

# 6. Smoke test (from your machine):
#      curl https://<name>-<orgcode>.sprites.app/api/health
#      curl https://<name>-<orgcode>.sprites.app/api/dictionary
#    Then open the URL on SAIF's phone and run the camera test (the gate).
