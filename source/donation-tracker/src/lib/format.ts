export function parseAmount(value: string): number {
  const n = Number(String(value).replace(/[^0-9.]/g, ""));
  return Number.isFinite(n) ? n : 0;
}

export function formatCurrency(value: string | number): string {
  const n = typeof value === "number" ? value : parseAmount(value);
  return n.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function formatAmountPlain(value: string | number): string {
  const n = typeof value === "number" ? value : parseAmount(value);
  return n.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function formatDateMDY(isoOrAny: string): string {
  if (!isoOrAny) return "";
  const iso = isoOrAny.includes("/")
    ? (() => {
        const [m, d, y] = isoOrAny.split("/");
        return `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
      })()
    : isoOrAny.slice(0, 10);
  const [y, m, d] = iso.split("-");
  if (!y || !m || !d) return isoOrAny;
  return `${m}/${d}/${y}`;
}

export function toISODate(value: string): string {
  if (!value) return "";
  if (/^\d{4}-\d{2}-\d{2}/.test(value)) return value.slice(0, 10);
  if (/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(value)) {
    const [m, d, y] = value.split("/");
    return `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
  }
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return value;
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, "0");
  const day = String(dt.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function sanitizeFileName(name: string): string {
  const cleaned = name
    .trim()
    .replace(/[^\w\s-]/g, "")
    .replace(/\s+/g, "_");
  return cleaned || "Donor";
}

export function maskAmountInput(raw: string): string {
  const digits = raw.replace(/[^\d.]/g, "");
  const parts = digits.split(".");
  const whole = parts[0] || "";
  const frac = parts.length > 1 ? parts.slice(1).join("").slice(0, 2) : undefined;
  if (!whole && frac === undefined) return "";
  const withCommas = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  if (frac !== undefined) return `$${withCommas}.${frac}`;
  return `$${withCommas}`;
}
