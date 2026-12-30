import { useEffect, useMemo, useState } from "react";
import FoldersScreen from "./screens/FoldersScreen";
import HomeScreen from "./screens/HomeScreen";
import SettingsScreen from "./screens/SettingsScreen";
import TrackerScreen from "./screens/TrackerScreen";
import { t } from "./lib/i18n";
import {
  loadLang,
  loadSheetUrl,
  loadSound,
  loadTheme,
  saveLang,
  saveSheetUrl,
  saveSound,
  saveTheme,
} from "./lib/storage";
import { playClick, preloadSounds, setSoundEnabled } from "./lib/sounds";
import { recordToSavedRef } from "./lib/sheets";
import type { DonationForm, Lang, PaymentType, SavedDonationRef, Screen, Theme } from "./lib/types";
import { EMPTY_FORM, PAYMENT_TYPES } from "./lib/types";
import { toISODate } from "./lib/format";

export interface ToastItem {
  id: number;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}

export default function App() {
  const [theme, setTheme] = useState<Theme>(() => loadTheme());
  const [lang, setLang] = useState<Lang>(() => loadLang());
  const [sound, setSound] = useState<boolean>(() => loadSound());
  const [sheetUrl, setSheetUrl] = useState<string>(() => loadSheetUrl());
  const [screen, setScreen] = useState<Screen>("home");
  const [form, setForm] = useState<DonationForm>(() => EMPTY_FORM());
  const [editing, setEditing] = useState<SavedDonationRef | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    saveTheme(theme);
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

  const toast = (message: string, actionLabel?: string, onAction?: () => void) => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, message, actionLabel, onAction }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 5200);
  };

  const go = (next: Screen) => setScreen(next);

  const shared = useMemo(
    () => ({ theme, lang, sound, sheetUrl, form, setForm, toast, go }),
    [theme, lang, sound, sheetUrl, form],
  );

  return (
    <div className="app-shell">
      {screen === "home" && (
        <HomeScreen
          lang={lang}
          onOpen={(next) => {
            playClick();
            go(next);
          }}
        />
      )}
      {screen === "tracker" && (
        <TrackerScreen
          {...shared}
          editing={editing}
          setEditing={setEditing}
          onBack={() => go("home")}
          onNeedSettings={() => go("settings")}
        />
      )}
      {screen === "folders" && (
        <FoldersScreen
          lang={lang}
          sheetUrl={sheetUrl}
          onBack={() => go("home")}
          onOpenSettings={() => go("settings")}
          onLoadDonation={(record) => {
            const payment = PAYMENT_TYPES.includes(record.paymentType as PaymentType)
              ? (record.paymentType as PaymentType)
              : "Other";
            setForm({
              donorName: record.donorName,
              address: record.address,
              phone: record.phone,
              email: record.email,
              date: toISODate(record.date) || record.date,
              amount: record.amount,
              paymentType: payment,
              description: record.description,
            });
            setEditing(recordToSavedRef(record));
            go("tracker");
            toast(t(lang, "loadedDonation"));
          }}
          toast={toast}
        />
      )}
      {screen === "settings" && (
        <SettingsScreen
          lang={lang}
          theme={theme}
          sound={sound}
          sheetUrl={sheetUrl}
          onBack={() => go("home")}
          onTheme={setTheme}
          onLang={setLang}
          onSound={setSound}
          onSheetUrl={(url) => {
            setSheetUrl(url);
            saveSheetUrl(url);
          }}
          toast={toast}
        />
      )}

      <div className="toast-stack" aria-live="polite">
        {toasts.map((item) => (
          <div className="toast" key={item.id}>
            <span>{item.message}</span>
            {item.actionLabel && item.onAction && (
              <button
                type="button"
                onClick={() => {
                  item.onAction?.();
                  setToasts((prev) => prev.filter((toastItem) => toastItem.id !== item.id));
                }}
              >
                {item.actionLabel}
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
