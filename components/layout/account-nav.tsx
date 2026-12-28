"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { logout } from "@/app/[lang]/(auth)/login/actions";

type Props = { lang: string; t: { login: string; register: string; logout: string } };

export function AccountNav({ lang, t }: Props) {
  const pathname = usePathname();
  const router = useRouter();
  const [name, setName] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/session", { method: "POST" })
      .then((response) => response.json())
      .then((data: { name: string | null }) => setName(data.name))
      .catch(() => setName(null));
  }, [pathname]);

  if (!name) {
    return (
      <>
        <Link href={`/${lang}/login`} className="nav-link">{t.login}</Link>
        <Link href={`/${lang}/register`} className="btn !py-2">{t.register}</Link>
      </>
    );
  }
  return (
    <>
      <Link href={`/${lang}/account`} className="max-w-40 truncate font-semibold hover:text-primary-strong">{name}</Link>
      <button type="button" className="btn !py-2" onClick={() => logout().then(() => { setName(null); router.replace(`/${lang}`); router.refresh(); })}>
        {t.logout}
      </button>
    </>
  );
}
