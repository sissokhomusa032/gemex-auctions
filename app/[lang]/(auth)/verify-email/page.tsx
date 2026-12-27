import { AuthShell } from "@/components/auth/auth-shell";
import { getDictionary } from "@/lib/i18n";
import { VerifyForm } from "../register/forms";

export default async function VerifyPage({ params }: PageProps<"/[lang]/verify-email">) {
  const { lang } = await params;
  const d = getDictionary(lang);
  return (
    <AuthShell title={d.auth.verifyTitle}>
      <p className="mb-5 text-muted">{d.auth.verifyText}</p>
      <VerifyForm t={d.auth} lang={lang} />
    </AuthShell>
  );
}
