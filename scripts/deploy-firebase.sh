#!/usr/bin/env bash
# Deploy the front-end to https://unknownbuddies.web.app (free Spark plan).
# One-time: npx firebase-tools login   (as unknownbuddies.parent@gmail.com)
set -euo pipefail
cd "$(dirname "$0")/.."
./scripts/build-firebase.sh
if command -v firebase >/dev/null 2>&1; then
  firebase deploy --only hosting --project unknownbuddies
elif [ -x /tmp/firebase ]; then
  XDG_CONFIG_HOME="${XDG_CONFIG_HOME:-/tmp/fbconfig}" /tmp/firebase deploy --only hosting --project unknownbuddies
else
  npx -y firebase-tools@latest deploy --only hosting --project unknownbuddies
fi
