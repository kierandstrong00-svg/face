#!/usr/bin/env bash
#
# Copies the native StreamMask patches over a freshly generated Capacitor
# Android project (i.e. after `npx cap add android`).
#
# Usage: bash android-patches/apply.sh
#
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PATCHES="$ROOT/android-patches"
APP="$ROOT/android/app/src/main"
PKG_PATH="$APP/java/com/streammask/app"

if [[ ! -d "$ROOT/android" ]]; then
  echo "error: android/ platform not found — run 'npx cap add android' first" >&2
  exit 1
fi

if [[ ! -d "$PKG_PATH" ]]; then
  echo "error: expected package directory $PKG_PATH — does appId still match com.streammask.app?" >&2
  exit 1
fi

mkdir -p "$PKG_PATH" "$APP/res/drawable" "$APP/res/values"

install -m 0644 "$PATCHES/AndroidManifest.xml"                 "$APP/AndroidManifest.xml"
install -m 0644 "$PATCHES/MainActivity.java"                   "$PKG_PATH/MainActivity.java"
install -m 0644 "$PATCHES/PipPlugin.java"                      "$PKG_PATH/PipPlugin.java"
install -m 0644 "$PATCHES/CameraForegroundService.java"        "$PKG_PATH/CameraForegroundService.java"
install -m 0644 "$PATCHES/res/drawable/ic_stat_streammask.xml" "$APP/res/drawable/ic_stat_streammask.xml"
install -m 0644 "$PATCHES/res/values/ic_launcher_background.xml" "$APP/res/values/ic_launcher_background.xml"

# App icons (all mipmap densities)
for density_dir in "$PATCHES"/res/mipmap-*; do
  [[ -d "$density_dir" ]] || continue
  target="$APP/res/$(basename "$density_dir")"
  mkdir -p "$target"
  cp -f "$density_dir"/*.png "$target"/
done

echo "Applied native patches to $APP"
