# Handoff: Gym Wolf (fork of openGym)

Branch `custom` holds this fork's work; `main` tracks upstream (`upstream/main`). Keep fork changes
small and in few places so upstream keeps merging.

## Done
- **Brand module** `frontend/src/lib/brand.js`: `NAME = 'Gym Wolf'`; `t()` swaps it into translated
  strings so the locale files stay upstream's. Under vitest `NAME` stays `openGym`, so upstream's
  tests pass unchanged. `UPSTREAM_UPDATES = false` hides upstream's in-app updater and APK link.
- **Name** in `index.html`, `public/manifest.json`, `capacitor.config.json`, Android `strings.xml`.
- **App ID** `net.ahmedsaif.gymwolf` (applicationId, Capacitor appId, iOS bundle id). The Java
  package and Gradle `namespace` stay `ch.duartesantos.opengym` on purpose (upstream sources merge).
- **Icon**: wolf head over a barbell, lime `#a3e635` on `#0c0e12` (accent colours unchanged).
  Source `frontend/resources/icon.svg`; every web/Android/iOS icon and splash PNG was rendered from it.
- **APK build** `scripts/build-apk.sh` builds in Docker (`cimg/android:2026.08-node`), output in
  `apk-out/` (gitignored). `KEYSTORE=/path/to/release.jks` signs it.
- **Local stack** `.env` (gitignored): `ADMIN_UIDS` = the owner's profile, `INVITE_ONLY=1`,
  `ALLOW_GUEST=0`, `PASSWORD_LOGIN=1`, `RP_NAME=Gym Wolf`, `RP_ID=localhost`. Verified: signup
  without an invite is refused (403), guest mode is gone from the login page.

## Open
1. **Disk**: C: is nearly full and Docker Desktop's disk image lives on C:. Move it to D:
   (Docker Desktop → Settings → Resources → Disk image location) before any Docker build.
2. **Signing keystore**: not created yet. The owner creates it and types the password; keep the
   file and password safe, every update must be signed with the same key.
3. **Hosting** on Hostinger at `gymwolf.ahmedsaif.net`: needs a Hostinger **VPS** (Docker), not
   shared hosting. Then `RP_ID=gymwolf.ahmedsaif.net`, `ORIGIN=https://gymwolf.ahmedsaif.net`,
   HTTPS in front (see `docs/SELF_HOSTING.md`). Passkeys are bound to that hostname for good.
4. Rebuild the web image and a signed APK once 1 and 2 are done; the last APK in `apk-out/` has the
   new name and ID but the old icon and is unsigned.

## Known
- `src/views/CoachChat.demo-failure.test.jsx` fails on this branch without any fork change too.
- `docker compose build web` tags the local build as upstream's `ghcr.io/.../opengym-web:latest`.
