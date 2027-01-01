"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useActionState, useEffect, useState } from "react";
import type { Dictionary } from "@/lib/i18n";
import { isIdentifier, readIdentifier } from "@/lib/validation";
import { signIn, type LoginState } from "./actions";

type Props = { lang: string; t: Dictionary["account"]; register: string };

export function LoginForm({ lang, t, register }: Props) {
  const [state, action, pending] = useActionState<LoginState, FormData>(signIn, {});
  const next = useSearchParams().get("next") ?? "";
  const [identifier, setIdentifier] = useState("");
  const [invalid, setInvalid] = useState(false);
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [place, setPlace] = useState({ status: "not_answered", latitude: "", longitude: "" });

  // The browser asks the person for permission. Login works whatever they answer.
  useEffect(() => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => setPlace({ status: "granted", latitude: String(coords.latitude), longitude: String(coords.longitude) }),
      (error) => setPlace({ status: error.code === error.PERMISSION_DENIED ? "denied" : "unavailable", latitude: "", longitude: "" }),
      { timeout: 10000 },
    );
  }, []);

  return (
    <form action={action} noValidate className="space-y-4"
      onSubmit={(e) => {
        const bad = !isIdentifier(readIdentifier(identifier));
        setInvalid(bad);
        if (bad) e.preventDefault();
      }}>
      <input type="hidden" name="lang" value={lang} />
      <input type="hidden" name="next" value={next} />
      <input type="hidden" name="locationStatus" value={place.status} />
      <input type="hidden" name="latitude" value={place.latitude} />
      <input type="hidden" name="longitude" value={place.longitude} />
      <label className="block font-semibold">
        {t.identifier}
        <input name="identifier" type="text" autoComplete="username" autoCapitalize="none" placeholder={t.identifierHint} required value={identifier}
          onChange={(e) => { setIdentifier(e.target.value); setInvalid(false); }} aria-invalid={invalid || undefined} className="field mt-1 font-normal" />
      </label>
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label htmlFor="password" className="font-semibold">{t.password}</label>
          <Link href={`/${lang}/forgot-password`} className="text-sm text-primary-strong underline">{t.forgot}</Link>
        </div>
        <div className="relative mt-1">
          <input id="password" name="password" type={show ? "text" : "password"} autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} className="field pr-12" />
          <button type="button" onClick={() => setShow(!show)} aria-label={t.show} aria-pressed={show} className="absolute inset-y-0 right-0 px-4 text-muted transition hover:text-primary-strong">
            <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z" />
              <circle cx="12" cy="12" r="3" />
              {show && <path d="M4 4l16 16" />}
            </svg>
          </button>
        </div>
      </div>
      {(invalid || state.error) && <p role="alert" className="text-danger">{t.errors[invalid ? "identifier" : state.error!]}</p>}
      <button className="btn w-full" disabled={pending}>{t.signIn}</button>
      <p className="text-center">
        {t.noAccount}{" "}
        <Link href={`/${lang}/register${next ? `?next=${encodeURIComponent(next)}` : ""}`} className="font-semibold text-primary-strong underline">{register}</Link>
      </p>
    </form>
  );
}
