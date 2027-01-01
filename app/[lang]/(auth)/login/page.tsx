import { Suspense } from "react";
import { AuthShell } from "@/components/auth/auth-shell";
import { ToDashboard } from "@/components/auth/to-dashboard";
import { getDictionary } from "@/lib/i18n";
import { LoginForm } from "./form";

export default async function LoginPage({ params }: PageProps<"/[lang]/login">) {
  const { lang } = await params;
  const d = getDictionary(lang);
  return (
    <AuthShell title={d.account.loginTitle}>
      <Suspense>
        <ToDashboard lang={lang} />
      </Suspense>
      <Suspense fallback={<div className="h-64 animate-pulse rounded-xl bg-surface" />}>
        <LoginForm lang={lang} t={d.account} register={d.common.register} />
      </Suspense>
    </AuthShell>
  );
}
