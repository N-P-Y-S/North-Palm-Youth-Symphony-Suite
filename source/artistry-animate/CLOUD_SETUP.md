# Cloud save setup (Google Drive)

Artistry Animate can save each project to the signed-in person’s Google Drive in:

`Artistry Animate / <Project Name> /`

This is optional. Until a client ID is pasted in, the app still works fully on the device.

## 1. Create a Google Cloud project

1. Open [Google Cloud Console](https://console.cloud.google.com/).
2. Create a project (for example `Artistry Animate`).
3. Enable the **Google Drive API** for that project.

## 2. OAuth consent screen

1. Open **APIs & Services → OAuth consent screen**.
2. User type: **External**.
3. App name: `Artistry Animate`.
4. Add the scope `https://www.googleapis.com/auth/drive.file` only.
5. Set publishing status to **Published** (In production).  
   `drive.file` is a non-sensitive scope, so Google verification is not required for this use.

## 3. Web client ID

1. Open **APIs & Services → Credentials → Create credentials → OAuth client ID**.
2. Application type: **Web application**.
3. Authorized JavaScript origins:
   - `https://n-p-y-s.github.io`
   - `http://localhost:5173`
   - `http://localhost:5175` (this app’s `npm run dev` port)
4. Copy the client ID (it looks like `123456789-abc.apps.googleusercontent.com`).

## 4. Paste the client ID

Open `source/artistry-animate/src/cloud-config.ts` and set:

```ts
export const GOOGLE_CLIENT_ID = "YOUR_CLIENT_ID.apps.googleusercontent.com";
```

Then rebuild and publish:

```bash
cd source/artistry-animate
npm install
npm run build:publish
```

Commit the updated `artistry-animate/` folder so GitHub Pages picks it up.

Live app: https://n-p-y-s.github.io/North-Palm-Youth-Symphony-Suite/artistry-animate/
