# Suite Home bot map

NPYS staff launcher for the suite apps. Staff open it to reach Donation Tracker and to set shared theme, language, and sound.

## Where it lives

- Repo: `https://github.com/N-P-Y-S/North-Palm-Youth-Symphony-Suite`
- Live: `https://n-p-y-s.github.io/North-Palm-Youth-Symphony-Suite/`
- Source: `source/suite-home/`
- Published static build: repository root (`index.html`, `assets/`, `sw.js`, and related files)

## Folders and files

- `BOT-MAP.md` — this map
- `README.md` — local develop, rebuild, and shared-preference notes
- `package.json` / `package-lock.json` — npm package metadata and scripts
- `index.html` — Vite HTML shell; early theme/lang boot from `localStorage`
- `vite.config.ts` — Vite + PWA/Workbox config, including `navigateFallbackDenylist`
- `tsconfig.json` — TypeScript config
- `.gitignore` — ignores `node_modules`, `dist`, and local caches
- `scripts/publish-root.mjs` — copies `dist/` to the repo root; leaves other apps alone
- `public/` — favicons, emblems, Donation Tracker tile icon, fonts, PWA icons, click sound
- `src/main.tsx` — mounts React and registers the service worker
- `src/App.tsx` — app shell, preference state, home/settings routing
- `src/apps.ts` — `SUITE_APPS`, `SUITE_VERSION`, `CANONICAL_SUITE_URL`
- `src/screens/HomeScreen.tsx` — launcher UI, tiles, copy/share, status dots
- `src/screens/SettingsScreen.tsx` — theme, language, sound, version line
- `src/styles.css` — Suite Home styles
- `src/lib/storage.ts` — `localStorage` load/save helpers
- `src/lib/i18n.ts` — English/Spanish strings and `t()`
- `src/lib/status.ts` — live URL checks and Suite Home presence
- `src/lib/share.ts` — copy and share helpers
- `src/lib/sounds.ts` — click sound
- `src/lib/publicUrl.ts` — relative public asset URLs
- `src/lib/types.ts` — shared TypeScript types
- `src/vite-env.d.ts` — Vite client types

## Features

- App tiles and versions: `src/apps.ts` (`SUITE_APPS`, `SUITE_VERSION`); rendered in `src/screens/HomeScreen.tsx`
- Coming Soon slots: `COMING_SOON_SLOTS` in `src/apps.ts`; rendered in `HomeScreen`
- Theme: `loadTheme` / `saveSuiteTheme` / `saveTheme` in `src/lib/storage.ts`; applied in `App.tsx`; toggled in `SettingsScreen.tsx`; early boot in `index.html`
- Language: `loadLang` / `saveLang` in `src/lib/storage.ts`; strings in `src/lib/i18n.ts`; toggled in `SettingsScreen.tsx`
- Sound: `loadSound` / `saveSound` in `src/lib/storage.ts`; `playClick` / `setSoundEnabled` in `src/lib/sounds.ts`; toggled in `SettingsScreen.tsx`
- Settings screen: `src/screens/SettingsScreen.tsx`; opened from `HomeScreen` via `App.tsx`
- Live status checks: `checkLiveUrl` and `suitePresence` in `src/lib/status.ts`; refreshed in `HomeScreen.refreshStatus`
- Share / copy link: `copyText`, `shareSuiteHome`, `suiteHomeUrl` in `src/lib/share.ts`; buttons in `HomeScreen`
- PWA service worker: `vite.config.ts` VitePWA/Workbox; registered in `src/main.tsx` with `registerSW({ immediate: true })`

## Shared data

- `npys_suite_theme` — Suite Home only (`"light"` or `"dark"`; defaults to `"dark"` when unset)
- `npys_theme` — shared with Donation Tracker; Suite Home writes it only when the user changes theme in Settings
- `npys_lang` — shared with Donation Tracker (`"en"` or `"es"`)
- `npys_sound` — shared with Donation Tracker (`"on"` or `"off"`)
- `npys_sheet_url` — Donation Tracker only; Suite Home does not read or write it
- `npys_local_donations` — Donation Tracker only; Suite Home does not read or write it
- Workbox `navigateFallbackDenylist` in `vite.config.ts` excludes `/donation-tracker` (and `/artistry-animate`) so those apps are not served Suite Home `index.html`

## How to publish

```bash
cd source/suite-home
npm install
npm run build:root
```

`build:root` rebuilds Suite Home and copies the static files to the repository root only. It does not write `donation-tracker/` or `artistry-animate/`.

- UI version format: `v1.XX`
- `package.json` / `package-lock.json` semver: `1.X.0` (UI `v1.04` = package `1.4.0`)
- Bump Suite Home one step per change
- Current version after this change: **v1.04** (`package.json` `1.4.0`)
- Donation Tracker tile on this change: **v1.06**

## Known quirks

- An old installed PWA or cached service worker can keep showing a stale Suite Home or tile version until the cache updates
- `donation-tracker/` and `source/donation-tracker/` belong to the Donation Tracker bot; do not edit them from Suite Home work
- `artistry-animate/` is live on Pages but is not listed on Suite Home
