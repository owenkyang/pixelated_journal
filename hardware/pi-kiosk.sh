#!/usr/bin/env bash
# ==============================================================================
# Pixel Room Sanctuary & Desk OS — Raspberry Pi Chromium Kiosk Launcher
# Opens http://localhost:3001/desk?kiosk=1 in full-screen kiosk mode with
# screensaver disabled and automatic mouse cursor hiding.
# ==============================================================================

set -euo pipefail

DESK_URL="${DESK_URL:-http://localhost:3001/desk?kiosk=1}"
DISPLAY="${DISPLAY:-:0}"
export DISPLAY

# Wait briefly for the local Node server to come up after boot
echo "[Desk OS] Waiting for Sanctuary server at ${DESK_URL}..."
for _ in $(seq 1 30); do
  if curl -fsS "http://localhost:3001/api/desk/summary" >/dev/null 2>&1; then
    break
  fi
  sleep 1
done

# Disable X11 screen blanking and DPMS power-off (if running under X11)
if command -v xset >/dev/null 2>&1; then
  xset s off || true
  xset -dpms || true
  xset s noblank || true
fi

# Auto-hide the mouse cursor after 2 seconds of inactivity (install: sudo apt install unclutter)
if command -v unclutter >/dev/null 2>&1; then
  unclutter -idle 2 -root &
fi

# Locate Chromium binary (Raspberry Pi OS uses chromium-browser or chromium)
CHROMIUM_BIN=""
if command -v chromium-browser >/dev/null 2>&1; then
  CHROMIUM_BIN="chromium-browser"
elif command -v chromium >/dev/null 2>&1; then
  CHROMIUM_BIN="chromium"
else
  echo "[Desk OS] Error: Neither 'chromium-browser' nor 'chromium' was found in PATH." >&2
  exit 1
fi

echo "[Desk OS] Launching ${CHROMIUM_BIN} in kiosk mode -> ${DESK_URL}"

exec "${CHROMIUM_BIN}" \
  --kiosk \
  --noerrdialogs \
  --disable-infobars \
  --disable-session-crashed-bubble \
  --disable-restore-session-state \
  --disable-features=TranslateUI \
  --check-for-update-interval=31536000 \
  --autoplay-policy=no-user-gesture-required \
  --overscroll-history-navigation=0 \
  --app="${DESK_URL}"
