# North Palm Youth Symphony — App Suite

Static hosting repository for North Palm Youth Symphony apps.

## Layout

| Path | Purpose |
| --- | --- |
| `index.html` | NPYS Suite Home launcher (PWA) |
| `donation-tracker/` | Live static production build of the NPYS Donation Tracker |
| `artistry-animate/` | Live static production build of Artistry Animate (not listed on Suite Home) |
| `source/suite-home/` | Editable source code for Suite Home |
| `source/donation-tracker/` | Editable source code for the Donation Tracker |
| `source/artistry-animate/` | Editable source code for Artistry Animate |
| `.nojekyll` | Tells GitHub Pages to serve every file as-is, including paths that Jekyll would otherwise skip |

The production apps use relative asset paths (`./…`), so they can be published from this repository even if the GitHub username or repository name changes.

## GitHub Pages

GitHub Pages serves the `main` branch from the repository root (`/`).

- Suite Home: `https://n-p-y-s.github.io/North-Palm-Youth-Symphony-Suite/`
- Donation Tracker: `https://n-p-y-s.github.io/North-Palm-Youth-Symphony-Suite/donation-tracker/`
- Artistry Animate: `https://n-p-y-s.github.io/North-Palm-Youth-Symphony-Suite/artistry-animate/` (direct URL only; not linked from Suite Home)

Pages should stay set to **Deploy from a branch**, **Branch** `main`, folder `/ (root)`.

## Local preview

From the repository root:

```bash
python3 -m http.server 8080
```

Then open `http://localhost:8080/` for Suite Home, `http://localhost:8080/donation-tracker/` for the tracker, and `http://localhost:8080/artistry-animate/` for Artistry Animate.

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

## Rebuilding Artistry Animate

```bash
cd source/artistry-animate
npm install
npm run build:publish
```

`build:publish` writes the production files to `artistry-animate/` at the repository root. Artistry Animate stays off Suite Home and is opened only from its folder URL.
