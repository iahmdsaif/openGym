#!/usr/bin/env bash
# Builds the Android APK in Docker, so the host needs neither Java nor the Android SDK. Same image
# and steps as the build:apk job in .gitlab-ci.yml. The source is copied into the container rather
# than mounted: `npm ci` there would otherwise replace the host's node_modules with Linux builds.
#
#   scripts/build-apk.sh                                  # unsigned (cannot be installed)
#   KEYSTORE=/path/to/release.jks scripts/build-apk.sh    # signed; asks for the keystore password
#
# KEY_ALIAS names the key inside the keystore (default: release). The APK lands in ./apk-out.
# KEEP THE KEYSTORE: an update signed with another key will not install over the app.
set -eu
cd "$(dirname "$0")/.."

IMAGE="${APK_IMAGE:-cimg/android:2026.08-node}"
OUT="$PWD/apk-out"
mkdir -p "$OUT"
# Docker Desktop on Windows wants C:/… paths, and Git Bash must not rewrite the container ones.
winpath() { if command -v cygpath >/dev/null 2>&1; then cygpath -m "$1"; else echo "$1"; fi; }
export MSYS_NO_PATHCONV=1

ks=()
if [ -n "${KEYSTORE:-}" ]; then
  [ -f "$KEYSTORE" ] || { echo "No keystore at $KEYSTORE" >&2; exit 1; }
  if [ -z "${ANDROID_KEYSTORE_PASSWORD:-}" ]; then
    read -r -s -p "Keystore password: " ANDROID_KEYSTORE_PASSWORD; echo
  fi
  export ANDROID_KEYSTORE_PASSWORD
  ks=(-v "$(winpath "$KEYSTORE"):/ks.jks:ro" -e ANDROID_KEYSTORE_PASSWORD -e "KEY_ALIAS=${KEY_ALIAS:-release}")
fi

git ls-files -co --exclude-standard -z frontend api | tar --null -T - -cf - |
docker run --rm -i -u 0 \
  -v opengym-gradle:/gradle -e GRADLE_USER_HOME=/gradle \
  -v "$(winpath "$OUT"):/out" "${ks[@]}" "$IMAGE" bash -euc '
    mkdir /work && cd /work && tar -xf -
    cd frontend
    npm ci
    npm run build:mobile
    VER="$(node -p "require(\"./package.json\").version")"
    cd android
    sed -i "s/\r$//" gradlew && chmod +x gradlew   # a Windows checkout may carry CRLF
    ./gradlew --no-daemon assembleRelease
    UNSIGNED=app/build/outputs/apk/release/app-release-unsigned.apk
    BT="$(ls -d "$ANDROID_HOME"/build-tools/* | sort -V | tail -1)"
    if [ -f /ks.jks ]; then
      "$BT/zipalign" -f -p 4 "$UNSIGNED" aligned.apk
      "$BT/apksigner" sign --ks /ks.jks --ks-pass env:ANDROID_KEYSTORE_PASSWORD \
        --ks-key-alias "$KEY_ALIAS" --key-pass env:ANDROID_KEYSTORE_PASSWORD \
        --out "/out/app-$VER.apk" aligned.apk
      "$BT/apksigner" verify --print-certs "/out/app-$VER.apk"
      echo "Signed: apk-out/app-$VER.apk"
    else
      "$BT/zipalign" -f -p 4 "$UNSIGNED" "/out/app-$VER-unsigned.apk"
      echo "No KEYSTORE given: apk-out/app-$VER-unsigned.apk is UNSIGNED and cannot be installed."
    fi
  '
