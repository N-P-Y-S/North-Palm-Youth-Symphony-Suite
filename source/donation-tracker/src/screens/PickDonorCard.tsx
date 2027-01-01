import { useEffect, useMemo, useState } from "react";
import { donorMatchesQuery, groupDonors, type DonorGroup } from "../lib/donors";
import { formatCurrency } from "../lib/format";
import { t } from "../lib/i18n";
import { fetchDonations, isAcceptedSheetResponse, sortNewest } from "../lib/sheets";
import { playClick } from "../lib/sounds";
import { loadLocalDonations } from "../lib/storage";
import type { DonationRecord, Lang } from "../lib/types";

interface Props {
  lang: Lang;
  sheetUrl: string;
  selectedKey: string | null;
  onSelectDonor: (donor: DonorGroup) => void;
  onClear: () => void;
  onOpenDonation: (record: DonationRecord) => void;
  onNeedSettings: () => void;
  toast: (message: string) => void;
}

type LoadState = "idle" | "loading" | "ready" | "error" | "no-sheet";

export default function PickDonorCard({
  lang,
  sheetUrl,
  selectedKey,
  onSelectDonor,
  onClear,
  onOpenDonation,
  onNeedSettings,
  toast,
}: Props) {
  const [donations, setDonations] = useState<DonationRecord[]>([]);
  const [query, setQuery] = useState("");
  const [loadState, setLoadState] = useState<LoadState>("idle");
  const [usedLocalFallback, setUsedLocalFallback] = useState(false);
  const [openPastId, setOpenPastId] = useState<string | null>(null);

  const load = async () => {
    setLoadState("loading");
    const local = loadLocalDonations();
    if (!sheetUrl) {
      setDonations(sortNewest(local));
      setUsedLocalFallback(local.length > 0);
      setLoadState("no-sheet");
      return;
    }
    try {
      const data = await fetchDonations(sheetUrl);
      if (!isAcceptedSheetResponse(data) || !Array.isArray(data.donations)) {
        throw new Error("bad payload");
      }
      const remote = data.donations.map((d) => ({ ...d, id: String(d.id), local: false }));
      setDonations(sortNewest(remote));
      setUsedLocalFallback(false);
      setLoadState("ready");
    } catch (err) {
      console.error(err);
      setDonations(sortNewest(local));
      setUsedLocalFallback(true);
      setLoadState("error");
      toast(t(lang, "donorLoadError"));
    }
  };

  useEffect(() => {
    void load();
    // Reload when the linked sheet URL changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sheetUrl]);

  const donors = useMemo(() => groupDonors(donations), [donations]);
  const filtered = useMemo(
    () => donors.filter((donor) => donorMatchesQuery(donor, query)),
    [donors, query],
  );
  const selected = selectedKey ? donors.find((donor) => donor.key === selectedKey) || null : null;

  const statusText = () => {
    if (loadState === "loading") return t(lang, "loadingDonors");
    if (loadState === "error") {
      return usedLocalFallback && donations.length
        ? t(lang, "donorLoadErrorLocal")
        : t(lang, "donorLoadError");
    }
    if (loadState === "no-sheet") {
      return donations.length ? t(lang, "donorNoSheetLocal") : t(lang, "donorNoSheet");
    }
    if (donors.length === 0) return t(lang, "noDonors");
    return `${filtered.length} ${t(lang, filtered.length === 1 ? "donorCount" : "donorsCount")}`;
  };

  return (
    <section className="card" data-testid="pick-donor-card">
      <h2>{t(lang, "pickDonor")}</h2>
      <p className="note">{t(lang, "pickDonorHint")}</p>

      {loadState === "no-sheet" && (
        <div className="banner" data-testid="donor-no-sheet">
          <strong>{t(lang, "noSheetTitle")}</strong>
          <p className="note" style={{ margin: "8px 0 10px" }}>
            {t(lang, "donorNoSheetBody")}
          </p>
          <button
            className="secondary-btn"
            type="button"
            onClick={() => {
              playClick();
              onNeedSettings();
            }}
          >
            {t(lang, "openSettings")}
          </button>
        </div>
      )}

      {loadState === "error" && (
        <div className="banner" data-testid="donor-load-error">
          <strong>{t(lang, "donorLoadErrorTitle")}</strong>
          <p className="note" style={{ margin: "8px 0 0" }}>
            {usedLocalFallback && donations.length
              ? t(lang, "donorLoadErrorLocal")
              : t(lang, "donorLoadError")}
          </p>
        </div>
      )}

      <div className="toolbar donor-toolbar">
        <input
          className="search"
          data-testid="donor-search"
          placeholder={t(lang, "donorSearchPlaceholder")}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
        />
        <button
          className="small-btn"
          type="button"
          data-testid="refresh-donors"
          disabled={loadState === "loading"}
          onClick={() => {
            playClick();
            void load();
          }}
        >
          {loadState === "loading" ? t(lang, "refreshing") : t(lang, "refresh")}
        </button>
      </div>

      <p className="note donor-status" data-testid="donor-status">
        {statusText()}
      </p>

      {selected && (
        <div className="donor-selected" data-testid="donor-selected">
          <div>
            <div className="note" style={{ marginBottom: 4 }}>
              {t(lang, "selectedDonor")}
            </div>
            <strong>{selected.displayName}</strong>
          </div>
          <button
            className="small-btn"
            type="button"
            data-testid="clear-donor"
            onClick={() => {
              playClick();
              setOpenPastId(null);
              onClear();
            }}
          >
            {t(lang, "clearDonor")}
          </button>
        </div>
      )}

      <div className="donor-picker-list" data-testid="donor-list">
        {loadState !== "loading" && filtered.length === 0 && (
          <div className="empty" data-testid="donor-empty">
            {query.trim() ? t(lang, "noDonorMatches") : t(lang, "noDonors")}
          </div>
        )}
        {filtered.map((donor) => {
          const active = donor.key === selectedKey;
          return (
            <button
              key={donor.key}
              type="button"
              className={`donor-pick-btn ${active ? "selected" : ""}`}
              data-testid="donor-option"
              data-donor-key={donor.key}
              onClick={() => {
                playClick();
                setOpenPastId(null);
                onSelectDonor(donor);
              }}
            >
              <div className="donation-top">
                <div className="donation-name">{donor.displayName}</div>
                <div className="donation-amount">{formatCurrency(donor.latest.amount)}</div>
              </div>
              <div className="meta">
                {donor.email ? (
                  <span>{donor.email}</span>
                ) : donor.email2 ? (
                  <span>{donor.email2}</span>
                ) : donor.phone ? (
                  <span>{donor.phone}</span>
                ) : donor.phone2 ? (
                  <span>{donor.phone2}</span>
                ) : null}
                <span>
                  {t(lang, "lastGift")}: {donor.latest.date || "—"}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {selected && (
        <div className="past-donations" data-testid="past-donations">
          <h3>{t(lang, "pastDonations")}</h3>
          <p className="note">{t(lang, "pastDonationsHint")}</p>
          <div className="stack">
            {selected.donations.map((donation) => {
              const open = openPastId === String(donation.id);
              return (
                <article className="donation-card past-donation-card" key={String(donation.id)}>
                  <button
                    type="button"
                    className="past-donation-toggle"
                    data-testid="past-donation"
                    onClick={() => {
                      playClick();
                      setOpenPastId(open ? null : String(donation.id));
                    }}
                  >
                    <div className="donation-top">
                      <div className="donation-name">{donation.date || "—"}</div>
                      <div className="donation-amount">{formatCurrency(donation.amount)}</div>
                    </div>
                    <div className="meta">
                      <span className="badge">{donation.paymentType || "—"}</span>
                      {donation.description ? <span>{donation.description}</span> : null}
                    </div>
                  </button>
                  {open && (
                    <div className="details">
                      <div>
                        {t(lang, "address")}: {donation.address || "—"}
                      </div>
                      <div>
                        {t(lang, "phone")}: {donation.phone || "—"}
                      </div>
                      <div>
                        {t(lang, "phone2")}: {donation.phone2 || "—"}
                      </div>
                      <div>
                        {t(lang, "email")}: {donation.email || "—"}
                      </div>
                      <div>
                        {t(lang, "email2")}: {donation.email2 || "—"}
                      </div>
                      <div>
                        {t(lang, "payment")}: {donation.paymentType || "—"}
                      </div>
                      <div>
                        {t(lang, "notes")}: {donation.description || "—"}
                      </div>
                      <button
                        className="secondary-btn"
                        type="button"
                        data-testid="open-past-donation"
                        style={{ marginTop: 8 }}
                        onClick={() => {
                          playClick();
                          onOpenDonation(donation);
                        }}
                      >
                        {t(lang, "openPastDonation")}
                      </button>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
