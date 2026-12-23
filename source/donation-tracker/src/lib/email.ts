import { formatAmountPlain } from "./format";

export const EMAIL_SUBJECT = "Thank you for your generous donation!";

export function emailPlain(donorName: string, amount: string): string {
  const name = donorName.trim() || "[Donor Name]";
  const amt = amount.trim() ? formatAmountPlain(amount) : "[Amount]";
  return `Dear ${name},

Thank you so much for your generous donation of $${amt} to our program! Your support is very appreciated as we work so hard to provide our students with scholarships, instruments and many performing and learning opportunities!
I would be honored to have you see our rehearsals and concerts, our rehearsals and concerts are always up to date on the register page of our website at www.npys.org.

Attached you will find our official donation letter. Our youth orchestra program is a 501(c)(3) organization, and all donations are 100% tax deductible.
Thank you again for your support of our program for being a partner in education with us. Your donation is one more step in the journey to delivering our students an even greater musical and artistic experience.

All the best,
Victor Fernandez`;
}

export function emailHtml(donorName: string, amount: string): string {
  const name = escapeHtml(donorName.trim() || "[Donor Name]");
  const amt = escapeHtml(amount.trim() ? formatAmountPlain(amount) : "[Amount]");
  return `<div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.5;color:#222;">
<p>Dear ${name},</p>
<p>Thank you so much for your generous donation of $${amt} to our program! Your support is very appreciated as we work so hard to provide our students with scholarships, instruments and many performing and learning opportunities!<br/>
I would be honored to have you see our rehearsals and concerts, our rehearsals and concerts are always up to date on the <a href="https://www.npys.org/registration">register page</a> of our website at <a href="https://www.npys.org">www.npys.org</a>.</p>
<p>Attached you will find our official donation letter. Our youth orchestra program is a 501(c)(3) organization, and all donations are 100% tax deductible.<br/>
Thank you again for your support of our program for being a partner in education with us. Your donation is one more step in the journey to delivering our students an even greater musical and artistic experience.</p>
<p>All the best,<br/>Victor Fernandez</p>
</div>`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export async function copyRich(html: string, plain: string): Promise<void> {
  if (navigator.clipboard && "write" in navigator.clipboard && window.ClipboardItem) {
    const item = new ClipboardItem({
      "text/html": new Blob([html], { type: "text/html" }),
      "text/plain": new Blob([plain], { type: "text/plain" }),
    });
    await navigator.clipboard.write([item]);
    return;
  }
  await navigator.clipboard.writeText(plain);
}

export async function copyText(text: string): Promise<void> {
  await navigator.clipboard.writeText(text);
}
