import { useEffect, useState } from "react";
import HomeScreen from "./screens/HomeScreen";
import SettingsScreen from "./screens/SettingsScreen";
import { loadLang, loadSound, loadTheme, saveLang, saveSound, saveSuiteTheme, saveTheme } from "./lib/storage";
import { playClick, preloadSounds, setSoundEnabled } from "./lib/sounds";
import type { Lang, Screen, Theme } from "./lib/types";

export default function App() {
  const [theme, setTheme] = useState<Theme>(() => loadTheme());
  const [lang, setLang] = useState<Lang>(() => loadLang());
  const [sound, setSound] = useState<boolean>(() => loadSound());
  const [screen, setScreen] = useState<Screen>("home");
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute("content", theme === "dark" ? "#081525" : "#F7F4EC");
    saveSuiteTheme(theme);
  }, [theme]);

  useEffect(() => {
    document.documentElement.lang = lang;
    saveLang(lang);
  }, [lang]);

  useEffect(() => {
    setSoundEnabled(sound);
    saveSound(sound);
  }, [sound]);

  useEffect(() => {
    preloadSounds();
  }, []);

  useEffect(() => {
    const syncPrefs = () => {
      setTheme(loadTheme());
      setLang(loadLang());
      setSound(loadSound());
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") syncPrefs();
    };
    window.addEventListener("storage", syncPrefs);
    window.addEventListener("pageshow", syncPrefs);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("storage", syncPrefs);
      window.removeEventListener("pageshow", syncPrefs);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  const showToast = (message: string) => {
    setToast(message);
    window.setTimeout(() => setToast((current) => (current === message ? null : current)), 2200);
  };

  const click = () => playClick();

  return (
    <div className="app-shell">
      {screen === "home" ? (
        <HomeScreen
          lang={lang}
          theme={theme}
          onOpenSettings={() => {
            click();
            setScreen("settings");
          }}
          onAction={click}
          toast={showToast}
        />
      ) : (
        <SettingsScreen
          lang={lang}
          theme={theme}
          sound={sound}
          onBack={() => {
            click();
            setScreen("home");
          }}
          onTheme={(next) => {
            click();
            saveTheme(next);
            setTheme(next);
          }}
          onLang={(next) => {
            click();
            setLang(next);
          }}
          onSound={(next) => {
            click();
            setSound(next);
          }}
        />
      )}

      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}
