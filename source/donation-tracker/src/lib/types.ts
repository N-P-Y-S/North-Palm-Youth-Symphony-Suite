export type Theme = "light" | "dark";
export type Lang = "en" | "es";
export type Screen = "home" | "tracker" | "folders" | "settings";
export type PaymentType = "Wix" | "Zelle" | "Check" | "Other";

export interface DonationForm {
  donorName: string;
  address: string;
  phone: string;
  phone2: string;
  email: string;
  email2: string;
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
  phone2?: string;
  email: string;
  email2?: string;
  amount: string;
  paymentType: string;
  description: string;
  local?: boolean;
  /** Present when the sheet script sends Phone 1 / Email 1 under these names. */
  phone1?: string;
  email1?: string;
}

/** Identity of a donation already saved to the sheet or this device. */
export interface SavedDonationRef {
  timestamp: string;
  donorName: string;
  date: string;
  amount: string;
  address: string;
  phone: string;
  phone2: string;
  email: string;
  email2: string;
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
  phone2: "",
  email: "",
  email2: "",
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
