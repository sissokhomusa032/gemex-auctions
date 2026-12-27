import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Icon } from "@/components/ui/icons";
import { getDictionary } from "@/lib/i18n";

const sections = ["live", "attendees", "analytics", "notifications"] as const;

export function generateStaticParams() {
  return sections.map((section) => ({ section }));
}

async function ComingSoon({ params }: { params: PageProps<"/[lang]/auctioneer/soon/[section]">["params"] }) {
  const { lang, section } = await params;
  const key = sections.find((s) => s === section);
  if (!key) notFound();
  const t = getDictionary(lang).dashboard;

  return (
    <section className="rise mx-auto grid max-w-2xl justify-items-center rounded-xl border border-border bg-background px-6 py-16 text-center shadow-sm">
      <span className="grid size-16 place-content-center rounded-lg bg-surface text-primary-strong">
        <Icon name={key} className="size-8" />
      </span>
      <h1 className="mt-5 font-display text-3xl">{t[key]}</h1>
      <p className="mt-3 rounded-md bg-primary/15 px-3 py-1 text-sm font-bold uppercase tracking-wider text-primary-strong">{t.comingSoon}</p>
      <p className="mt-4 max-w-sm text-muted">{t.comingSoonText}</p>
      <Link href={`/${lang}/auctioneer`} className="btn mt-6">{t.home}</Link>
    </section>
  );
}

export default function ComingSoonPage({ params }: PageProps<"/[lang]/auctioneer/soon/[section]">) {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-xl bg-background" />}>
      <ComingSoon params={params} />
    </Suspense>
  );
}
