// Exact decimal money helpers shared by the server and browser. No floating-point arithmetic.
const AMOUNT_RE = /^\d{1,13}(\.\d{1,2})?$/;
const MAX_CENTS = 999999999999999n;

export function toCents(value: string): bigint {
  if (!AMOUNT_RE.test(value)) throw new Error("Invalid amount");
  const [whole, part = ""] = value.split(".");
  const result = BigInt(whole) * 100n + BigInt(part.padEnd(2, "0"));
  if (result > MAX_CENTS) throw new Error("Amount too large");
  return result;
}

export function fromCents(value: bigint): string {
  return `${value / 100n}.${String(value % 100n).padStart(2, "0")}`;
}

export function grouped(digits: string): string {
  return digits ? BigInt(digits).toLocaleString("en-US") : "";
}

// TZS with thousands separators, exact to the cent when fractional cents are present.
export function formatTzs(value: string | number | null | undefined, lang = "en"): string {
  if (value === null || value === undefined || value === "") return "—";
  const text = typeof value === "number" ? value.toFixed(2) : String(value);
  const [whole, part = ""] = text.split(".");
  const groupedWhole = new Intl.NumberFormat(lang === "zh" ? "en-US" : lang).format(BigInt(whole || "0"));
  const fraction = /[1-9]/.test(part) ? `.${part.replace(/0+$/, "")}` : "";
  return `TZS ${groupedWhole}${fraction}`;
}

export const validAmount = (value: string) => AMOUNT_RE.test(value);
