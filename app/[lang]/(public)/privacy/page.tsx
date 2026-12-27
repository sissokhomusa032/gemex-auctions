import { getDictionary } from "@/lib/i18n";

export default async function PrivacyPage({ params }: PageProps<"/[lang]/privacy">) {
  const t = getDictionary((await params).lang).legal;
  return (
    <article className="mx-auto max-w-2xl space-y-4">
      <h1 className="font-display text-3xl">{t.privacyTitle}</h1>
      {t.privacy.map((line) => <p key={line}>{line}</p>)}
    </article>
  );
}
