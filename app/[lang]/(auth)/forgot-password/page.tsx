import { AuthShell } from "@/components/auth/auth-shell";
import { getDictionary } from "@/lib/i18n";
import { ResetForm } from "./form";

export default async function ForgotPasswordPage({ params }: PageProps<"/[lang]/forgot-password">) {
  const { lang } = await params;
  const d = getDictionary(lang);
  return (
    <AuthShell title={d.reset.title}>
      <ResetForm lang={lang} t={d.reset} auth={d.auth} email={d.account.email} />
    </AuthShell>
  );
}
