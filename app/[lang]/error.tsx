"use client";

import { useParams } from "next/navigation";
import { useEffect } from "react";
import { getDictionary } from "@/lib/i18n";

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  const { lang } = useParams<{ lang: string }>();
  const t = getDictionary(lang).status;
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div role="alert" className="mx-auto max-w-xl text-center">
      <h1 className="font-display text-3xl">{t.error}</h1>
      <button type="button" className="btn mt-6" onClick={() => retry()}>{t.retry}</button>
    </div>
  );
}
