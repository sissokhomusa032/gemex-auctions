import en from "@/locales/en.json";
import sw from "@/locales/sw.json";
import zh from "@/locales/zh.json";

export const locales = ["en", "sw", "zh"] as const;
export type Locale = (typeof locales)[number];
export type Dictionary = typeof en;
export const localeNames: Record<Locale, string> = { en: "English", sw: "Kiswahili", zh: "中文" };

const dictionaries: Record<Locale, Dictionary> = { en, sw, zh };

export const isLocale = (value: string): value is Locale =>
  (locales as readonly string[]).includes(value);

export const getDictionary = (value: string): Dictionary =>
  dictionaries[isLocale(value) ? value : "en"];
