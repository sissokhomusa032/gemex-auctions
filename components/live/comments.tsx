"use client";

import { useState } from "react";
import { roomAction } from "@/app/[lang]/room-actions";
import { Avatar, button, clock, Glyph, pill, Switch, type Stage } from "@/components/live/shared";
import type { Dictionary } from "@/lib/i18n";
import type { RoomCommand } from "@/lib/room";

type Props = { stage: Stage; lang: string; r: Dictionary["room"]; refresh: () => void };

export function Comments({ stage, lang, r, refresh }: Props) {
  const { room, sessionId, status } = stage;
  const [tab, setTab] = useState<"comments" | "people">("comments");
  const [text, setText] = useState("");
  const [announcement, setAnnouncement] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const over = status === "completed" || status === "cancelled";

  async function send(c: RoomCommand) {
    setBusy(true);
    const done = await roomAction(sessionId, c).catch(() => false);
    setFailed(!done);
    setBusy(false);
    refresh();
    return done;
  }

  const link = "font-bold hover:underline disabled:opacity-40";
  const canWrite = !over && !room.chatBlocked && (room.commentsEnabled || room.canModerate);

  return (
    <section className="flex flex-1 flex-col gap-3 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2">
        <div className="flex gap-3">
          {!room.canModerate && <h2 className="font-display text-xl">{r.comments}</h2>}
          {room.canModerate && (["comments", "people"] as const).map((key) => (
            <button key={key} type="button" aria-pressed={tab === key} onClick={() => setTab(key)}
              className={`border-b-2 pb-1 text-sm font-bold ${tab === key ? "border-primary-strong text-primary-strong" : "border-transparent text-muted"}`}>
              {key === "comments" ? r.comments : `${r.participants} (${room.participants.length})`}
            </button>
          ))}
        </div>
        {room.isOwner && !over && (
          <span className="flex items-center gap-2 text-xs">{r.enabled}
            <Switch on={room.commentsEnabled} label={r.enabled} onChange={() => void send({ type: "comments", enabled: !room.commentsEnabled })} />
          </span>
        )}
      </div>

      {tab === "people" && room.canModerate ? (
        <ul className="max-h-[28rem] divide-y divide-border overflow-y-auto">
          {room.participants.map((p) => (
            <li key={p.userId} className="flex flex-wrap items-center gap-2 py-2 text-sm">
              <Avatar name={p.name} />
              <span className="min-w-0 flex-1">
                <span className="block break-words">{p.name}</span>
                <span className={`block text-xs ${p.blocked || p.chatBlocked ? "text-danger" : "text-muted"}`}>
                  {p.blocked ? r.blocked : p.chatBlocked ? r.chatBlocked : p.role === "moderator" ? r.moderator : r.viewer}
                  {p.joinedAt && ` · ${r.joined} ${clock(lang, p.joinedAt)}`}{!p.online && !p.blocked && ` · ${r.left}`}
                </span>
              </span>
              <button type="button" disabled={busy || over} className={`${link} text-xs text-primary-strong`}
                onClick={() => send({ type: "chatBlock", userId: p.userId, blocked: !p.chatBlocked })}>{p.chatBlocked ? r.unblockChat : r.blockChat}</button>
              <button type="button" disabled={busy || over} className={`${link} text-xs ${p.blocked ? "text-primary-strong" : "text-danger"}`}
                onClick={() => send({ type: "sessionBlock", userId: p.userId, blocked: !p.blocked })}>{p.blocked ? r.unblockSession : r.blockSession}</button>
            </li>
          ))}
        </ul>
      ) : (
        <>
          {room.pinned && (
            <div className="flex items-start justify-between gap-2 rounded-lg border-l-4 border-primary-strong bg-tint px-3 py-2">
              <div className="min-w-0">
                <span className="text-xs font-bold text-inverse">{r.pinned}</span>
                <p className="break-words text-sm">{room.pinned}</p>
              </div>
              {room.isOwner && !over && <button type="button" className={`${link} text-xs text-primary-strong`} onClick={() => send({ type: "pin", message: "" })}>{r.unpin}</button>}
            </div>
          )}
          {room.isOwner && !over && (
            <form className="flex gap-1" onSubmit={async (event) => {
              event.preventDefault();
              if (announcement.trim() && (await send({ type: "pin", message: announcement }))) setAnnouncement("");
            }}>
              <input value={announcement} maxLength={500} onChange={(event) => setAnnouncement(event.target.value)} placeholder={r.pinPlaceholder}
                aria-label={r.pinPlaceholder} className="min-w-0 flex-1 rounded-lg border border-border bg-surface px-3 py-2 text-sm" />
              <button className={`${button} border border-border bg-surface`} disabled={busy || !announcement.trim()}>{r.pin}</button>
            </form>
          )}
          {!room.commentsEnabled && <p className="border-y border-border py-3 text-center text-sm text-warning">{r.disabled}</p>}

          <ul className="flex max-h-[28rem] flex-col-reverse gap-3 overflow-y-auto">
            {[...room.comments].reverse().map((c) => (
              <li key={c.id} className="flex items-start gap-2">
                <Avatar name={c.name} />
                <div className="min-w-0 flex-1 text-sm">
                  <p className="break-words"><b className="mr-1">{c.name}{c.host ? ` · ${r.host}` : c.moderator ? ` · ${r.moderator}` : ""}</b>{c.message}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-muted">
                    <span className="tabular-nums">{clock(lang, c.at)}</span>
                    <button type="button" aria-label={r.like} aria-pressed={c.liked} disabled={busy || over}
                      className={`flex items-center gap-1 hover:text-primary-strong ${c.liked ? "font-bold text-primary-strong" : ""}`}
                      onClick={() => send({ type: "like", commentId: c.id })}><Glyph name="heart" className="size-3.5" />{c.likes}</button>
                    {room.canModerate && !over && (
                      <>
                        <button type="button" className={`${link} text-danger`} disabled={busy} onClick={() => send({ type: "remove", commentId: c.id })}>{r.remove}</button>
                        {!c.host && (
                          <button type="button" className={link} disabled={busy}
                            onClick={() => send({ type: "chatBlock", userId: c.userId, blocked: !c.chatBlocked })}>{c.chatBlocked ? r.unblockChat : r.blockChat}</button>
                        )}
                      </>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
          {room.comments.length === 0 && <p className="text-sm text-muted">{r.noComments}</p>}
          {room.chatBlocked && <p className={`${pill} text-danger`}>{r.chatBlockedSelf}</p>}

          {!over && (
            <form className="mt-auto flex flex-col gap-1 border-t border-border pt-3" onSubmit={async (event) => {
              event.preventDefault();
              if (text.trim() && (await send({ type: "comment", message: text }))) setText("");
            }}>
              <div className="flex gap-1">
                <input value={text} maxLength={500} disabled={!canWrite} onChange={(event) => setText(event.target.value)} placeholder={r.add}
                  aria-label={r.add} className="min-w-0 flex-1 rounded-full border border-border bg-surface px-4 py-2 text-sm disabled:opacity-50" />
                <button className={`${button} rounded-full bg-primary-strong px-4 text-on-primary`} disabled={!canWrite || busy || !text.trim()}>{r.post}</button>
              </div>
              <span className="text-right text-xs tabular-nums text-muted">{text.length} / 500</span>
              {failed && <p role="alert" className="text-sm text-danger">{r.postFailed}</p>}
            </form>
          )}
        </>
      )}
    </section>
  );
}
