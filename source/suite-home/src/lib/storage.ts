import type { Lang, Theme } from "./types";

/** Suite Home keeps its own theme so Donation Tracker's npys_theme cannot force Light Mode. */
const KEYS = {
  suiteTheme: "npys_suite_theme",
  trackerTheme: "npys_theme",
  lang: "npys_lang",
  sound: "npys_sound",
} as const;

export function loadTheme(): Theme {
  return localStorage.getItem(KEYS.suiteTheme) === "light" ? "light" : "dark";
}

export function saveSuiteTheme(theme: Theme) {
  localStorage.setItem(KEYS.suiteTheme, theme);
}

export function saveTheme(theme: Theme) {
  saveSuiteTheme(theme);
  // Sync the explicit Suite Home choice forward to Donation Tracker.
  localStorage.setItem(KEYS.trackerTheme, theme);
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
