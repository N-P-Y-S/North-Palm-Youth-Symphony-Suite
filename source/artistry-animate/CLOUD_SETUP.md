# Cloud save setup (Google Drive)

Artistry Animate saves each project to the signed-in person’s Google Drive in:

`Artistry Animate / <Project Name> /`

## Current Google Cloud app

- Project: `artistry-animate`
- OAuth Web client ID (public): `693411133589-af0dhqkrgnd4toup3rhnslh9km52018k.apps.googleusercontent.com`
- Scope: `https://www.googleapis.com/auth/drive.file` only
- Authorized JavaScript origins:
  - `https://n-p-y-s.github.io`
  - `http://localhost:5173`
  - `http://localhost:5175` (this app’s `npm run dev` port)

The client ID is already set in `source/artistry-animate/src/cloud-config.ts`.

Public policy pages (needed for Google to publish the OAuth app):

- Privacy: https://n-p-y-s.github.io/North-Palm-Youth-Symphony-Suite/artistry-animate/privacy.html
- Terms: https://n-p-y-s.github.io/North-Palm-Youth-Symphony-Suite/artistry-animate/terms.html

## If you ever need to recreate the client

1. Open [Google Cloud Console](https://console.cloud.google.com/) and select project `artistry-animate`.
2. Enable the **Google Drive API**.
3. OAuth consent screen: **External**, app name `Artistry Animate`, add the privacy and terms URLs above, scope `drive.file` only, then **Publish**.
4. Create an OAuth **Web application** client with the JavaScript origins listed above.
5. Paste the new client ID into `src/cloud-config.ts`, then:

```bash
cd source/artistry-animate
npm install
npm run build:publish
```

Commit the updated `artistry-animate/` folder so GitHub Pages picks it up.

Live app: https://n-p-y-s.github.io/North-Palm-Youth-Symphony-Suite/artistry-animate/
