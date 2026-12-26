/**
 * Google Drive cloud save settings.
 *
 * Paste the OAuth Web client ID from Google Cloud Console between the quotes.
 * Leave it empty to keep Artistry Animate fully local — the Home Screen will
 * say “Cloud save is being set up” and nothing else changes.
 *
 * Setup steps: see CLOUD_SETUP.md in this folder.
 */
export const GOOGLE_CLIENT_ID = "693411133589-af0dhqkrgnd4toup3rhnslh9km52018k.apps.googleusercontent.com";

/** Non-sensitive: the app only sees files it created. */
export const DRIVE_FILE_SCOPE = "https://www.googleapis.com/auth/drive.file";

export const DRIVE_ROOT_FOLDER_NAME = "Artistry Animate";
export const CLOUD_AUTOSAVE_MS = 20_000;
export const CLOUD_PROJECT_FILE = "project.json";
export const CLOUD_THUMB_FILE = "thumbnail.png";
export const CLOUD_ASSETS_FOLDER = "assets";
export const CLOUD_FORMAT = "artistry-animate-cloud";
