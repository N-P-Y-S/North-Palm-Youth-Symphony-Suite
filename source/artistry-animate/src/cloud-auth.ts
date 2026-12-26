import { DRIVE_FILE_SCOPE, GOOGLE_CLIENT_ID } from "./cloud-config";

const SIGNED_IN_KEY = "artistry_animate_cloud_signed_in";
const GIS_SRC = "https://accounts.google.com/gsi/client";

export interface CloudUser {
  email: string;
  name: string;
  picture: string;
}

interface TokenState {
  accessToken: string;
  expiresAt: number;
}

let tokenState: TokenState | null = null;
let tokenClient: GoogleTokenClient | null = null;
let gisLoading: Promise<void> | null = null;
let pendingAuth: {
  resolve: (token: string) => void;
  reject: (error: Error) => void;
} | null = null;

export function isCloudConfigured(): boolean {
  return GOOGLE_CLIENT_ID.trim().length > 0;
}

export function isCloudPreview(): boolean {
  try {
    return new URLSearchParams(window.location.search).get("cloudPreview") === "1";
  } catch {
    return false;
  }
}

export function getAccessToken(): string | null {
  if (!tokenState) return null;
  if (Date.now() >= tokenState.expiresAt - 30_000) return null;
  return tokenState.accessToken;
}

export function rememberSignedIn(signedIn: boolean): void {
  try {
    if (signedIn) sessionStorage.setItem(SIGNED_IN_KEY, "1");
    else sessionStorage.removeItem(SIGNED_IN_KEY);
  } catch {
    /* ignore */
  }
}

export function wasSignedInThisSession(): boolean {
  try {
    return sessionStorage.getItem(SIGNED_IN_KEY) === "1";
  } catch {
    return false;
  }
}

function loadGis(): Promise<void> {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  if (gisLoading) return gisLoading;
  gisLoading = new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${GIS_SRC}"]`);
    if (existing) {
      existing.addEventListener("load", () => resolve());
      existing.addEventListener("error", () => reject(new Error("Could not load Google sign-in")));
      return;
    }
    const script = document.createElement("script");
    script.src = GIS_SRC;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Could not load Google sign-in"));
    document.head.append(script);
  });
  return gisLoading;
}

function ensureClient(): GoogleTokenClient {
  if (tokenClient) return tokenClient;
  if (!window.google?.accounts?.oauth2) throw new Error("Google sign-in is not ready");
  tokenClient = window.google.accounts.oauth2.initTokenClient({
    client_id: GOOGLE_CLIENT_ID,
    scope: DRIVE_FILE_SCOPE,
    include_granted_scopes: false,
    callback: (response) => {
      const pending = pendingAuth;
      pendingAuth = null;
      if (!pending) return;
      if (response.error || !response.access_token) {
        pending.reject(new Error(response.error_description || response.error || "Google sign-in was cancelled"));
        return;
      }
      const expiresIn = Number(response.expires_in) || 3600;
      tokenState = { accessToken: response.access_token, expiresAt: Date.now() + expiresIn * 1000 };
      rememberSignedIn(true);
      pending.resolve(response.access_token);
    },
    error_callback: (error) => {
      const pending = pendingAuth;
      pendingAuth = null;
      pending?.reject(new Error(error.message || error.type || "Google sign-in failed"));
    },
  });
  return tokenClient;
}

export async function requestCloudToken(prompt: "" | "consent" | "select_account" = "select_account"): Promise<string> {
  if (!isCloudConfigured()) throw new Error("Cloud save is being set up");
  const existing = getAccessToken();
  if (existing && prompt === "") return existing;
  await loadGis();
  const client = ensureClient();
  return new Promise((resolve, reject) => {
    pendingAuth = { resolve, reject };
    try {
      client.requestAccessToken({ prompt });
    } catch (error) {
      pendingAuth = null;
      reject(error instanceof Error ? error : new Error("Google sign-in failed"));
    }
  });
}

export function clearCloudToken(): void {
  tokenState = null;
}

export async function ensureCloudToken(forceRefresh = false): Promise<string> {
  if (forceRefresh) tokenState = null;
  const existing = getAccessToken();
  if (existing) return existing;
  return requestCloudToken("");
}

export async function fetchCloudUser(token: string, fetcher: typeof fetch = fetch): Promise<CloudUser> {
  const response = await fetcher("https://www.googleapis.com/drive/v3/about?fields=user(displayName,emailAddress,photoLink)", {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok) {
    return { email: "Google account", name: "Google account", picture: "" };
  }
  const data = (await response.json()) as {
    user?: { displayName?: string; emailAddress?: string; photoLink?: string };
  };
  return {
    email: data.user?.emailAddress || "Google account",
    name: data.user?.displayName || data.user?.emailAddress || "Google account",
    picture: data.user?.photoLink || "",
  };
}

export function signOutCloud(): void {
  const token = tokenState?.accessToken;
  tokenState = null;
  rememberSignedIn(false);
  if (token && window.google?.accounts?.oauth2) {
    try {
      window.google.accounts.oauth2.revoke(token);
    } catch {
      /* ignore */
    }
  }
}

export function setCloudTokenForTests(token: string | null, expiresInSec = 3600): void {
  tokenState = token ? { accessToken: token, expiresAt: Date.now() + expiresInSec * 1000 } : null;
}
