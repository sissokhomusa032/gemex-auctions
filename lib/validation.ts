// Shared by the form (browser) and the server action.
export const clean = {
  name: (v: string) => v.trim(),
  phone: (v: string) => v.replace(/[\s-]/g, ""),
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
  phone: (v: string) => /^\+?\d{9,15}$/.test(v),
  email: (v: string) => v.length <= 190 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v),
  nida: (v: string) => /^\d{20}$/.test(v),
  password: (v: string) => Object.values(passwordRules).every((rule) => rule(v)),
};

export type Field = keyof typeof isValid;
