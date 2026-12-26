# Artistry Animate

Beginner-friendly storytime animation studio (v3.3). Make stick-figure cartoons with auto-keyframe motion, a tactile camera, talking mouths, soundtrack recording, cartoon sound effects, folders, tablet-friendly editing, and optional Google Drive cloud save.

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

Projects can sync to Google Drive under `Artistry Animate / <Project Name> /`. Paste a Web client ID into `src/cloud-config.ts` after following `CLOUD_SETUP.md`. Until then the app stays fully local and the Home Screen says “Cloud save is being set up”.
