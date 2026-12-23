# NPYS Suite Home

Editable source for the North Palm Youth Symphony suite launcher.

## Develop

```bash
npm install
npm run dev
```

## Rebuild the GitHub Pages files

From this folder:

```bash
npm install
npm run build:root
```

That builds the PWA and copies the static files to the repository root (`index.html`, `assets/`, `icons/`, `manifest.webmanifest`, `sw.js`, and related assets). It never writes into `donation-tracker/` or deletes `source/`, `.nojekyll`, or `README.md`.

## Shared preferences

Suite Home keeps its own theme key so Donation Tracker's saved Light Mode cannot override the launcher:

- `npys_suite_theme` — `"light"` or `"dark"` (defaults to `"dark"` when unset)
- `npys_theme` — written only when the user explicitly changes theme in Suite Home Settings, so the choice can sync forward to Donation Tracker
- `npys_lang` — `"en"` or `"es"` (shared with Donation Tracker)
- `npys_sound` — `"on"` or `"off"` (shared with Donation Tracker)
