# North Palm Youth Symphony — App Suite

Static hosting repository for North Palm Youth Symphony apps.

## Layout

| Path | Purpose |
| --- | --- |
| `index.html` | Landing page for the app suite |
| `donation-tracker/` | Live static production build of the NPYS Donation Tracker |
| `source/donation-tracker/` | Editable source code for the Donation Tracker |
| `.nojekyll` | Tells GitHub Pages to serve every file as-is, including paths that Jekyll would otherwise skip |

The production app uses relative asset paths (`./…`), so it can be published from this subfolder even if the GitHub username or repository name changes.

## GitHub Pages

GitHub Pages serves the `main` branch from the repository root (`/`).

After Pages is enabled:

- Suite home: `/`
- Donation Tracker: `/donation-tracker/`

Enable Pages in the repository settings: **Settings → Pages → Build and deployment**. Set **Source** to **Deploy from a branch**, **Branch** to `main`, and the folder to `/ (root)`.

## Local preview

From the repository root:

```bash
python3 -m http.server 8080
```

Then open `http://localhost:8080/` for the landing page and `http://localhost:8080/donation-tracker/` for the tracker.

## Rebuilding the Donation Tracker

```bash
cd source/donation-tracker
npm install
npm run build
```

Copy the contents of `source/donation-tracker/dist/` into `donation-tracker/` at the repository root, then commit the updated static files.
