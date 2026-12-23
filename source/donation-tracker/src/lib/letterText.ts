import { formatAmountPlain, formatDateMDY } from "./format";
import { publicUrl } from "./publicUrl";
import type { DonationForm } from "./types";

export const LETTER_P2 =
  "We believe music transforms lives, and your generosity allows us to place instruments in the hands of students who need one. It is with deep appreciation that we thank you for being our partners in music education!";

export const LETTER_P3 =
  "The North Palm Youth Symphony is a 501(c)3 educational organization dedicated to providing a world class instrumental music instruction to students in an inclusive and positive environment. Your donation is tax deductible to the fullest extent of the law. No goods or services were provided in exchange for this donation. Please retain this receipt for end of year reporting of your gift.";

export const LETTER_P4 =
  "Thank you again for believing in and supporting our vision for transforming lives and our community. We look forward to seeing you in rehearsals and in concert!";

export const LETTER_FOOTER =
  "The North Palm Youth Symphony is a 501c3 educational organization dedicated to providing a world class instrumental music instruction to students in an inclusive and positive environment.";

export function letterThankYou(amount: string): string {
  return `Thank you very much for your donation of $${formatAmountPlain(amount)} to the North Palm Youth Symphony!`;
}

export function letterDateLine(date: string): string {
  return `Date: ${formatDateMDY(date)}`;
}

export function letterToLine(name: string): string {
  return `To: ${name.trim()},`;
}

export function letterFileBase(form: DonationForm): string {
  const safe = form.donorName
    .trim()
    .replace(/[^\w\s-]/g, "")
    .replace(/\s+/g, "_");
  return `NPYS_Donation_Letter_${safe || "Donor"}`;
}

async function fetchAsDataUrl(path: string): Promise<string> {
  const res = await fetch(path);
  const blob = await res.blob();
  return await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

async function fetchAsBase64(path: string): Promise<string> {
  const dataUrl = await fetchAsDataUrl(path);
  return dataUrl.split(",")[1] || "";
}

async function fetchAsUint8(path: string): Promise<Uint8Array> {
  const res = await fetch(path);
  return new Uint8Array(await res.arrayBuffer());
}

export const assets = {
  logoJpg: () => fetchAsDataUrl(publicUrl("npys-logo.jpg")),
  logoPng: () => fetchAsDataUrl(publicUrl("npys-logo-letter.png")),
  signature: () => fetchAsDataUrl(publicUrl("victor-signature.png")),
  logoBytes: () => fetchAsUint8(publicUrl("npys-logo-letter.png")),
  signatureBytes: () => fetchAsUint8(publicUrl("victor-signature.png")),
  fontRegular: () => fetchAsBase64(publicUrl("fonts/Arimo-Regular.ttf")),
  fontBold: () => fetchAsBase64(publicUrl("fonts/Arimo-Bold.ttf")),
  fontBoldItalic: () => fetchAsBase64(publicUrl("fonts/Arimo-BoldItalic.ttf")),
};
