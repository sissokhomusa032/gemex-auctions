"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { PasswordEye } from "@/components/ui/icons";
import type { Dictionary } from "@/lib/i18n";
import { passwordRules } from "@/lib/validation";
import { changePassword, requestCode, type ResetState } from "./actions";

type Props = { lang: string; t: Dictionary["reset"]; auth: Dictionary["auth"]; email: string };

function Steps({ lang, t, auth, email: emailLabel, restart }: Props & { restart: () => void }) {
  const [asked, ask, asking] = useActionState<ResetState, FormData>(requestCode, { step: "email" });
  const [changed, change, changing] = useActionState<ResetState, FormData>(changePassword, { step: "code" });
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const back = <Link href={`/${lang}/login`} className="block text-center text-primary-strong underline">{t.back}</Link>;

  if (changed.step === "done") {
    return (
      <div className="space-y-4">
        <p role="status" className="text-success">{t.done}</p>
        <Link href={`/${lang}/login`} className="btn w-full">{t.back}</Link>
      </div>
    );
  }
  if (asked.step === "email") {
    return (
      <form action={ask} className="space-y-4">
        <input type="hidden" name="lang" value={lang} />
        <p className="text-muted">{t.intro}</p>
        <label className="block font-semibold">
          {emailLabel}
          <input name="email" type="email" autoComplete="email" placeholder="name@example.com" required value={email} onChange={(e) => setEmail(e.target.value)} className="field mt-1 font-normal" />
        </label>
        {asked.error && <p role="alert" className="text-danger">{t.errors[asked.error]}</p>}
        <button className="btn w-full" disabled={asking}>{t.send}</button>
        {back}
      </form>
    );
  }
  return (
    <form action={change} className="space-y-4">
      <input type="hidden" name="email" value={email} />
      <p role="status" className="text-muted">{t.sent}</p>
      <label className="block font-semibold">
        {t.code}
        <input name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} required value={code} onChange={(e) => setCode(e.target.value)} className="field mt-1 text-center text-2xl tracking-[.5em]" />
      </label>
      <div>
        <label htmlFor="password" className="block font-semibold">{t.password}</label>
        <div className="relative mt-1">
          <input id="password" name="password" type={show ? "text" : "password"} autoComplete="new-password" required value={password} onChange={(e) => setPassword(e.target.value)} className="field pr-12 font-normal" />
          <PasswordEye show={show} label={show ? auth.hide : auth.show} toggle={() => setShow(!show)} />
        </div>
      </div>
      <ul className="space-y-1 text-sm">
        {(Object.keys(passwordRules) as (keyof typeof passwordRules)[]).map((rule) => {
          const ok = passwordRules[rule](password);
          return (
            <li key={rule} className={`flex items-center gap-2 ${ok ? "text-success" : "text-muted"}`}>
              <span aria-hidden="true" className={`size-2 rounded-sm ${ok ? "bg-success" : "bg-border"}`} /> {auth.rules[rule]}
            </li>
          );
        })}
      </ul>
      {changed.error && <p role="alert" className="text-danger">{t.errors[changed.error]}</p>}
      <button className="btn w-full" disabled={changing}>{t.save}</button>
      <button type="button" onClick={restart} className="block w-full text-center text-primary-strong underline">{t.again}</button>
      {back}
    </form>
  );
}

export function ResetForm(props: Props) {
  // A new key starts the two steps again.
  const [round, setRound] = useState(0);
  return <Steps key={round} {...props} restart={() => setRound(round + 1)} />;
}
