import { toISODate } from "./format";
import { sortNewest } from "./sheets";
import type { DonationRecord } from "./types";

export interface DonorGroup {
  key: string;
  displayName: string;
  email: string;
  email2: string;
  phone: string;
  phone2: string;
  address: string;
  latest: DonationRecord;
  donations: DonationRecord[];
}

/** Collapse extra spaces so "Pat  Sample" and "pat sample" count as one donor. */
export function normalizeDonorName(name: string): string {
  return String(name || "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}

export function displayDonorName(name: string): string {
  return String(name || "")
    .trim()
    .replace(/\s+/g, " ");
}

export function groupDonors(donations: DonationRecord[]): DonorGroup[] {
  const groups = new Map<string, DonorGroup>();
  for (const record of sortNewest(donations)) {
    const key = normalizeDonorName(record.donorName);
    if (!key) continue;
    const existing = groups.get(key);
    if (existing) {
      existing.donations.push(record);
      continue;
    }
    groups.set(key, {
      key,
      displayName: displayDonorName(record.donorName) || String(record.donorName || "").trim(),
      email: String(record.email || "").trim(),
      email2: String(record.email2 || "").trim(),
      phone: String(record.phone || "").trim(),
      phone2: String(record.phone2 || "").trim(),
      address: String(record.address || "").trim(),
      latest: record,
      donations: [record],
    });
  }
  return [...groups.values()];
}

export function donorMatchesQuery(donor: DonorGroup, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const haystack = [
    donor.displayName,
    donor.email,
    donor.email2,
    donor.phone,
    donor.phone2,
    donor.address,
    donor.latest.date,
    donor.latest.amount,
    toISODate(donor.latest.date),
    ...donor.donations.flatMap((d) => [d.email, d.email2, d.phone, d.phone2, d.date, d.amount, d.description]),
  ]
    .join(" ")
    .toLowerCase();
  return haystack.includes(q);
}
