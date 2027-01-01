// Shared by the form (browser) and the server action.
export const clean = {
  name: (v: string) => v.trim(),
  phone: (v: string) => v.trim(),
  email: (v: string) => v.trim().toLowerCase(),
  nida: (v: string) => v.replace(/[\s-]/g, ""),
  password: (v: string) => v,
};

export const passwordRules = {
  length: (v: string) => v.length >= 8 && v.length <= 128,
  upper: (v: string) => /[A-Z]/.test(v),
  lower: (v: string) => /[a-z]/.test(v),
  number: (v: string) => /\d/.test(v),
  symbol: (v: string) => /[^A-Za-z0-9\s]/.test(v),
};

export const isValid = {
  name: (v: string) => v.length >= 3 && v.length <= 120,
  phone: (v: string) => /^0\d{9}$/.test(v),
  email: (v: string) => v.length <= 190 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v),
  nida: (v: string) => /^\d{20}$/.test(v),
  password: (v: string) => Object.values(passwordRules).every((rule) => rule(v)),
};

export type Field = keyof typeof isValid;

// Older accounts may hold the same number as +255... or 255..., so lookups match every spelling.
export const phoneVariants = (v: string) => [v, `+255${v.slice(1)}`, `255${v.slice(1)}`];
export const localPhone = (v: string) => v.replace(/^\+?255(?=\d{9}$)/, "0");

// A login identifier is an email when it has an @, otherwise it must be a phone number.
export const readIdentifier = (v: string) => (v.includes("@") ? clean.email(v) : clean.phone(v)).slice(0, 190);
export const isIdentifier = (v: string) => (v.includes("@") ? isValid.email(v) : isValid.phone(v));

// Only same-site paths are accepted, so a link cannot send people to another website.
export const safeNext = (v: string) => (/^\/(en|sw|zh)(\/[a-z0-9\-/]*)?$/i.test(v) ? v : "");
