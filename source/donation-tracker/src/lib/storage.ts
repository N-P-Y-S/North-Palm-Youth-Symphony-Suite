import { normalizeDonationRecord } from "./sheets";
import type { DonationRecord, Lang, Theme } from "./types";

const KEYS = {
  theme: "npys_theme",
  lang: "npys_lang",
  sound: "npys_sound",
  sheetUrl: "npys_sheet_url",
  local: "npys_local_donations",
} as const;

export const DEFAULT_SHEET_URL =
  "https://script.google.com/macros/s/AKfycbyG0FsCpcL7PjJuAiO9muLNh35RBuX3_SY1jd5mpOJ3LiyxoZa-8xp_hFJEyVMFjSTaUw/exec";

export function loadTheme(): Theme {
  return localStorage.getItem(KEYS.theme) === "dark" ? "dark" : "light";
}

export function saveTheme(theme: Theme) {
  localStorage.setItem(KEYS.theme, theme);
}

export function loadLang(): Lang {
  return localStorage.getItem(KEYS.lang) === "es" ? "es" : "en";
}

export function saveLang(lang: Lang) {
  localStorage.setItem(KEYS.lang, lang);
}

export function loadSound(): boolean {
  const v = localStorage.getItem(KEYS.sound);
  return v !== "off";
}

export function saveSound(on: boolean) {
  localStorage.setItem(KEYS.sound, on ? "on" : "off");
}

export function loadSheetUrl(): string {
  const stored = localStorage.getItem(KEYS.sheetUrl);
  if (stored && stored.trim()) return stored.trim();
  return DEFAULT_SHEET_URL;
}

export function saveSheetUrl(url: string) {
  localStorage.setItem(KEYS.sheetUrl, url.trim());
}

export function loadLocalDonations(): DonationRecord[] {
  try {
    const raw = localStorage.getItem(KEYS.local);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as DonationRecord[];
    return Array.isArray(parsed) ? parsed.map((record) => normalizeDonationRecord(record)) : [];
  } catch {
    return [];
  }
}

export function saveLocalDonation(record: DonationRecord) {
  const existing = loadLocalDonations().filter((d) => d.id !== record.id);
  existing.unshift({ ...record, local: true });
  localStorage.setItem(KEYS.local, JSON.stringify(existing));
}

export function updateLocalDonation(timestamp: string, record: DonationRecord) {
  const wanted = timestamp.trim();
  const current = loadLocalDonations();
  let found = false;
  const next = current.map((d) => {
    if (!found && wanted && String(d.timestamp || "").trim() === wanted) {
      found = true;
      return { ...record, id: d.id, timestamp: d.timestamp, local: true };
    }
    return d;
  });
  if (!found) next.unshift({ ...record, local: true });
  localStorage.setItem(KEYS.local, JSON.stringify(next));
}
