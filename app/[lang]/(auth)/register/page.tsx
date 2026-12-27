import { AuthShell } from "@/components/auth/auth-shell";
import { getDictionary } from "@/lib/i18n";
import { RegisterForm } from "./forms";

export default async function RegisterPage({ params }: PageProps<"/[lang]/register">) {
  const { lang } = await params;
  const d = getDictionary(lang);
  return (
    <AuthShell wide title={d.auth.registerTitle}>
      <RegisterForm t={d.auth} lang={lang} />
    </AuthShell>
  );
}
