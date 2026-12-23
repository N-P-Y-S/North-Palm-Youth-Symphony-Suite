import type { MouseEvent } from "react";
import { t } from "../lib/i18n";
import { publicUrl } from "../lib/publicUrl";
import { playClick } from "../lib/sounds";
import type { Lang, Screen } from "../lib/types";

interface Props {
  lang: Lang;
  onOpen: (screen: Screen) => void;
}

const SUITE_HOME_HREF = "../";
const BACK_HOME_DELAY_MS = 120;

export default function HomeScreen({ lang, onOpen }: Props) {
  const backToHome = t(lang, "backToHome");

  const handleBackToHome = (event: MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    playClick();
    window.setTimeout(() => {
      window.location.assign(SUITE_HOME_HREF);
    }, BACK_HOME_DELAY_MS);
  };

  return (
    <>
      <div className="topbar">
        <a
          className="icon-btn back-home-btn"
          href={SUITE_HOME_HREF}
          aria-label={backToHome}
          title={backToHome}
          data-testid="back-to-home"
          onClick={handleBackToHome}
        >
          <BackChevron />
          <img
            className="suite-home-icon"
            src={publicUrl("suite-home-icon.png")}
            alt=""
            width={28}
            height={28}
          />
        </a>
        <button
          className="icon-btn"
          type="button"
          aria-label={t(lang, "settings")}
          data-testid="settings-gear"
          onClick={() => onOpen("settings")}
        >
          <GearIcon />
        </button>
      </div>

      <div className="logo-card">
        <img src={publicUrl("npys-logo.jpg")} alt="North Palm Youth Symphony" />
      </div>

      <div className="home-hero">
        <div className="kicker">{t(lang, "homeKicker")}</div>
        <h2 className="home-title">{t(lang, "homeTitle")}</h2>
        <p className="home-subtitle">{t(lang, "homeSubtitle")}</p>
      </div>

      <div className="home-actions">
        <button
          className="home-action primary"
          type="button"
          data-testid="open-tracker"
          onClick={() => onOpen("tracker")}
        >
          {t(lang, "donationTracker")}
        </button>
        <button
          className="home-action secondary"
          type="button"
          data-testid="open-folders"
          onClick={() => onOpen("folders")}
        >
          {t(lang, "folders")}
        </button>
      </div>
    </>
  );
}

function BackChevron() {
  return (
    <svg className="back-chevron" width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M14.5 5.5 8 12l6.5 6.5"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function GearIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z"
        stroke="currentColor"
        strokeWidth="1.8"
      />
      <path
        d="M19.4 13.5a7.8 7.8 0 0 0 .1-3l2-1.5-2-3.5-2.4 1a8 8 0 0 0-2.6-1.5L14 2h-4l-.5 2.9A8 8 0 0 0 6.9 6.4l-2.4-1-2 3.5 2 1.5a7.8 7.8 0 0 0 0 3l-2 1.6 2 3.5 2.4-1a8 8 0 0 0 2.6 1.5L10 22h4l.5-2.9a8 8 0 0 0 2.6-1.5l2.4 1 2-3.5-2.1-1.6Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
    </svg>
  );
}
