"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useActionState, useEffect, useState } from "react";
import type { Dictionary } from "@/lib/i18n";
import { clean, isValid, passwordRules, type Field } from "@/lib/validation";
import { register, resend, verify, waitTime, type State } from "./actions";

type Props = { t: Dictionary["auth"]; lang: string };

const Message = ({ t, state }: { t: Dictionary["auth"]; state: State }) => (
  <>
    {state.error && <p role="alert" className="text-danger">{t.errors[state.error]}</p>}
    {state.notice && <p role="status" className="text-success">{t[state.notice]}</p>}
  </>
);

const fields = [
  ["name", "text", "name"],
  ["phone", "tel", "tel"],
  ["email", "email", "email"],
  ["nida", "text", "off"],
  ["password", "password", "new-password"],
] as const;

const Eye = ({ off }: { off: boolean }) => (
  <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z" />
    <circle cx="12" cy="12" r="3" />
    {off && <path d="M4 4l16 16" />}
  </svg>
);

export function RegisterForm({ t, lang }: Props) {
  const [state, action, pending] = useActionState(register, {});
  const next = useSearchParams().get("next") ?? "";
  const [values, setValues] = useState<Record<Field, string>>({ name: "", phone: "", email: "", nida: "", password: "" });
  const [touched, setTouched] = useState<Partial<Record<Field, boolean>>>({});
  const [show, setShow] = useState(false);
  const valid = (name: Field) => isValid[name](clean[name](values[name]));

  return (
    <form
      action={action}
      noValidate
      onSubmit={(event) => {
        const boxes = [...event.currentTarget.querySelectorAll<HTMLInputElement>("input[type=checkbox]")];
        setTouched({ name: true, phone: true, email: true, nida: true, password: true });
        if (!fields.every(([name]) => valid(name)) || !boxes.every((box) => box.checked)) {
          event.preventDefault();
          boxes.find((box) => !box.checked)?.reportValidity();
        }
      }}
      className="grid gap-x-5 gap-y-4 sm:grid-cols-2"
    >
      <input type="hidden" name="lang" value={lang} />
      <input type="hidden" name="next" value={next} />
      {fields.map(([name, type, auto]) => {
        const wrong = touched[name] && !valid(name);
        return (
          <div key={name} className={name === "password" ? "sm:col-span-2" : ""}>
            <label htmlFor={name} className="block font-semibold">{t.fields[name]}</label>
            <div className="relative mt-1">
              <input
                id={name}
                name={name}
                type={name === "password" && show ? "text" : type}
                autoComplete={auto}
                inputMode={name === "phone" ? "numeric" : undefined}
                maxLength={name === "phone" ? 10 : undefined}
                placeholder={name === "phone" ? "0756345282" : name === "email" ? "name@example.com" : undefined}
                value={values[name]}
                onChange={(e) => setValues({ ...values, [name]: name === "phone" ? e.target.value.replace(/\D/g, "") : e.target.value })}
                onBlur={() => setTouched({ ...touched, [name]: true })}
                aria-invalid={wrong || undefined}
                className={`field transition ${name === "password" ? "pr-12" : ""} ${wrong ? "!border-danger" : ""} ${valid(name) ? "!border-success" : ""}`}
              />
              {name === "password" && (
                <button type="button" onClick={() => setShow(!show)} aria-label={show ? t.hide : t.show} className="absolute inset-y-0 right-0 px-3 text-muted hover:text-primary-strong">
                  <Eye off={show} />
                </button>
              )}
            </div>
            {name === "password" ? (
              <ul className="mt-2 grid gap-x-5 gap-y-1 text-sm sm:grid-cols-2">
                {(Object.keys(passwordRules) as (keyof typeof passwordRules)[]).map((rule) => {
                  const ok = passwordRules[rule](values.password);
                  return (
                    <li key={rule} className={`flex items-center gap-2 ${ok ? "text-success" : wrong ? "text-danger" : "text-muted"}`}>
                      <span aria-hidden="true" className={`size-2 rounded-sm ${ok ? "bg-success" : "bg-border"}`} /> {t.rules[rule]}
                    </li>
                  );
                })}
              </ul>
            ) : (
              wrong && <p className="mt-1 text-sm text-danger">{t.errors[name]}</p>
            )}
          </div>
        );
      })}
      {(["terms", "truth"] as const).map((name) => (
        <label key={name} className="flex gap-3 sm:col-span-2">
          <input type="checkbox" name={name} required className="mt-1" />
          <span>
            {t[name]}{" "}
            {name === "terms" && (
              <>
                <Link href={`/${lang}/terms`} target="_blank" className="text-primary-strong underline">{t.termsLink}</Link>{" · "}
                <Link href={`/${lang}/privacy`} target="_blank" className="text-primary-strong underline">{t.privacyLink}</Link>
              </>
            )}
          </span>
        </label>
      ))}
      {(state.error || state.notice) && <div className="sm:col-span-2"><Message t={t} state={state} /></div>}
      <button className="btn w-full sm:col-span-2" disabled={pending}>{t.create}</button>
      <p className="text-center sm:col-span-2">
        {t.haveAccount}{" "}
        <Link href={`/${lang}/login${next ? `?next=${encodeURIComponent(next)}` : ""}`} className="font-semibold text-primary-strong underline">{t.goLogin}</Link>
      </p>
    </form>
  );
}

export function VerifyForm({ t, lang }: Props) {
  const [state, action, pending] = useActionState(verify, {});
  const [again, resendAction, resending] = useActionState(resend, {});
  const [until, setUntil] = useState<number | null>(null);
  const [left, setLeft] = useState(0);

  // The server decides the wait; ask again after every resend (and after a page refresh).
  useEffect(() => {
    waitTime().then((seconds) => {
      setLeft(seconds);
      setUntil(Date.now() + seconds * 1000);
    });
  }, [again]);

  useEffect(() => {
    if (until === null) return;
    const timer = setInterval(() => setLeft(Math.max(0, Math.ceil((until - Date.now()) / 1000))), 500);
    return () => clearInterval(timer);
  }, [until]);

  const clock = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
  return (
    <div className="space-y-4">
      <form action={action} className="space-y-4">
        <input type="hidden" name="lang" value={lang} />
        <label className="block font-semibold">
          {t.code}
          <input name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} required className="field mt-1 text-center text-2xl tracking-[.5em]" />
        </label>
        <Message t={t} state={state} />
        <button className="btn w-full" disabled={pending}>{t.verify}</button>
      </form>
      <form action={resendAction} className="space-y-2 text-center">
        <input type="hidden" name="lang" value={lang} />
        <button className="text-primary-strong underline disabled:text-muted disabled:no-underline" disabled={resending || until === null || left > 0}>
          {left > 0 ? <>{t.resendIn} <span className="tabular-nums font-semibold">{clock}</span></> : t.resend}
        </button>
        <Message t={t} state={again} />
      </form>
    </div>
  );
}
