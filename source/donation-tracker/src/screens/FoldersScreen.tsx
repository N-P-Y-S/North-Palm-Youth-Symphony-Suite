import { useEffect, useMemo, useState } from "react";
import { formatCurrency, toISODate } from "../lib/format";
import { t } from "../lib/i18n";
import { fetchDonations, sortNewest } from "../lib/sheets";
import { loadLocalDonations } from "../lib/storage";
import type { DonationForm, DonationRecord, Lang, PaymentType } from "../lib/types";
import { PAYMENT_TYPES } from "../lib/types";

interface Props {
  lang: Lang;
  sheetUrl: string;
  onBack: () => void;
  onOpenSettings: () => void;
  onLoadDonation: (form: DonationForm) => void;
  toast: (message: string) => void;
}

export default function FoldersScreen({
  lang,
  sheetUrl,
  onBack,
  onOpenSettings,
  onLoadDonation,
  toast,
}: Props) {
  const [donations, setDonations] = useState<DonationRecord[]>([]);
  const [query, setQuery] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [usedLocalFallback, setUsedLocalFallback] = useState(false);

  const load = async () => {
    setLoading(true);
    const local = loadLocalDonations();
    if (!sheetUrl) {
      setDonations(sortNewest(local));
      setUsedLocalFallback(true);
      setLoading(false);
      return;
    }
    try {
      const data = await fetchDonations(sheetUrl);
      const title = data.sheetTitle || data.name;
      if (!data.ok || !Array.isArray(data.donations)) throw new Error("bad payload");
      if (title && title !== "NPYS Donation Tracker") throw new Error("unexpected sheet");
      const remote = data.donations.map((d) => ({ ...d, local: false }));
      setDonations(sortNewest(remote));
      setUsedLocalFallback(false);
    } catch (err) {
      console.error(err);
      setDonations(sortNewest(local));
      setUsedLocalFallback(true);
      toast(t(lang, "loadError"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sheetUrl]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return donations;
    return donations.filter((d) =>
      [d.donorName, d.amount, d.email, d.phone, d.paymentType, d.description, d.date]
        .join(" ")
        .toLowerCase()
        .includes(q),
    );
  }, [donations, query]);

  const loadIntoTracker = (d: DonationRecord) => {
    const payment = PAYMENT_TYPES.includes(d.paymentType as PaymentType)
      ? (d.paymentType as PaymentType)
      : "Other";
    onLoadDonation({
      donorName: d.donorName,
      address: d.address,
      phone: d.phone,
      email: d.email,
      date: toISODate(d.date) || d.date,
      amount: d.amount,
      paymentType: payment,
      description: d.description,
    });
  };

  return (
    <>
      <div className="screen-head">
        <button className="ghost-btn" type="button" onClick={onBack}>
          ← {t(lang, "back")}
        </button>
        <h2 className="screen-title">{t(lang, "foldersTitle")}</h2>
      </div>

      {!sheetUrl && (
        <div className="banner">
          <strong>{t(lang, "noSheetTitle")}</strong>
          <p className="note" style={{ margin: "8px 0 10px" }}>
            {t(lang, "noSheetBody")}
          </p>
          <button className="secondary-btn" type="button" onClick={onOpenSettings}>
            {t(lang, "openSettings")}
          </button>
        </div>
      )}

      <div className="toolbar" style={{ marginBottom: 12 }}>
        <input
          className="search"
          data-testid="folder-search"
          placeholder={t(lang, "searchPlaceholder")}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <button className="small-btn" type="button" data-testid="refresh-folders" onClick={() => void load()}>
          {loading ? t(lang, "refreshing") : t(lang, "refresh")}
        </button>
      </div>

      <p className="note" data-testid="folder-status">
        {loading
          ? t(lang, "refreshing")
          : `${filtered.length} ${t(lang, "syncedCount")}${
              usedLocalFallback ? ` · ${t(lang, "localBadge")}` : ` · ${t(lang, "sheetBadge")}`
            }`}
      </p>

      <div className="stack">
        {filtered.length === 0 && <div className="empty">{t(lang, "noDonations")}</div>}
        {filtered.map((d) => {
          const open = openId === d.id;
          return (
            <article className="donation-card" key={d.id}>
              <button
                type="button"
                onClick={() => setOpenId(open ? null : d.id)}
                style={{ all: "unset", display: "block", width: "100%", cursor: "pointer" }}
              >
                <div className="donation-top">
                  <div className="donation-name">{d.donorName || "—"}</div>
                  <div className="donation-amount">{formatCurrency(d.amount)}</div>
                </div>
                <div className="meta">
                  <span>{d.date}</span>
                  <span className="badge">{d.paymentType || "—"}</span>
                  {d.local && <span className="badge">{t(lang, "localBadge")}</span>}
                </div>
              </button>
              {open && (
                <div className="details">
                  <div>
                    {t(lang, "address")}: {d.address || "—"}
                  </div>
                  <div>
                    {t(lang, "phone")}: {d.phone || "—"}
                  </div>
                  <div>
                    {t(lang, "email")}: {d.email || "—"}
                  </div>
                  <div>
                    {t(lang, "payment")}: {d.paymentType || "—"}
                  </div>
                  <div>
                    {t(lang, "notes")}: {d.description || "—"}
                  </div>
                  <button
                    className="secondary-btn"
                    type="button"
                    style={{ marginTop: 8 }}
                    onClick={() => loadIntoTracker(d)}
                  >
                    {t(lang, "loadIntoTracker")}
                  </button>
                </div>
              )}
            </article>
          );
        })}
      </div>
    </>
  );
}
