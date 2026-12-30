export type Theme = "light" | "dark";
export type Lang = "en" | "es";
export type Screen = "home" | "tracker" | "folders" | "settings";
export type PaymentType = "Wix" | "Zelle" | "Check" | "Other";

export interface DonationForm {
  donorName: string;
  address: string;
  phone: string;
  email: string;
  date: string;
  amount: string;
  paymentType: PaymentType;
  description: string;
}

export interface DonationRecord {
  id: string;
  timestamp: string;
  date: string;
  donorName: string;
  address: string;
  phone: string;
  email: string;
  amount: string;
  paymentType: string;
  description: string;
  local?: boolean;
}

/** Identity of a donation already saved to the sheet or this device. */
export interface SavedDonationRef {
  timestamp: string;
  donorName: string;
  date: string;
  amount: string;
  address: string;
  phone: string;
  email: string;
  paymentType: string;
  description: string;
  local?: boolean;
}

export interface GeneratedLetters {
  pdfBlob: Blob;
  docxBlob: Blob;
  pdfName: string;
  docxName: string;
}

export const PAYMENT_TYPES: PaymentType[] = ["Wix", "Zelle", "Check", "Other"];

export const EMPTY_FORM = (): DonationForm => ({
  donorName: "",
  address: "",
  phone: "",
  email: "",
  date: todayISO(),
  amount: "",
  paymentType: "Wix",
  description: "",
});

export function todayISO(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}
