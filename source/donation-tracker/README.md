# NPYS Donation Tracker

Installable progressive web app for North Palm Youth Symphony. Record donations, generate official PDF and Word receipt letters, copy the thank-you email, and sync gifts to Google Sheets.

## Features

- Home screen with the official NPYS logo, Donation Tracker, Folders, and Settings
- Pick donor from list on the Donation Tracker screen, loaded from the linked Google Sheet
- Official letter generator matching the NPYS receipt template, including Victor Fernandez’s handwritten signature
- Live email template with rich-text copy
- Google Sheets save/load through a Google Apps Script web app
- Light/Dark mode, English/Español, and sound toggle
- PWA install with the approved royal emblem icon

## Run locally

```bash
npm install
npm run dev
```

## Google Sheets

The app is preconfigured with the live Apps Script web app URL for **NPYS GROK BOT OFFICE ADMINISTRATOR** (tab: `Donation Tracker`), so Save and Folders work out of the box. You can still edit the URL in Settings and tap **Save & Test Connection**.

If you ever need to redeploy the script:

1. Use the Google Sheet named `NPYS GROK BOT OFFICE ADMINISTRATOR` with a tab named `Donation Tracker`.
2. Open Extensions → Apps Script and paste `google-apps-script/Code.gs`.
3. Deploy as a web app (Execute as: Me, Access: Anyone). If a web app is already deployed, use **Manage deployments → Edit → New version** so the same `/exec` URL keeps working.
4. Paste the `/exec` URL into Settings and tap **Save & Test Connection**.

The current script can update an existing donation row. Until that version is deployed, Save still adds new rows, and choosing **Update existing** will not write a duplicate.

## Build

```bash
npm run build
npm start
```

The production build uses relative asset paths (`base: "./"`), so `dist/` can be published in any folder, including a GitHub Pages subpath such as `donation-tracker/`.
