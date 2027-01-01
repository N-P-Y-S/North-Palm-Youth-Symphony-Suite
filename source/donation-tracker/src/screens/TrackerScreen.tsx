import { useMemo, useRef, useState } from "react";
import { EMAIL_SUBJECT, copyRich, copyText, emailHtml, emailPlain } from "../lib/email";
import type { DonorGroup } from "../lib/donors";
import { downloadBlob, shareBlob } from "../lib/files";
import { formatCurrency, maskAmountInput } from "../lib/format";
import { t } from "../lib/i18n";
import { letterFileBase } from "../lib/letterText";
import { generateDocxLetter } from "../lib/docxLetter";
import { generatePdfLetter } from "../lib/pdfLetter";
import {
  backendSupportsUpdate,
  fetchDonations,
  findSavedDonation,
  formToRecord,
  formToSavedRef,
  matchFromRecord,
  postDonation,
  recordToForm,
  recordToSavedRef,
  updateDonation,
} from "../lib/sheets";
import { playClick, playSave } from "../lib/sounds";
import { saveLocalDonation, updateLocalDonation } from "../lib/storage";
import type {
  DonationForm,
  DonationRecord,
  GeneratedLetters,
  Lang,
  PaymentType,
  SavedDonationRef,
} from "../lib/types";
import { EMPTY_FORM, PAYMENT_TYPES } from "../lib/types";
import PickDonorCard from "./PickDonorCard";

interface Props {
  lang: Lang;
  sheetUrl: string;
  form: DonationForm;
  setForm: (form: DonationForm) => void;
  editing: SavedDonationRef | null;
  setEditing: (editing: SavedDonationRef | null) => void;
  toast: (message: string, actionLabel?: string, onAction?: () => void) => void;
  onBack: () => void;
  onNeedSettings: () => void;
}

type DialogKind = "choice" | "update-unavailable" | null;

export default function TrackerScreen({
  lang,
  sheetUrl,
  form,
  setForm,
  editing,
  setEditing,
  toast,
  onBack,
  onNeedSettings,
}: Props) {
  const [busyLetter, setBusyLetter] = useState(false);
  const [busySave, setBusySave] = useState(false);
  const [letters, setLetters] = useState<GeneratedLetters | null>(null);
  const [copied, setCopied] = useState<"subject" | "body" | null>(null);
  const [dialog, setDialog] = useState<DialogKind>(null);
  const [selectedDonorKey, setSelectedDonorKey] = useState<string | null>(null);
  const saveLock = useRef(false);

  const update = (patch: Partial<DonationForm>) => setForm({ ...form, ...patch });

  const pickDonor = (donor: DonorGroup) => {
    const latest = donor.latest;
    setSelectedDonorKey(donor.key);
    setEditing(null);
    setForm({
      ...EMPTY_FORM(),
      donorName: latest.donorName,
      address: latest.address,
      phone: latest.phone,
      phone2: latest.phone2 || "",
      email: latest.email,
      email2: latest.email2 || "",
    });
    toast(t(lang, "donorLoaded"));
  };

  const clearDonorSelection = () => {
    setSelectedDonorKey(null);
    setEditing(null);
    setForm(EMPTY_FORM());
  };

  const openPastDonation = (record: DonationRecord) => {
    setForm(recordToForm(record));
    setEditing(recordToSavedRef(record));
    toast(t(lang, "loadedDonation"));
  };

  const subject = EMAIL_SUBJECT;
  const plain = useMemo(() => emailPlain(form.donorName, form.amount), [form.donorName, form.amount]);
  const html = useMemo(() => emailHtml(form.donorName, form.amount), [form.donorName, form.amount]);

  const flashCopied = (which: "subject" | "body") => {
    setCopied(which);
    window.setTimeout(() => setCopied((cur) => (cur === which ? null : cur)), 1400);
  };

  const generate = async () => {
    if (!form.donorName.trim() || !form.amount.trim()) {
      toast(t(lang, "needNameAmountLetter"));
      return;
    }
    setBusyLetter(true);
    try {
      const base = letterFileBase(form);
      const [pdfBlob, docxBlob] = await Promise.all([
        generatePdfLetter(form),
        generateDocxLetter(form),
      ]);
      setLetters({
        pdfBlob,
        docxBlob,
        pdfName: `${base}.pdf`,
        docxName: `${base}.docx`,
      });
      toast(t(lang, "letterReady"));
    } catch (err) {
      console.error(err);
      toast(t(lang, "letterError"));
    } finally {
      setBusyLetter(false);
    }
  };

  const downloadPdf = () => {
    if (!letters) return;
    playClick();
    downloadBlob(letters.pdfBlob, letters.pdfName);
  };

  const downloadDocx = () => {
    if (!letters) return;
    playClick();
    downloadBlob(letters.docxBlob, letters.docxName);
  };

  const sharePdf = async () => {
    if (!letters) return;
    try {
      const result = await shareBlob(
        letters.pdfBlob,
        letters.pdfName,
        "application/pdf",
        letters.pdfName,
        "NPYS official donation letter",
      );
      if (result === "fallback") toast(t(lang, "shareFallback"));
    } catch {
      toast(t(lang, "shareFailed"));
    }
  };

  const shareDocx = async () => {
    if (!letters) return;
    try {
      const result = await shareBlob(
        letters.docxBlob,
        letters.docxName,
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        letters.docxName,
        "NPYS official donation letter",
      );
      if (result === "fallback") toast(t(lang, "shareFallback"));
    } catch {
      toast(t(lang, "shareFailed"));
    }
  };

  const rememberSaved = async (timestampHint?: string, rowHint?: number) => {
    let timestamp = String(timestampHint || "").trim();
    if (!timestamp && sheetUrl) {
      try {
        const data = await fetchDonations(sheetUrl);
        const donations = Array.isArray(data.donations) ? data.donations : [];
        const byFields = findSavedDonation(donations, form, timestampHint);
        if (byFields?.timestamp) {
          timestamp = byFields.timestamp;
        } else if (rowHint) {
          const byRow = donations.filter((d) => Number(d.id) === Number(rowHint));
          if (byRow.length === 1) timestamp = String(byRow[0].timestamp || "").trim();
        }
      } catch (err) {
        console.error(err);
      }
    }
    if (timestamp) setEditing(formToSavedRef(form, timestamp));
  };

  const finishSave = () => {
    saveLock.current = false;
    setBusySave(false);
  };

  const saveNew = async () => {
    const record = formToRecord(form);
    saveLocalDonation(record);
    try {
      if (!sheetUrl) {
        toast(t(lang, "linkSheetPrompt"), t(lang, "openSettings"), onNeedSettings);
        setEditing(formToSavedRef(form, record.timestamp, true));
        return;
      }
      const result = await postDonation(sheetUrl, form);
      await rememberSaved(result.timestamp, result.row);
      toast(t(lang, "savedSheets"));
    } catch (err) {
      console.error(err);
      setEditing(formToSavedRef(form, record.timestamp, true));
      toast(t(lang, "networkSaveFail"));
    }
  };

  const saveUpdate = async () => {
    if (!editing) return;
    const match = matchFromRecord(editing);
    if (!match.timestamp || !match.donorName || !match.date || !match.amount) {
      toast(t(lang, "updateNeedMatch"));
      return;
    }
    try {
      if (!sheetUrl) {
        toast(t(lang, "linkSheetPrompt"), t(lang, "openSettings"), onNeedSettings);
        return;
      }
      const canUpdate = await backendSupportsUpdate(sheetUrl);
      if (!canUpdate) {
        setDialog("update-unavailable");
        return;
      }
      const result = await updateDonation(sheetUrl, form, match);
      const timestamp = String(result.timestamp || match.timestamp).trim();
      updateLocalDonation(timestamp, formToRecord(form, timestamp));
      setEditing(formToSavedRef(form, timestamp));
      toast(t(lang, "updatedSheets"));
    } catch (err) {
      console.error(err);
      const code = err && typeof err === "object" && "code" in err ? String((err as { code?: string }).code || "") : "";
      if (code === "not_found") toast(t(lang, "updateNotFound"));
      else if (code === "ambiguous") toast(t(lang, "updateAmbiguous"));
      else if (code === "missing_match") toast(t(lang, "updateNeedMatch"));
      else toast(t(lang, "networkSaveFail"));
    }
  };

  const runSave = async (mode: "new" | "update") => {
    if (saveLock.current) return;
    saveLock.current = true;
    setBusySave(true);
    setDialog(null);
    try {
      if (mode === "update") await saveUpdate();
      else await saveNew();
    } finally {
      finishSave();
    }
  };

  const save = async () => {
    playSave();
    if (!form.donorName.trim() || !form.amount.trim()) {
      toast(t(lang, "saveNeedFields"));
      return;
    }
    if (saveLock.current || busySave) return;
    if (editing) {
      setDialog("choice");
      return;
    }
    await runSave("new");
  };

  return (
    <>
      <div className="screen-head">
        <button className="ghost-btn" type="button" data-testid="back-home" onClick={onBack}>
          ← {t(lang, "back")}
        </button>
        <h2 className="screen-title">{t(lang, "donationTracker")}</h2>
      </div>

      <div className="stack">
        {editing && (
          <div className="banner" data-testid="editing-banner">
            {t(lang, "editingSaved")}
          </div>
        )}
        <PickDonorCard
          lang={lang}
          sheetUrl={sheetUrl}
          selectedKey={selectedDonorKey}
          onSelectDonor={pickDonor}
          onClear={clearDonorSelection}
          onOpenDonation={openPastDonation}
          onNeedSettings={onNeedSettings}
          toast={toast}
        />
        <section className="card">
          <h2>{t(lang, "donorInfo")}</h2>
          <div className="field">
            <label htmlFor="donorName">{t(lang, "fullName")}</label>
            <input
              id="donorName"
              data-testid="donorName"
              value={form.donorName}
              onChange={(e) => update({ donorName: e.target.value })}
              autoComplete="name"
            />
          </div>
          <div className="field">
            <label htmlFor="address">{t(lang, "address")}</label>
            <input
              id="address"
              data-testid="address"
              value={form.address}
              onChange={(e) => update({ address: e.target.value })}
              autoComplete="street-address"
            />
          </div>
          <div className="field">
            <label htmlFor="phone">{t(lang, "phone")}</label>
            <input
              id="phone"
              data-testid="phone"
              value={form.phone}
              onChange={(e) => update({ phone: e.target.value })}
              autoComplete="tel"
              inputMode="tel"
            />
          </div>
          <div className="field">
            <label htmlFor="phone2">{t(lang, "phone2")}</label>
            <input
              id="phone2"
              data-testid="phone2"
              value={form.phone2}
              onChange={(e) => update({ phone2: e.target.value })}
              autoComplete="tel"
              inputMode="tel"
            />
          </div>
          <div className="field">
            <label htmlFor="email">{t(lang, "email")}</label>
            <input
              id="email"
              data-testid="email"
              value={form.email}
              onChange={(e) => update({ email: e.target.value })}
              autoComplete="email"
              inputMode="email"
            />
          </div>
          <div className="field">
            <label htmlFor="email2">{t(lang, "email2")}</label>
            <input
              id="email2"
              data-testid="email2"
              value={form.email2}
              onChange={(e) => update({ email2: e.target.value })}
              autoComplete="email"
              inputMode="email"
            />
          </div>
        </section>

        <section className="card">
          <h2>{t(lang, "donationDetails")}</h2>
          <div className="field">
            <label htmlFor="date">{t(lang, "date")}</label>
            <input
              id="date"
              data-testid="date"
              type="date"
              value={form.date}
              onChange={(e) => update({ date: e.target.value })}
            />
          </div>
          <div className="field">
            <label htmlFor="amount">{t(lang, "amount")}</label>
            <input
              id="amount"
              data-testid="amount"
              inputMode="decimal"
              placeholder={t(lang, "amountHint")}
              value={form.amount}
              onChange={(e) => update({ amount: maskAmountInput(e.target.value) })}
              onBlur={() => {
                if (form.amount) update({ amount: formatCurrency(form.amount) });
              }}
            />
          </div>
          <div className="field">
            <label>{t(lang, "paymentType")}</label>
            <div className="pills">
              {PAYMENT_TYPES.map((type) => (
                <button
                  key={type}
                  type="button"
                  className={`pill ${form.paymentType === type ? "active" : ""}`}
                  data-testid={`pay-${type}`}
                  onClick={() => update({ paymentType: type as PaymentType })}
                >
                  {type === "Check"
                    ? t(lang, "check")
                    : type === "Other"
                      ? t(lang, "other")
                      : type === "Wix"
                        ? t(lang, "wix")
                        : t(lang, "zelle")}
                </button>
              ))}
            </div>
          </div>
          <div className="field">
            <label htmlFor="description">{t(lang, "description")}</label>
            <input
              id="description"
              data-testid="description"
              value={form.description}
              onChange={(e) => update({ description: e.target.value })}
            />
          </div>
        </section>

        <section className="card">
          <h2>{t(lang, "letterGenerator")}</h2>
          <p className="note">{t(lang, "lettersEnglish")}</p>
          <button
            className="primary-btn"
            type="button"
            data-testid="generate-letter"
            disabled={busyLetter}
            onClick={() => void generate()}
          >
            {busyLetter ? t(lang, "generating") : t(lang, "generateLetter")}
          </button>
          {letters && (
            <div style={{ marginTop: 12 }}>
              <div className="file-row">
                <strong>{t(lang, "pdfLetter")}</strong>
                <div className="row-actions">
                  <button className="small-btn" type="button" data-testid="download-pdf" onClick={downloadPdf}>
                    {t(lang, "download")}
                  </button>
                  <button className="small-btn" type="button" data-testid="share-pdf" onClick={() => void sharePdf()}>
                    {t(lang, "share")}
                  </button>
                </div>
              </div>
              <div className="file-row">
                <strong>{t(lang, "wordLetter")}</strong>
                <div className="row-actions">
                  <button className="small-btn" type="button" data-testid="download-docx" onClick={downloadDocx}>
                    {t(lang, "download")}
                  </button>
                  <button className="small-btn" type="button" data-testid="share-docx" onClick={() => void shareDocx()}>
                    {t(lang, "share")}
                  </button>
                </div>
              </div>
            </div>
          )}
        </section>

        <section className="card">
          <h2>{t(lang, "emailTemplate")}</h2>
          <p className="note">{t(lang, "officialEnglishNote")}</p>
          <div className="subject-row">
            <div>
              <div className="note" style={{ marginBottom: 4 }}>
                {t(lang, "subject")}
              </div>
              <strong data-testid="email-subject">{subject}</strong>
            </div>
            <button
              className="copy-btn"
              type="button"
              data-testid="copy-subject"
              onClick={() => {
                playClick();
                void copyText(subject).then(() => flashCopied("subject"));
              }}
            >
              {t(lang, "copy")}
              {copied === "subject" && <span className="copied-badge">{t(lang, "copied")}</span>}
            </button>
          </div>
          <div className="subject-row" style={{ marginTop: 14 }}>
            <div className="note" style={{ margin: 0 }}>
              {t(lang, "emailBody")}
            </div>
            <button
              className="copy-btn"
              type="button"
              data-testid="copy-body"
              onClick={() => {
                playClick();
                void copyRich(html, plain).then(() => flashCopied("body"));
              }}
            >
              {t(lang, "copy")}
              {copied === "body" && <span className="copied-badge">{t(lang, "copied")}</span>}
            </button>
          </div>
          <div
            className="email-preview"
            data-testid="email-preview"
            style={{ marginTop: 10 }}
            dangerouslySetInnerHTML={{ __html: html }}
          />
        </section>

        <div className="save-wrap">
          <button
            className="gold-btn"
            type="button"
            data-testid="save-donation"
            disabled={busySave}
            onClick={() => void save()}
          >
            {busySave ? t(lang, "saving") : t(lang, "saveToSheets")}
          </button>
        </div>
      </div>

      {dialog && (
        <div className="dialog-backdrop" data-testid="save-dialog">
          <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="save-dialog-title">
            {dialog === "choice" ? (
              <>
                <h2 id="save-dialog-title">{t(lang, "saveChoiceTitle")}</h2>
                <p>{t(lang, "saveChoiceBody")}</p>
                <div className="dialog-actions">
                  <button
                    className="primary-btn"
                    type="button"
                    data-testid="update-existing"
                    disabled={busySave}
                    onClick={() => void runSave("update")}
                  >
                    {t(lang, "updateExisting")}
                  </button>
                  <button
                    className="secondary-btn"
                    type="button"
                    data-testid="save-as-new"
                    disabled={busySave}
                    onClick={() => void runSave("new")}
                  >
                    {t(lang, "saveAsNew")}
                  </button>
                  <button
                    className="ghost-btn"
                    type="button"
                    data-testid="save-cancel"
                    disabled={busySave}
                    onClick={() => setDialog(null)}
                  >
                    {t(lang, "cancel")}
                  </button>
                </div>
              </>
            ) : (
              <>
                <h2 id="save-dialog-title">{t(lang, "updateNotReadyTitle")}</h2>
                <p>{t(lang, "updateNotReadyBody")}</p>
                <div className="dialog-actions">
                  <button
                    className="secondary-btn"
                    type="button"
                    data-testid="save-as-new"
                    disabled={busySave}
                    onClick={() => void runSave("new")}
                  >
                    {t(lang, "saveAsNew")}
                  </button>
                  <button
                    className="ghost-btn"
                    type="button"
                    data-testid="save-cancel"
                    disabled={busySave}
                    onClick={() => setDialog(null)}
                  >
                    {t(lang, "cancel")}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}
