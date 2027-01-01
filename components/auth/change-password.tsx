"use client";

import { useState, useTransition } from "react";
import { changeOwnPassword, type PasswordResult } from "@/app/[lang]/account/actions";
import { PasswordEye } from "@/components/ui/icons";
import { isValid } from "@/lib/validation";

const words = {
  en: { title: "Change password", current: "Current password", next: "New password", save: "Save password", show: "Show password", hide: "Hide password",
    ok: "Your password was changed.", wrong: "The current password is not correct.", weak: "Use at least 8 characters with a capital letter, a small letter, a number and a symbol.", server: "We could not save. Try again." },
  sw: { title: "Badilisha nenosiri", current: "Nenosiri la sasa", next: "Nenosiri jipya", save: "Hifadhi nenosiri", show: "Onyesha nenosiri", hide: "Ficha nenosiri",
    ok: "Nenosiri lako limebadilishwa.", wrong: "Nenosiri la sasa si sahihi.", weak: "Tumia angalau herufi 8 zenye herufi kubwa, ndogo, namba na alama.", server: "Imeshindikana kuhifadhi. Jaribu tena." },
  zh: { title: "修改密码", current: "当前密码", next: "新密码", save: "保存密码", show: "显示密码", hide: "隐藏密码",
    ok: "密码已修改。", wrong: "当前密码不正确。", weak: "密码至少8位，需包含大写字母、小写字母、数字和符号。", server: "保存失败，请重试。" },
};

export function ChangePassword({ lang }: { lang: string }) {
  const w = words[lang as keyof typeof words] ?? words.en;
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [show, setShow] = useState(false);
  const [result, setResult] = useState<PasswordResult | null>(null);
  const [busy, start] = useTransition();

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!isValid.password(next)) return setResult("weak");
    start(async () => {
      const done = await changeOwnPassword(current, next).catch(() => "server" as const);
      setResult(done);
      if (done === "ok") {
        setCurrent("");
        setNext("");
      }
    });
  };

  return (
    <form onSubmit={submit} className="grid gap-3 rounded-xl border border-border bg-background p-5">
      <h2 className="text-lg font-semibold">{w.title}</h2>
      {([["current-password", w.current, current, setCurrent], ["new-password", w.next, next, setNext]] as const).map(([id, label, value, set]) => (
        <div key={id}>
          <label htmlFor={id} className="block font-semibold">{label}</label>
          <div className="relative mt-1">
            <input id={id} type={show ? "text" : "password"} autoComplete={id} required value={value} onChange={(e) => { set(e.target.value); setResult(null); }} className="field pr-12" />
            <PasswordEye show={show} label={show ? w.hide : w.show} toggle={() => setShow(!show)} />
          </div>
        </div>
      ))}
      {result && <p role="status" className={result === "ok" ? "text-success" : "text-danger"}>{w[result === "current" ? "wrong" : result]}</p>}
      <button className="btn justify-self-start" disabled={busy}>{w.save}</button>
    </form>
  );
}
