# Artistry Animate bot map

Storytime animation studio for Victor and the North Palm Youth Symphony. Users draw characters, place them on a timeline, record or import sound, lip-sync mouths, and export a video or a project backup.

## Where it lives

- Repo: `https://github.com/N-P-Y-S/North-Palm-Youth-Symphony-Suite`
- Live: `https://n-p-y-s.github.io/North-Palm-Youth-Symphony-Suite/artistry-animate/`
- Source: `source/artistry-animate/`
- Published static build: `artistry-animate/`
- Not listed on Suite Home

## Folders and files

- `BOT-MAP.md` — this map
- `README.md` — local notes
- `CLOUD_SETUP.md` — Google Drive OAuth setup
- `package.json` / `package-lock.json` — scripts and package version
- `index.html` — app shell, home, editor, studio, dialogs
- `privacy.html` / `terms.html` — legal pages
- `vite.config.ts` — Vite build; serves `sounds/`
- `scripts/publish.mjs` — copies `dist/` into `artistry-animate/`
- `sounds/` — built-in CC0 sound files
- `public/` — favicon and static assets
- `src/main.ts` — boots the app
- `src/app.ts` — editor controller, panels, timeline gestures, recording, export buttons
- `src/types.ts` — project types and `APP_VERSION`
- `src/project.ts` — empty/sample projects, tracks, clips
- `src/migrate.ts` — loads older project files into the current shape
- `src/render.ts` — stage and image drawing, audio gain helper
- `src/export.ts` — frame export and video export
- `src/audio.ts` — decode, meters, waveforms, mic
- `src/drawing.ts` — Drawing Studio canvas
- `src/keyframes.ts` — transform and camera keyframes
- `src/volume.ts` — audio volume keyframes
- `src/clip-trim.ts` — clip edge trim
- `src/timeline-drag.ts` — zoom-scaled drag math and track compatibility
- `src/timeline-nav.ts` — keyframe jump stops
- `src/item-actions.ts` — clip context-menu actions
- `src/lipsync.ts` / `src/talks-with.ts` — mouth timing and which soundtrack a character follows
- `src/run.ts` / `src/run-mouth.ts` — run cycle
- `src/mouth-layout.ts` / `src/mouth-cover.ts` — mouth placement and cover
- `src/drawing` helpers: `wiggle.ts`, `color-wheel.ts`, `background-remove.ts`
- `src/sound-library.ts` — built-in sound catalog
- `src/sticker-library.ts` / `sticker-search.ts` / `sticker-catalog.ts` / `sticker-media.ts` — stickers
- `src/library-folders.ts` — drawing library folders
- `src/db.ts` — IndexedDB
- `src/settings.ts` — theme, shortcuts, timeline split
- `src/history.ts` — undo stack
- `src/cloud-*.ts` — Google Drive save
- `src/styles.css` — app styles
- `tests/` — unit tests

## Features

- Home, projects, folders: `app.ts` `renderHome`, `db.ts`
- Drawing Studio: `drawing.ts` `DrawingPad`; opened from `app.ts` `openStudio`. A pasted image stays selectable until it is flattened: tap it to bring back the move and resize handles, including while Move is on. Dragging empty canvas still pans in Move. Resize from the corner handle. Hold Shift or Ctrl to keep the aspect ratio, or tap the Lock shape padlock on the selection.
- Library, photos, stickers, sounds, soundtrack tabs: `app.ts` `renderLibrary`, `renderStickers`, `renderSfx`, `renderSoundtrack`
- Voice recording: `app.ts` `bindSoundtrack`
- Timeline draw and drag: `app.ts` `renderTimeline`, pointer handlers. Volume dots win over trim handles, and a frame-0 dot is inset so it can be grabbed. Zoom shows about 5 seconds fully in and about 50 seconds fully out.
- Playback: `app.ts` `play`, `startLiveAudio`, `stepFrame`. Left and Right arrows and the frame buttons beside Play move one frame.
- Lip sync: `lipsync.ts`, `talks-with.ts`
- Export video/frame/backup: `export.ts`; buttons in `app.ts`
- Cloud save: `cloud-ui.ts`, `cloud-sync.ts`, `cloud-drive.ts`

## Shared data

IndexedDB database `artistry-animate`:

- `projects` — saved projects
- `folders` — home folders
- `meta` — current project id
- `cloud` — Drive sync state
- `sounds` — custom sound library on this device
- `stickers` — imported sticker library on this device

`localStorage`:

- `artistry_animate_theme`
- `artistry_animate_shortcuts`
- `artistry_animate_split`
- `artistry_animate_recent_colors`
- `artistry_animate_sticker_catalog_v2`
- `artistry_animate_device`

Google Drive folder: `Artistry Animate`, with `project.json`, `thumbnail.png`, and `assets/`. Scope is `drive.file`.

These stores belong to Artistry Animate only. Do not reuse Donation Tracker or Suite Home keys.

## How to publish

```bash
cd source/artistry-animate
npm test
npm run build:publish
```

`build:publish` writes `artistry-animate/`. Never edit the repository root `index.html`.

- Displayed version: `APP_VERSION` in `src/types.ts`
- Bump by one on every published update (`v1.14`, `v1.15`, ...). Stay below 2.0 until Victor says otherwise.
- `package.json` version follows the same number (`1.15.0` for `v1.15`)
- Project files keep schema `version: 3`. That is not the app version.

## Known quirks

- GitHub Pages can keep an old cached build until the new hashed assets load
- Project schema `version: 3` must stay 3 when only the app version changes
- Lip sync follows Soundtrack (`voice`) rows only
- Gold buttons are for major saves
- Run controls are light green; mouth controls are light blue
