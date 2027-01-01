# Donation Tracker bot map

Donation Tracker records gifts for North Palm Youth Symphony. NPYS staff Victor Fernandez and Heather Fernandez use it to save donor details, generate official receipt letters, copy the thank-you email, and keep donations in the shared Google Sheet.

## Where it lives

- Repo: `https://github.com/N-P-Y-S/North-Palm-Youth-Symphony-Suite`
- Live: `https://n-p-y-s.github.io/North-Palm-Youth-Symphony-Suite/donation-tracker/`
- Source: `source/donation-tracker/`
- Published static build: `donation-tracker/`
- Apps Script: `source/donation-tracker/google-apps-script/Code.gs`

## Folders and files

- `BOT-MAP.md` — this map
- `README.md` — local develop, Sheets setup, and rebuild notes
- `package.json` / `package-lock.json` — npm package metadata and scripts
- `index.html` — Vite HTML shell
- `vite.config.ts` — Vite + PWA/Workbox config (`base: "./"`)
- `tsconfig.json` — TypeScript config
- `.gitignore` — ignores `node_modules`, `dist`, and local caches
- `server.js` — local static server for `dist/`
- `google-apps-script/Code.gs` — Apps Script web app bound to the Donation Tracker tab
- `public/` — favicons, logos, signature, fonts, PWA icons, sounds
- `src/main.tsx` — mounts React and registers the service worker
- `src/App.tsx` — app shell, preference state, screen routing
- `src/styles.css` — Donation Tracker styles
- `src/screens/HomeScreen.tsx` — home tiles and Back to Suite Home
- `src/screens/TrackerScreen.tsx` — donor form, letters, email template, save flow
- `src/screens/PickDonorCard.tsx` — donor list, search, and past gifts
- `src/screens/FoldersScreen.tsx` — saved donations list and detail
- `src/screens/SettingsScreen.tsx` — theme, language, sound, sheet URL, version
- `src/lib/types.ts` — form, record, and screen types
- `src/lib/i18n.ts` — English/Spanish strings and `t()`
- `src/lib/storage.ts` — `localStorage` helpers and default sheet URL
- `src/lib/sheets.ts` — sheet fetch/save/update and record mapping
- `src/lib/donors.ts` — donor grouping and search
- `src/lib/format.ts` — dates and amounts
- `src/lib/letterText.ts` — official letter copy and asset loaders
- `src/lib/pdfLetter.ts` — PDF letter
- `src/lib/docxLetter.ts` — Word letter
- `src/lib/email.ts` — thank-you email subject, body, and copy
- `src/lib/files.ts` — download and share helpers
- `src/lib/sounds.ts` — click and save sounds
- `src/lib/publicUrl.ts` — relative public asset URLs
- `src/vite-env.d.ts` — Vite client types
- `scripts/` — local Playwright checks (gitignored)

## Features

- Home: `src/screens/HomeScreen.tsx`; routing in `src/App.tsx`
- Donor Information (Phone 1 / Phone 2, Email 1 / Email 2): `TrackerScreen.tsx`; labels in `src/lib/i18n.ts`
- Pick donor from list: `PickDonorCard.tsx`; grouping in `groupDonors` (`src/lib/donors.ts`); fill form in `TrackerScreen.pickDonor`
- Folders list and detail: `FoldersScreen.tsx`; load into tracker in `App.tsx` `onLoadDonation`
- Save new / update existing: `TrackerScreen.save`, `saveNew`, `saveUpdate`; payloads in `src/lib/sheets.ts`
- Official PDF/Word letters: `generatePdfLetter` / `generateDocxLetter`; letters do not print phone or email
- Email template: `emailPlain` / `emailHtml` in `src/lib/email.ts`; uses donor name and amount only
- Settings and sheet connection: `SettingsScreen.tsx`; `testSheetConnection` in `src/lib/sheets.ts`
- Theme, language, sound: `src/lib/storage.ts`; applied in `App.tsx`
- PWA service worker: `vite.config.ts` VitePWA/Workbox; registered in `src/main.tsx`

## Shared data

Google Sheet **NPYS GROK BOT OFFICE ADMINISTRATOR**, tab **Donation Tracker**, Apps Script web app.

This app owns:

- Donation Tracker tab rows (Timestamp, Date, Donor Name, Address, Phone 1 / Phone, Phone 2, Email 1 / Email, Email 2, Amount, Payment Type, Description)
- `google-apps-script/Code.gs` for that tab
- `npys_sheet_url` and `npys_local_donations` in `localStorage`
- Shared suite keys it reads and writes: `npys_theme`, `npys_lang`, `npys_sound`

Suite Home does not write donation rows. Other suite apps do not use this tab.

`Code.gs` maps columns by header name. Current headers (`Phone`, `Email`) are treated as Phone 1 / Email 1. Target headers add `Phone 2` and `Email 2`. GET still returns `tabName` and `supportsUpdate: true`. Updates still match one row by timestamp, donor name, date, and amount.

## How to publish

```bash
cd source/donation-tracker
npm install
npm run build
```

Copy `dist/` into `donation-tracker/` at the repo root. Hashed asset names in `index.html` and `sw.js` change with each build.

- UI version format: `v1.XX`
- `package.json` version: `1.06` for UI `v1.06`
- Settings version line: `src/screens/SettingsScreen.tsx`
- Current version after this change: **v1.06**

After publishing the app, paste the new `Code.gs` into Apps Script and deploy a new web app version so the same `/exec` URL keeps working. Add `Phone 2` and `Email 2` columns on the live sheet when ready; until then the script still writes Phone 1 and Email 1.

## Known quirks

- An old installed PWA or cached service worker can keep showing a stale Donation Tracker until the cache updates
- Suite Home still lists Donation Tracker as v1.05 until Suite Home is updated separately
- The live sheet is restructured by the owner; this app does not rewrite existing sheet rows
- Until the new script is deployed, Phone 2 and Email 2 stay in the app and local backups; the old script ignores those fields
- Official letters and the email template stay in Victor’s original English
- `source/suite-home/` and the repository root belong to Suite Home; do not edit them from Donation Tracker work
