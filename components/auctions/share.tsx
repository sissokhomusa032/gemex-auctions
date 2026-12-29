"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import type { InviteResult } from "@/app/[lang]/(public)/auctions/[id]/invite-actions";

const text = {
  en: { title: "Share this auction", copy: "Copy link", copied: "Link copied", email: "Email", more: "More", invite: "Invite someone by email", send: "Send invitation", signIn: "Sign in to send an invitation", sent: "Invitation on its way.", already: "You have already invited this person.", limit: "Too many invitations. Try again later.", invalid: "Check the email address." },
  sw: { title: "Shiriki mnada huu", copy: "Nakili kiungo", copied: "Kiungo kimenakiliwa", email: "Barua pepe", more: "Zaidi", invite: "Alika mtu kwa barua pepe", send: "Tuma mwaliko", signIn: "Ingia ili utume mwaliko", sent: "Mwaliko unatumwa.", already: "Tayari umemwalika mtu huyu.", limit: "Mialiko ni mingi mno. Jaribu baadaye.", invalid: "Hakiki barua pepe." },
  zh: { title: "分享本场拍卖", copy: "复制链接", copied: "链接已复制", email: "邮件", more: "更多", invite: "通过邮件邀请他人", send: "发送邀请", signIn: "登录后发送邀请", sent: "邀请正在发送。", already: "您已邀请过此人。", limit: "邀请过多，请稍后再试。", invalid: "请检查邮箱地址。" },
};

type Props = {
  lang: string; title: string; url: string; loginHref: string | null; canInvite: boolean;
  invite: (previous: InviteResult, form: FormData) => Promise<InviteResult>;
};

export function Share({ lang, title, url, loginHref, canInvite, invite }: Props) {
  const t = text[lang as keyof typeof text] ?? text.en;
  const [copied, setCopied] = useState(false);
  const [result, action, pending] = useActionState(invite, null);
  const message = encodeURIComponent(`${title} ${url}`);
  const button = "rounded-lg border border-border px-4 py-2 text-sm font-semibold hover:bg-surface";

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  // Opens the phone's own share menu; where there is none, the link is copied.
  const share = async () => {
    if (!navigator.share) return copy();
    await navigator.share({ title, url }).catch(() => {});
  };

  return (
    <section className="mt-4 grid gap-3 rounded-2xl border border-border p-4">
      <h2 className="font-semibold">{t.title}</h2>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={button} onClick={copy}>{copied ? t.copied : t.copy}</button>
        <a className={button} href={`https://wa.me/?text=${message}`} target="_blank" rel="noreferrer">WhatsApp</a>
        <a className={button} href={`mailto:?subject=${encodeURIComponent(title)}&body=${message}`}>{t.email}</a>
        <button type="button" className={button} onClick={share}>{t.more}</button>
      </div>
      {loginHref ? <Link href={loginHref} className="nav-link">{t.signIn}</Link> : canInvite && (
        <form action={action} className="flex flex-wrap gap-2">
          <input type="email" name="email" required maxLength={190} placeholder={t.invite} aria-label={t.invite}
            className="min-w-0 flex-1 rounded-lg border border-border bg-background px-3 py-2" />
          <button type="submit" className="btn" disabled={pending}>{t.send}</button>
          {result && <p role="status" className="w-full text-sm">{t[result]}</p>}
        </form>
      )}
    </section>
  );
}
