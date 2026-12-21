#!/usr/bin/env bash
# Deploy the front-end to https://unknownbuddies.web.app (free Spark plan).
# One-time: npx firebase-tools login   (as unknownbuddies.parent@gmail.com)
set -euo pipefail
cd "$(dirname "$0")/.."
./scripts/build-firebase.sh
npx -y firebase-tools@latest deploy --only hosting --project unknownbuddies
