# Project memory

## Product intent & audience

- ABHAYA 2.0: personal safety app (SOS, AI guardian, trusted contacts, location sharing) for Indian users.
- Inherited codebase — user explicitly forbids rebuilding; complete and fix existing app only.
- Key requirements: working Firebase auth/Firestore, SOS with 3 trusted contacts + consent-based location, AI Guard with primary + independent backup AI, 12 Indian languages, offline guidance, User/Admin/Replacement Technical Admin roles, 24/7 monitoring, PWA installable, strict privacy/data isolation.
- Platform targets: Android/iOS/Web responsive; Kotlin Android companion shell exists (SOS quick tile, widget).

## Brand personality & voice

- Premium, professional, honest/trustworthy tone.
- Honesty is a hard rule: never fabricate AI responses, SOS delivery confirmations, or hardware capabilities (e.g., website cannot trigger physical power-button SOS — must state this truthfully).

## Visual design & UX direction

- Palette: Navy + Silver + Emergency Red; existing app uses dark navy Tailwind 4 UI.
- No broken buttons, routes, forms, or screens — completeness is an explicit acceptance criterion.

## Decisions, constraints & rationale

- Preserve Firebase project ID `abhaya-eb4ab` and existing auth/user data; app currently mispoints to AI Studio project `gen-lang-client-0124935010` — repoint blocked awaiting config values from user (apiKey, authDomain, projectId, storageBucket, messagingSenderId, appId, Firestore DB ID).
- Firebase web config to move to env vars / server-side; Gemini API already proxied server-side (Express `server.ts` + Cloudflare Worker option) with rate limiting, sanitization, helpline allowlist.
- Never weaken Firestore security rules (currently strict owner-only, validated, append-only activity log).
- No paid services without approval; no new paid dependencies.
- Fixed broken install: `esbuild@0.25` conflicted with Vite 8; aligned version — install, typecheck, and build verified passing.
- Roles: only `role: 'user'` exists; Admin + Replacement Technical Admin must be added (UI + rules) without weakening isolation — deliberately paused until Firebase repoint.
- Backup AI: none exists; must add independent fallback provider behind existing server proxy.
- Translations: 12 full locales (~449 keys each) — en, hi, te, ta, kn, ml, bn, mr, gu, pa, or, ur; 11 other declared locales are partial stubs falling back to English; acceptable per 12-language requirement, optionally trim selector.
- SOS already honest: reports `0 contacts notified` until user manually sends via SMS/WhatsApp; records real timestamps.
- Android hardware-level SOS untestable in this environment — do not claim it works on web.

## Open questions & assumptions

- Awaiting Firebase web config values for `abhaya-eb4ab` from user (only they can supply; guessing would break auth/data).
- Firestore database ID: named or `(default)`? Unknown.
- Whether to complete the 11 stub languages or trim the language selector to the 12 full ones.
- Assumption: existing users/data in `abhaya-eb4ab` must remain untouched during repoint; nothing has been written to Firebase so far.