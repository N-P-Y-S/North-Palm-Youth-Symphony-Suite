# North Palm Youth Symphony — App Suite

Static hosting repository for North Palm Youth Symphony apps.

## Layout

| Path | Purpose |
| --- | --- |
| `index.html` | NPYS Suite Home launcher (PWA) |
| `donation-tracker/` | Live static production build of the NPYS Donation Tracker |
| `source/suite-home/` | Editable source code for Suite Home |
| `source/donation-tracker/` | Editable source code for the Donation Tracker |
| `.nojekyll` | Tells GitHub Pages to serve every file as-is, including paths that Jekyll would otherwise skip |

The production apps use relative asset paths (`./…`), so they can be published from this repository even if the GitHub username or repository name changes.

## GitHub Pages

GitHub Pages serves the `main` branch from the repository root (`/`).

- Suite Home: `https://n-p-y-s.github.io/North-Palm-Youth-Symphony-Suite/`
- Donation Tracker: `https://n-p-y-s.github.io/North-Palm-Youth-Symphony-Suite/donation-tracker/`

Pages should stay set to **Deploy from a branch**, **Branch** `main`, folder `/ (root)`.

## Local preview

From the repository root:

```bash
python3 -m http.server 8080
```

Then open `http://localhost:8080/` for Suite Home and `http://localhost:8080/donation-tracker/` for the tracker.

## Rebuilding Suite Home

```bash
cd source/suite-home
npm install
npm run build:root
```

`build:root` writes the production files to the repository root and leaves `donation-tracker/`, `source/`, `.nojekyll`, and this README in place.

## Rebuilding the Donation Tracker

```bash
cd source/donation-tracker
npm install
npm run build
```

Copy the contents of `source/donation-tracker/dist/` into `donation-tracker/` at the repository root, then commit the updated static files.
