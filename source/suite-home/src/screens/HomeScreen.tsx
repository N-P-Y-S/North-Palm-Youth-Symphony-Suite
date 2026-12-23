import { useCallback, useEffect, useState } from "react";
import { COMING_SOON_SLOTS, SUITE_APPS, SUITE_VERSION } from "../apps";
import { t } from "../lib/i18n";
import { publicUrl } from "../lib/publicUrl";
import { copyText, shareSuiteHome, suiteHomeUrl } from "../lib/share";
import { checkLiveUrl, suitePresence } from "../lib/status";
import type { Lang, Reachability, SuitePresence, Theme } from "../lib/types";

interface Props {
  lang: Lang;
  theme: Theme;
  onOpenSettings: () => void;
  onAction: () => void;
  toast: (message: string) => void;
}

function StatusDot({ tone }: { tone: "green" | "red" | "gray" }) {
  return <i className={`dot ${tone}`} aria-hidden="true" />;
}

function reachTone(status: Reachability): "green" | "red" | "gray" {
  if (status === "live") return "green";
  if (status === "unreachable") return "red";
  return "gray";
}

function presenceTone(status: SuitePresence): "green" | "red" {
  return status === "offline" ? "red" : "green";
}

export default function HomeScreen({ lang, theme, onOpenSettings, onAction, toast }: Props) {
  const [appStatus, setAppStatus] = useState<Record<string, Reachability>>(() =>
    Object.fromEntries(SUITE_APPS.map((app) => [app.id, "checking"])),
  );
  const [presence, setPresence] = useState<SuitePresence>(() => suitePresence());
  const [copied, setCopied] = useState(false);
  const [shared, setShared] = useState(false);

  const refreshStatus = useCallback(async () => {
    setPresence(suitePresence());
    const entries = await Promise.all(
      SUITE_APPS.map(async (app) => [app.id, await checkLiveUrl(app.liveUrl)] as const),
    );
    setAppStatus(Object.fromEntries(entries));
  }, []);

  useEffect(() => {
    void refreshStatus();
    const onVisible = () => {
      if (document.visibilityState === "visible") void refreshStatus();
    };
    const onFocus = () => {
      void refreshStatus();
    };
    const onOnline = () => {
      void refreshStatus();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onFocus);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOnline);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOnline);
    };
  }, [refreshStatus]);

  const flash = (setter: (value: boolean) => void) => {
    setter(true);
    window.setTimeout(() => setter(false), 1600);
  };

  const handleCopy = async () => {
    onAction();
    const ok = await copyText(suiteHomeUrl());
    if (ok) {
      flash(setCopied);
      toast(t(lang, "linkCopied"));
    } else {
      toast(t(lang, "copyFailed"));
    }
  };

  const handleShare = async () => {
    onAction();
    const result = await shareSuiteHome(t(lang, "shareTitle"), t(lang, "shareText"));
    if (result === "copied") {
      flash(setShared);
      toast(t(lang, "shareFallback"));
    } else if (result === "failed") {
      toast(t(lang, "copyFailed"));
    }
  };

  const presenceLabel =
    presence === "installed"
      ? t(lang, "installed")
      : presence === "offline"
        ? t(lang, "notReachable")
        : t(lang, "live");

  return (
    <div className="home">
      <header className="hdr">
        <img
          src={publicUrl(theme === "dark" ? "emblem-gold.png" : "emblem-blue.png")}
          alt=""
          width={72}
          height={72}
        />
        <h1>{t(lang, "suiteTitle")}</h1>
        <p className="sub">{t(lang, "orgName")}</p>
      </header>
      <div className="rule" />

      <section className="feature" aria-label={t(lang, "suiteHome")}>
        <img className="ic" src={publicUrl("icons/icon-192.png")} alt="" width={80} height={80} />
        <div className="txt">
          <div className="nm">{t(lang, "suiteHome")}</div>
          <div className="st">
            <StatusDot tone={presenceTone(presence)} />
            <span className="sr-only">{presenceLabel}</span>
            {SUITE_VERSION}
          </div>
        </div>
        <div className="btns">
          <button className="pill" type="button" data-testid="copy-link" onClick={() => void handleCopy()}>
            <CopyIcon />
            {copied ? t(lang, "copied") : t(lang, "copyLink")}
          </button>
          <button className="pill" type="button" data-testid="share-link" onClick={() => void handleShare()}>
            <ShareIcon />
            {shared ? t(lang, "copied") : t(lang, "share")}
          </button>
        </div>
      </section>

      <div className="sec">
        <span>{t(lang, "yourApps")}</span>
        <i />
      </div>

      <div className="grid">
        {SUITE_APPS.map((app) => {
          const status = appStatus[app.id] ?? "checking";
          const label =
            status === "live"
              ? t(lang, "live")
              : status === "unreachable"
                ? t(lang, "notReachable")
                : status === "unknown"
                  ? t(lang, "cantCheck")
                  : t(lang, "checking");
          return (
            <a
              key={app.id}
              className="tile"
              href={app.href}
              data-testid={`app-${app.id}`}
              onClick={onAction}
            >
              <img src={publicUrl(app.icon)} alt="" width={78} height={78} />
              <div className="nm">{t(lang, app.nameKey)}</div>
              <div className="st">
                <StatusDot tone={reachTone(status)} />
                <span className="sr-only">{label}</span>
                {app.version}
              </div>
            </a>
          );
        })}
        {Array.from({ length: COMING_SOON_SLOTS }, (_, index) => (
          <div className="tile soon" key={`soon-${index}`} aria-disabled="true">
            <div className="ph">
              <PlusIcon />
            </div>
            <div className="nm">{t(lang, "comingSoon")}</div>
            <div className="st">{t(lang, "futureApp")}</div>
          </div>
        ))}
      </div>

      <div className="bottom">
        <button
          className="gear"
          type="button"
          data-testid="open-settings"
          aria-label={t(lang, "settings")}
          onClick={onOpenSettings}
        >
          <GearIcon />
        </button>
        <div className="ver">{SUITE_VERSION}</div>
        <div className="legend">
          <div>
            <StatusDot tone="green" />
            {t(lang, "live")}
          </div>
          <div>
            <StatusDot tone="red" />
            {t(lang, "notReachable")}
          </div>
          <div>
            <StatusDot tone="green" />
            {t(lang, "installed")}
          </div>
          <div>
            <StatusDot tone="red" />
            {t(lang, "notInstalled")}
          </div>
          <div className="mid">
            <StatusDot tone="gray" />
            {t(lang, "cantCheck")}
          </div>
        </div>
      </div>
    </div>
  );
}

function CopyIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
      <rect x="8" y="8" width="12" height="12" rx="2.5" />
      <path d="M16 8V6a2 2 0 00-2-2H6a2 2 0 00-2 2v8a2 2 0 002 2h2" />
    </svg>
  );
}

function ShareIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="18" cy="5" r="3" />
      <circle cx="6" cy="12" r="3" />
      <circle cx="18" cy="19" r="3" />
      <path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4" />
    </svg>
  );
}

function PlusIcon() {
  return (
    <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

function GearIcon() {
  return (
    <svg width="32" height="32" viewBox="0 0 24 24" fill="currentColor">
      <path d="M19.4 13a7.6 7.6 0 000-2l2.1-1.6-2-3.5-2.5 1a7.4 7.4 0 00-1.7-1L15 3.2H9l-.4 2.7a7.4 7.4 0 00-1.7 1l-2.5-1-2 3.5L4.6 11a7.6 7.6 0 000 2l-2.1 1.6 2 3.5 2.5-1a7.4 7.4 0 001.7 1l.4 2.7h6l.4-2.7a7.4 7.4 0 001.7-1l2.5 1 2-3.5zM12 15.5a3.5 3.5 0 110-7 3.5 3.5 0 010 7z" />
    </svg>
  );
}
