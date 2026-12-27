"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { getDictionary } from "@/lib/i18n";

export default function NotFound() {
  const { lang } = useParams<{ lang: string }>();
  const t = getDictionary(lang).status;

  return (
    <div className="mx-auto max-w-xl text-center">
      <h1 className="font-display text-3xl">{t.missing}</h1>
      <Link href={`/${lang}`} className="btn mt-6">{t.home}</Link>
    </div>
  );
}
