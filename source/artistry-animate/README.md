# Artistry Animate

Beginner-friendly storytime animation studio (v1.14). Make stick-figure cartoons with auto-keyframe motion, a tactile camera, talking mouths, run cycles, soundtrack recording, cartoon sound effects, folders, tablet-friendly editing, and optional Google Drive cloud save.

This app is **not** listed on NPYS Suite Home. Open it from its own folder URL.

## Run locally

```bash
npm install
npm run dev
```

## Build and publish into this repository

```bash
npm install
npm run build:publish
```

That writes the production files to `artistry-animate/` at the repository root. The build uses relative asset paths (`base: "./"`), so it works on GitHub Pages at:

`https://n-p-y-s.github.io/North-Palm-Youth-Symphony-Suite/artistry-animate/`

## Cloud save

Projects can sync to Google Drive under `Artistry Animate / <Project Name> /`. The Web client ID lives in `src/cloud-config.ts`. Setup notes are in `CLOUD_SETUP.md`. Privacy and Terms pages are published as `privacy.html` and `terms.html`.
