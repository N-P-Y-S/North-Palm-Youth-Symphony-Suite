import type { DonationForm, DonationRecord } from "./types";
import { formatAmountPlain, formatDateMDY, toISODate } from "./format";

export interface SheetGetResponse {
  ok: boolean;
  name?: string;
  sheetTitle?: string;
  donations?: DonationRecord[];
  error?: string;
}

export async function fetchDonations(url: string): Promise<SheetGetResponse> {
  const res = await fetch(url, { method: "GET", redirect: "follow" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = (await res.json()) as SheetGetResponse;
  return data;
}

export async function testSheetConnection(url: string): Promise<boolean> {
  const data = await fetchDonations(url);
  if (!data || data.ok !== true) return false;
  const title = data.sheetTitle || data.name;
  if (title && title !== "NPYS Donation Tracker") return false;
  return Array.isArray(data.donations) && title === "NPYS Donation Tracker";
}

export async function postDonation(url: string, form: DonationForm): Promise<void> {
  const payload = {
    date: formatDateMDY(form.date),
    donorName: form.donorName.trim(),
    address: form.address.trim(),
    phone: form.phone.trim(),
    email: form.email.trim(),
    amount: formatAmountPlain(form.amount),
    paymentType: form.paymentType,
    description: form.description.trim(),
  };
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify(payload),
    redirect: "follow",
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const text = await res.text();
  try {
    const data = JSON.parse(text) as { ok?: boolean; error?: string };
    if (data && data.ok === false) throw new Error(data.error || "Save failed");
  } catch (err) {
    if (err instanceof SyntaxError) return;
    throw err;
  }
}

export function sortNewest(donations: DonationRecord[]): DonationRecord[] {
  return [...donations].sort((a, b) => {
    const ta = Date.parse(a.timestamp || toISODate(a.date) || "") || 0;
    const tb = Date.parse(b.timestamp || toISODate(b.date) || "") || 0;
    return tb - ta;
  });
}

export function formToRecord(form: DonationForm): DonationRecord {
  return {
    id: `local-${Date.now()}`,
    timestamp: new Date().toISOString(),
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
