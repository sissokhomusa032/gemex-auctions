import { Suspense } from "react";
import { AuthShell } from "@/components/auth/auth-shell";
import { getDictionary } from "@/lib/i18n";
import { RegisterForm } from "./forms";

export default async function RegisterPage({ params }: PageProps<"/[lang]/register">) {
  const { lang } = await params;
  const d = getDictionary(lang);
  return (
    <AuthShell wide title={d.auth.registerTitle}>
      <Suspense fallback={<div className="h-96 animate-pulse rounded-xl bg-surface" />}>
        <RegisterForm t={d.auth} lang={lang} />
      </Suspense>
    </AuthShell>
  );
}
