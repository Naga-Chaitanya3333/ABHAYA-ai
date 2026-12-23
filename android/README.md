# ABHAYA 2.0 — Native Android SOS Companion (`/android`)

This directory is a **separate, standalone native Android (Kotlin) project** kept isolated from the ABHAYA 2.0 web app and Cloudflare Workers deployment. Building or editing files here does **not** alter `wrangler.toml`, `worker/index.ts`, `package.json`, `vite.config.ts`, or Firebase configuration.

## Power-Button Limitation (Important)

- **Normal websites & PWAs** cannot detect physical power-button presses at all.
- **Third-party Android apps** cannot intercept `KeyEvent.KEYCODE_POWER` or override Android's triple-press / rapid-press Emergency SOS shortcut — the operating system consumes power-button events before apps receive them (`PhoneWindowManager`).
- **We do NOT use** `BIND_ACCESSIBILITY_SERVICE`, hidden APIs, or policy-violating workarounds.

### Supported Triggers Implemented Here

1. **Android OS Emergency SOS Settings Deep Link** — opens **Settings → Safety & emergency → Emergency SOS** (with clean fallbacks) so users can enable hardware power-button SOS & India **112** at the OS level.
2. **Quick Settings Tile** (`SosTriggerTileService`) — accessible from the notification shade and lock screen (`startActivityAndCollapse(PendingIntent)` on Android 14+).
3. **Home Screen Widget** (`SosAppWidgetProvider`) — 1-tap widget launching the cancellable SOS countdown.
4. **Long-Press App Icon Shortcut** (`shortcuts.xml`) — launches `abhaya://sos`.
5. **In-App Hold-to-SOS (1.5 seconds)** — prevents accidental pocket taps.
6. **Opt-in Foreground Triple Volume-Down** — explicitly labeled *only works while this ABHAYA screen is open in the foreground* (disabled by default).

All triggers launch a **cancellable 5-second countdown with vibration** before entering active SOS mode. No SMS or phone call is sent automatically.

## Features & Honest Delivery

- **Exactly 3 Primary Emergency Contact Slots** stored locally in app-private `SharedPreferences`:
  - **Slots 1 & 2**: Personal trusted contacts only (valid Indian 10-digit mobile/STD format). Emergency shortcodes are rejected here.
  - **Slot 3**: Either a personal trusted contact **OR** official **India Emergency Helpline 112**.
- **Location on Activation**: Uses standard Android `LocationManager` (`getCurrentLocation` on API 30+, `getLastKnownLocation` fallback on API 26–29 or when unavailable) with explicit permission checks and honest *Current GPS* vs *Last known* vs *Unavailable* labeling.
- **Prepared SMS Draft**: Uses `Intent.ACTION_SENDTO` (`smsto:`) for **personal trusted contacts only** (strictly excludes `112`). The user taps **Send** in their SMS app.
- **Emergency Calling**: Uses `Intent.ACTION_DIAL` (`tel:112` or contact number). The user confirms the call in the phone dialer.
- **Honest Status**: Always reports *"SMS draft opened — confirm Send"* or *"Dialer opened — confirm Call"*. Never claims messages or calls were delivered automatically.

## Permissions Used vs Deliberately Omitted

| Permission | Status | Reason |
| --- | --- | --- |
| `ACCESS_FINE_LOCATION` / `ACCESS_COARSE_LOCATION` | Requested at runtime | Attach GPS link to SMS draft on SOS activation |
| `VIBRATE` | Normal permission | Haptic pulse for hold & countdown feedback |
| `SEND_SMS` | **NOT requested** | Play-restricted; `ACTION_SENDTO` avoids silent sending |
| `CALL_PHONE` | **NOT requested** | Play-restricted; `ACTION_DIAL` ensures user confirmation |
| `BIND_ACCESSIBILITY_SERVICE` | **NOT requested** | Cannot safely intercept power key; Play-restricted |
| `READ_CONTACTS` | **NOT requested** | Users manually add/edit their 3 primary contacts |

## How to Build (Requires Android Studio)

This web container does not include JDK 17, Gradle, or the Android SDK, so the APK cannot be compiled here.

1. Open the `/android` folder in **Android Studio** (with **JDK 17** and **Android SDK 35** installed).
2. Let Gradle sync (note: you may add a Gradle wrapper via `gradle wrapper` or Android Studio's built-in prompt if desired).
3. Run **Build → Build Bundle(s) / APK(s) → Build APK(s)** or run on a connected Android phone (API 26–35).

## Physical-Device Verification Checklist

- [ ] Verify APK compiles cleanly in Android Studio (debug & release with R8).
- [ ] Verify **Open Android Emergency SOS Settings** opens the OEM Safety & emergency screen.
- [ ] Add the **ABHAYA SOS** Quick Settings tile and confirm tapping it from the shade (and lock screen) launches the 5-second countdown.
- [ ] Add the **ABHAYA 1-Tap SOS** home screen widget and test launching and cancelling the countdown.
- [ ] Test long-press app icon shortcut (`abhaya://sos`).
- [ ] Test **Hold 1.5s for SOS** release early (does not trigger) vs hold full 1.5s (starts 5s countdown) vs **Cancel SOS**.
- [ ] Test opt-in foreground **Triple Volume-Down** while screen is open and confirm it does **not** fire in background.
- [ ] Test adding, editing, and removing **Slots 1, 2, and 3** (including toggling Slot 3 between India **112** and a personal Indian number).
- [ ] Test denying vs granting location permission and verifying live vs last-known vs unavailable labels.
- [ ] Test **Prepare SMS Draft** (verifies `112` is excluded and user must tap Send) and **Dial 112** (verifies dialer opens without auto-calling).
- [ ] Confirm **Web App & Firebase Auth** remain unaffected on Cloudflare Workers.
