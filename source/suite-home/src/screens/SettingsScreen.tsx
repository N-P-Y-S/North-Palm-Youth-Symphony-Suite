import { t } from "../lib/i18n";
import { SUITE_VERSION } from "../apps";
import type { Lang, Theme } from "../lib/types";

interface Props {
  lang: Lang;
  theme: Theme;
  sound: boolean;
  onBack: () => void;
  onTheme: (theme: Theme) => void;
  onLang: (lang: Lang) => void;
  onSound: (on: boolean) => void;
}

export default function SettingsScreen({
  lang,
  theme,
  sound,
  onBack,
  onTheme,
  onLang,
  onSound,
}: Props) {
  return (
    <div className="settings">
      <div className="screen-head">
        <button className="ghost-btn" type="button" data-testid="settings-back" onClick={onBack}>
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

        <p className="version" data-testid="version">
          {t(lang, "version")} {SUITE_VERSION}
        </p>
      </div>
    </div>
  );
}
