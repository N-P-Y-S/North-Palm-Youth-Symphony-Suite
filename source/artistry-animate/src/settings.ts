export type ThemeName = "light" | "dark";
export type RotateModifier = "Shift" | "Control" | "Alt";

export interface ShortcutMap {
  playPause: string;
  undo: string;
  redo: string;
  rotateModifier: RotateModifier;
  prevKeyframe: string;
  nextKeyframe: string;
  timelineScrollModifier: RotateModifier;
  deleteClip: string;
  eraseKeyframe: string;
}

export const DEFAULT_SHORTCUTS: ShortcutMap = {
  playPause: "Space",
  undo: "z",
  redo: "y",
  rotateModifier: "Shift",
  prevKeyframe: "[",
  nextKeyframe: "]",
  timelineScrollModifier: "Shift",
  deleteClip: "Delete",
  eraseKeyframe: "Backspace",
};

const THEME_KEY = "artistry_animate_theme";
const SHORTCUT_KEY = "artistry_animate_shortcuts";
const SPLIT_KEY = "artistry_animate_split";

export function loadTheme(): ThemeName {
  try {
    const stored = localStorage.getItem(THEME_KEY);
    if (stored === "light" || stored === "dark") return stored;
    return "dark";
  } catch {
    return "dark";
  }
}

export function saveTheme(theme: ThemeName): void {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    /* ignore quota */
  }
  document.documentElement.dataset.theme = theme;
}

export function applyTheme(theme: ThemeName = loadTheme()): void {
  document.documentElement.dataset.theme = theme;
}

export function loadShortcuts(): ShortcutMap {
  try {
    const raw = localStorage.getItem(SHORTCUT_KEY);
    if (!raw) return { ...DEFAULT_SHORTCUTS };
    const parsed = JSON.parse(raw) as Partial<ShortcutMap>;
    return { ...DEFAULT_SHORTCUTS, ...parsed };
  } catch {
    return { ...DEFAULT_SHORTCUTS };
  }
}

export function saveShortcuts(shortcuts: ShortcutMap): void {
  try {
    localStorage.setItem(SHORTCUT_KEY, JSON.stringify(shortcuts));
  } catch {
    /* ignore quota */
  }
}

export function loadSplitHeight(): number {
  try {
    const value = Number(localStorage.getItem(SPLIT_KEY));
    if (Number.isFinite(value) && value >= 120 && value <= 640) return value;
  } catch {
    /* ignore */
  }
  return 0;
}

export function saveSplitHeight(height: number): void {
  try {
    localStorage.setItem(SPLIT_KEY, String(Math.round(height)));
  } catch {
    /* ignore */
  }
}

export function modifierHeld(event: { shiftKey: boolean; ctrlKey: boolean; altKey: boolean; metaKey: boolean }, modifier: RotateModifier): boolean {
  if (modifier === "Shift") return event.shiftKey;
  if (modifier === "Alt") return event.altKey;
  return event.ctrlKey || event.metaKey;
}

export function formatShortcut(key: string): string {
  if (key === " ") return "Space";
  if (key === "Space") return "Space";
  return key.length === 1 ? key.toUpperCase() : key;
}

export function eventMatchesKey(event: KeyboardEvent, key: string): boolean {
  if (key === "Space") return event.code === "Space" || event.key === " ";
  if (key === "Delete") return event.key === "Delete";
  if (key === "Backspace") return event.key === "Backspace";
  return event.key.toLowerCase() === key.toLowerCase();
}
