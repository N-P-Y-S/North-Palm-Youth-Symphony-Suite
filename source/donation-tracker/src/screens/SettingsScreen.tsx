import { useState } from "react";
import { t } from "../lib/i18n";
import { EXPECTED_TAB_NAME, testSheetConnection } from "../lib/sheets";
import type { Lang, Theme } from "../lib/types";
import APPS_SCRIPT from "../../google-apps-script/Code.gs?raw";

interface Props {
  lang: Lang;
  theme: Theme;
  sound: boolean;
  sheetUrl: string;
  onBack: () => void;
  onTheme: (theme: Theme) => void;
  onLang: (lang: Lang) => void;
  onSound: (on: boolean) => void;
  onSheetUrl: (url: string) => void;
  toast: (message: string) => void;
}

export default function SettingsScreen({
  lang,
  theme,
  sound,
  sheetUrl,
  onBack,
  onTheme,
  onLang,
  onSound,
  onSheetUrl,
  toast,
}: Props) {
  const [draftUrl, setDraftUrl] = useState(sheetUrl);
  const [testing, setTesting] = useState(false);

  const saveAndTest = async () => {
    const url = draftUrl.trim();
    onSheetUrl(url);
    if (!url) {
      toast(t(lang, "connectionFail"));
      return;
    }
    setTesting(true);
    try {
      const result = await testSheetConnection(url);
      if (result.ok) {
        const title = result.sheetTitle || t(lang, "sheetExpected");
        const tab = result.tabName || EXPECTED_TAB_NAME;
        toast(`${t(lang, "connectionOk")} ${title} (${t(lang, "connectedTab")}: ${tab}).`);
      } else {
        toast(t(lang, "connectionFail"));
      }
    } catch {
      toast(t(lang, "connectionFail"));
    } finally {
      setTesting(false);
    }
  };

  return (
    <>
      <div className="screen-head">
        <button className="ghost-btn" type="button" onClick={onBack}>
          ← {t(lang, "back")}
        </button>
        <h2 className="screen-title">{t(lang, "settings")}</h2>
      </div>

      <div className="stack">
        <section className="card">
          <h2>{t(lang, "appearance")}</h2>
          <div className="choice-row">
            <button
              type="button"
              className={`choice ${theme === "light" ? "active" : ""}`}
              data-testid="theme-light"
              onClick={() => onTheme("light")}
            >
              {t(lang, "lightMode")}
            </button>
            <button
              type="button"
              className={`choice ${theme === "dark" ? "active" : ""}`}
              data-testid="theme-dark"
              onClick={() => onTheme("dark")}
            >
              {t(lang, "darkMode")}
            </button>
          </div>
        </section>

        <section className="card">
          <h2>{t(lang, "language")}</h2>
          <div className="choice-row">
            <button
              type="button"
              className={`choice ${lang === "en" ? "active" : ""}`}
              data-testid="lang-en"
              onClick={() => onLang("en")}
            >
              {t(lang, "english")}
            </button>
            <button
              type="button"
              className={`choice ${lang === "es" ? "active" : ""}`}
              data-testid="lang-es"
              onClick={() => onLang("es")}
            >
              {t(lang, "spanish")}
            </button>
          </div>
          <p className="note" style={{ marginTop: 12 }}>
            {t(lang, "officialEnglishNote")}
          </p>
        </section>

        <section className="card">
          <h2>{t(lang, "sound")}</h2>
          <div className="choice-row">
            <button
              type="button"
              className={`choice ${sound ? "active" : ""}`}
              data-testid="sound-on"
              onClick={() => onSound(true)}
            >
              {t(lang, "soundOn")}
            </button>
            <button
              type="button"
              className={`choice ${!sound ? "active" : ""}`}
              data-testid="sound-off"
              onClick={() => onSound(false)}
            >
              {t(lang, "soundOff")}
            </button>
          </div>
        </section>

        <section className="card">
          <h2>{t(lang, "sheetSync")}</h2>
          <div className="field">
            <label htmlFor="sheetUrl">{t(lang, "sheetSync")}</label>
            <input
              id="sheetUrl"
              data-testid="sheet-url"
              value={draftUrl}
              placeholder={t(lang, "sheetPlaceholder")}
              onChange={(e) => setDraftUrl(e.target.value)}
            />
          </div>
          <p className="note">{t(lang, "sheetExpected")}</p>
          <button
            className="primary-btn"
            type="button"
            data-testid="save-test-sheet"
            disabled={testing}
            onClick={() => void saveAndTest()}
          >
            {testing ? t(lang, "testing") : t(lang, "saveAndTest")}
          </button>
        </section>

        <section className="card">
          <h2>{t(lang, "setupTitle")}</h2>
          <p className="note">{t(lang, "setupBody")}</p>
          <textarea className="script-box" readOnly value={APPS_SCRIPT} />
          <button
            className="secondary-btn"
            type="button"
            style={{ marginTop: 10 }}
            onClick={() => {
              void navigator.clipboard.writeText(APPS_SCRIPT).then(() => toast(t(lang, "copied")));
            }}
          >
            {t(lang, "copyScript")}
          </button>
        </section>

        <p className="version" data-testid="version">
          {t(lang, "version")} v1.03
        </p>
      </div>
    </>
  );
}
