import type { DonationForm, DonationRecord, PaymentType, SavedDonationRef } from "./types";
import { PAYMENT_TYPES } from "./types";
import { formatAmountPlain, formatDateMDY, toISODate } from "./format";

export const EXPECTED_SHEET_TITLE = "NPYS GROK BOT OFFICE ADMINISTRATOR";
export const FALLBACK_SHEET_TITLE = "NPYS Donation Tracker";
export const EXPECTED_TAB_NAME = "Donation Tracker";

export interface SheetGetResponse {
  ok: boolean;
  name?: string;
  sheetTitle?: string;
  tabName?: string;
  donations?: DonationRecord[];
  error?: string;
  supportsUpdate?: boolean;
}

export interface SheetWriteResponse {
  ok: boolean;
  error?: string;
  code?: string;
  row?: number;
  timestamp?: string;
  supportsUpdate?: boolean;
  updated?: boolean;
}

export interface DonationMatch {
  timestamp: string;
  donorName: string;
  date: string;
  amount: string;
}

export interface SheetConnectionResult {
  ok: boolean;
  sheetTitle: string;
  tabName: string;
}

export function sheetTitleFrom(data: SheetGetResponse | null | undefined): string {
  return String(data?.sheetTitle || data?.name || "").trim();
}

export function isAcceptedSheetResponse(data: SheetGetResponse | null | undefined): boolean {
  if (!data || data.ok !== true) return false;
  const title = sheetTitleFrom(data);
  if (title) return true;
  return Array.isArray(data.donations);
}

export async function fetchDonations(url: string): Promise<SheetGetResponse> {
  const res = await fetch(url, { method: "GET", redirect: "follow" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = (await res.json()) as SheetGetResponse;
  return data;
}

export async function testSheetConnection(url: string): Promise<SheetConnectionResult> {
  const data = await fetchDonations(url);
  const sheetTitle = sheetTitleFrom(data);
  const tabName = String(data.tabName || "").trim();
  return {
    ok: isAcceptedSheetResponse(data),
    sheetTitle,
    tabName,
  };
}

export function donationPayload(form: DonationForm) {
  return {
    date: formatDateMDY(form.date),
    donorName: form.donorName.trim(),
    address: form.address.trim(),
    phone: form.phone.trim(),
    email: form.email.trim(),
    amount: formatAmountPlain(form.amount),
    paymentType: form.paymentType,
    description: form.description.trim(),
  };
}

export function matchFromRecord(record: {
  timestamp: string;
  donorName: string;
  date: string;
  amount: string;
}): DonationMatch {
  return {
    timestamp: String(record.timestamp || "").trim(),
    donorName: String(record.donorName || "").trim(),
    date: String(record.date || "").trim(),
    amount: String(record.amount || "").trim(),
  };
}

async function postJson(url: string, payload: unknown): Promise<SheetWriteResponse> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify(payload),
    redirect: "follow",
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const text = await res.text();
  try {
    const data = JSON.parse(text) as SheetWriteResponse;
    if (data && data.ok === false) {
      const err = new Error(data.error || "Save failed") as Error & { code?: string };
      err.code = data.code;
      throw err;
    }
    return data || { ok: true };
  } catch (err) {
    if (err instanceof SyntaxError) return { ok: true };
    throw err;
  }
}

export async function postDonation(url: string, form: DonationForm): Promise<SheetWriteResponse> {
  return postJson(url, donationPayload(form));
}

export async function updateDonation(
  url: string,
  form: DonationForm,
  match: DonationMatch,
): Promise<SheetWriteResponse> {
  return postJson(url, {
    action: "update",
    matchTimestamp: match.timestamp,
    matchDonorName: match.donorName,
    matchDate: match.date,
    matchAmount: match.amount,
    ...donationPayload(form),
  });
}

export async function backendSupportsUpdate(url: string): Promise<boolean> {
  const data = await fetchDonations(url);
  return data.supportsUpdate === true;
}

function sameAmount(a: string, b: string): boolean {
  const left = String(a || "").replace(/[$,\s]/g, "");
  const right = String(b || "").replace(/[$,\s]/g, "");
  if (!left || !right) return left === right;
  const ln = Number(left);
  const rn = Number(right);
  if (Number.isFinite(ln) && Number.isFinite(rn)) return ln.toFixed(2) === rn.toFixed(2);
  return left === right;
}

export function findSavedDonation(
  donations: DonationRecord[],
  form: DonationForm,
  timestamp?: string,
): DonationRecord | null {
  const payload = donationPayload(form);
  const wantedTimestamp = String(timestamp || "").trim();
  const hits = donations.filter((d) => {
    if (wantedTimestamp && String(d.timestamp || "").trim() !== wantedTimestamp) return false;
    return (
      String(d.donorName || "").trim() === payload.donorName &&
      String(d.date || "").trim() === payload.date &&
      sameAmount(String(d.amount || ""), payload.amount) &&
      String(d.address || "").trim() === payload.address &&
      String(d.phone || "").trim() === payload.phone &&
      String(d.email || "").trim() === payload.email &&
      String(d.paymentType || "").trim() === payload.paymentType &&
      String(d.description || "").trim() === payload.description
    );
  });
  return hits.length === 1 ? hits[0] : null;
}

export function sortNewest(donations: DonationRecord[]): DonationRecord[] {
  return [...donations].sort((a, b) => {
    const ta = Date.parse(a.timestamp || toISODate(a.date) || "") || 0;
    const tb = Date.parse(b.timestamp || toISODate(b.date) || "") || 0;
    return tb - ta;
  });
}

export function formToRecord(form: DonationForm, timestamp?: string): DonationRecord {
  return {
    id: `local-${Date.now()}`,
    timestamp: timestamp || new Date().toISOString(),
    date: formatDateMDY(form.date),
    donorName: form.donorName.trim(),
    address: form.address.trim(),
    phone: form.phone.trim(),
    email: form.email.trim(),
    amount: formatAmountPlain(form.amount),
    paymentType: form.paymentType,
    description: form.description.trim(),
    local: true,
  };
}

export function recordToForm(record: DonationRecord): DonationForm {
  const payment = PAYMENT_TYPES.includes(record.paymentType as PaymentType)
    ? (record.paymentType as PaymentType)
    : "Other";
  return {
    donorName: record.donorName,
    address: record.address,
    phone: record.phone,
    email: record.email,
    date: toISODate(record.date) || record.date,
    amount: record.amount,
    paymentType: payment,
    description: record.description,
  };
}

export function recordToSavedRef(record: DonationRecord): SavedDonationRef {
  return {
    timestamp: String(record.timestamp || "").trim(),
    donorName: String(record.donorName || "").trim(),
    date: String(record.date || "").trim(),
    amount: String(record.amount || "").trim(),
    address: String(record.address || "").trim(),
    phone: String(record.phone || "").trim(),
    email: String(record.email || "").trim(),
    paymentType: String(record.paymentType || "").trim(),
    description: String(record.description || "").trim(),
    local: record.local,
  };
}

export function formToSavedRef(form: DonationForm, timestamp: string, local?: boolean): SavedDonationRef {
  const payload = donationPayload(form);
  return {
    timestamp,
    ...payload,
    local,
  };
}
