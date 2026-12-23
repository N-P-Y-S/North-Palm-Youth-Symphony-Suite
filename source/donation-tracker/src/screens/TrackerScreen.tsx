import { useMemo, useState } from "react";
import { EMAIL_SUBJECT, copyRich, copyText, emailHtml, emailPlain } from "../lib/email";
import { downloadBlob, shareBlob } from "../lib/files";
import { formatCurrency, maskAmountInput } from "../lib/format";
import { t } from "../lib/i18n";
import { letterFileBase } from "../lib/letterText";
import { generateDocxLetter } from "../lib/docxLetter";
import { generatePdfLetter } from "../lib/pdfLetter";
import { formToRecord, postDonation } from "../lib/sheets";
import { playClick, playSave } from "../lib/sounds";
import { saveLocalDonation } from "../lib/storage";
import type { DonationForm, GeneratedLetters, Lang, PaymentType } from "../lib/types";
import { PAYMENT_TYPES } from "../lib/types";

interface Props {
  lang: Lang;
  sheetUrl: string;
  form: DonationForm;
  setForm: (form: DonationForm) => void;
  toast: (message: string, actionLabel?: string, onAction?: () => void) => void;
  onBack: () => void;
  onNeedSettings: () => void;
}

export default function TrackerScreen({
  lang,
  sheetUrl,
  form,
  setForm,
  toast,
  onBack,
  onNeedSettings,
}: Props) {
  const [busyLetter, setBusyLetter] = useState(false);
  const [busySave, setBusySave] = useState(false);
  const [letters, setLetters] = useState<GeneratedLetters | null>(null);
  const [copied, setCopied] = useState<"subject" | "body" | null>(null);

  const update = (patch: Partial<DonationForm>) => setForm({ ...form, ...patch });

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

  const save = async () => {
    playSave();
    if (!form.donorName.trim() || !form.amount.trim()) {
      toast(t(lang, "saveNeedFields"));
      return;
    }
    setBusySave(true);
    const record = formToRecord(form);
    saveLocalDonation(record);
    try {
      if (!sheetUrl) {
        toast(t(lang, "linkSheetPrompt"), t(lang, "openSettings"), onNeedSettings);
        return;
      }
      await postDonation(sheetUrl, form);
      toast(t(lang, "savedSheets"));
    } catch (err) {
      console.error(err);
      toast(t(lang, "networkSaveFail"));
    } finally {
      setBusySave(false);
    }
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
    </>
  );
}
