#!/usr/bin/env bash
# Builds clean-room, marketplace-ready .zip packages for all skills in skills/.
# Usage: bash skills/pack-skills.sh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
DIST="$ROOT/dist"
mkdir -p "$DIST"

SKILLS=(
  "game-icon-generator"
  "3d-to-icon"
  "stud-game-item-ui"
)

echo "==> Running clean-room check..."
if grep -rnIE "ITEM_TEMPLATES|equipmentVisuals|Stud-ink|Verdant|Riftborn|ClassId|KayKit|Kenney|Poly Pizza|Sunhaven|KUB" \
  "$ROOT/game-icon-generator" "$ROOT/3d-to-icon" "$ROOT/stud-game-item-ui" >/dev/null 2>&1; then
  echo "ERROR: Found game-specific or third-party references! Aborting."
  exit 1
fi
echo "    Clean-room check PASSED."

for skill in "${SKILLS[@]}"; do
  out="$DIST/${skill}.zip"
  rm -f "$out"
  (cd "$ROOT" && zip -rq "$out" "$skill" -x "*.DS_Store" "*/__MACOSX/*")
  size=$(du -h "$out" | awk '{print $1}')
  echo "    Packed: skills/dist/${skill}.zip (${size})"
done

echo "==> All skill packages ready in skills/dist/"
