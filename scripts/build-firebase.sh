#!/usr/bin/env bash
# Build the static front-end for Firebase Hosting (unknownbuddies.web.app).
# The API stays on Vercel; the front-end calls it cross-origin.
set -euo pipefail
cd "$(dirname "$0")/.."
STASH=".firebase-stash"
# Server-only routes cannot be statically exported; admin stays on Vercel.
MOVED=(src/app/api src/app/admin src/app/apple-icon.tsx src/app/opengraph-image.tsx "src/app/icon-192.png" "src/app/icon-512.png")
restore() {
  for f in "${MOVED[@]}"; do
    if [ -e "$STASH/$(basename "$f")" ]; then mv "$STASH/$(basename "$f")" "$f"; fi
  done
  rmdir "$STASH" 2>/dev/null || true
}
trap restore EXIT
mkdir -p "$STASH"
for f in "${MOVED[@]}"; do mv "$f" "$STASH/"; done
STATIC_EXPORT=1 \
NEXT_PUBLIC_API_BASE="${NEXT_PUBLIC_API_BASE:-https://unknownbuddies.vercel.app}" \
NEXT_PUBLIC_SITE_URL="https://unknownbuddies.web.app" \
NEXT_PUBLIC_PUSHER_KEY="${NEXT_PUBLIC_PUSHER_KEY:-a5ce1ef5486ec8990450}" \
NEXT_PUBLIC_PUSHER_CLUSTER="${NEXT_PUBLIC_PUSHER_CLUSTER:-ap2}" \
npx next build
echo "Static export ready in out/"
