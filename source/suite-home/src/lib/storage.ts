import type { Lang, Theme } from "./types";

/** Shared with Donation Tracker — keep keys and stored values identical. */
const KEYS = {
  theme: "npys_theme",
  lang: "npys_lang",
  sound: "npys_sound",
} as const;

export function loadTheme(): Theme {
  const stored = localStorage.getItem(KEYS.theme);
  if (stored === "light") return "light";
  if (stored === "dark") return "dark";
  // First-time Suite Home visitors see the approved dark navy/gold mockup.
  return "dark";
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
  return localStorage.getItem(KEYS.sound) !== "off";
}

export function saveSound(on: boolean) {
  localStorage.setItem(KEYS.sound, on ? "on" : "off");
}
