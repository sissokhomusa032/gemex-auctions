import { getDictionary } from "@/lib/i18n";

export default async function TermsPage({ params }: PageProps<"/[lang]/terms">) {
  const t = getDictionary((await params).lang).legal;
  return (
    <article className="mx-auto max-w-2xl space-y-4">
      <h1 className="font-display text-3xl">{t.termsTitle}</h1>
      <p className="rounded-md bg-surface p-4 font-semibold text-danger">{t.draft}</p>
      {t.terms.map((line) => <p key={line}>{line}</p>)}
    </article>
  );
}
