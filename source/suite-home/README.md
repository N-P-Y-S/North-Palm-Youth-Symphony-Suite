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

Suite Home reads and writes the same `localStorage` keys as Donation Tracker:

- `npys_theme` — `"light"` or `"dark"` (Suite Home defaults to `"dark"` when unset)
- `npys_lang` — `"en"` or `"es"`
- `npys_sound` — `"on"` or `"off"`
