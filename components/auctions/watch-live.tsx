"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Room, RoomEvent, Track, type RemoteTrack } from "livekit-client";
import { useEffect, useRef, useState } from "react";
import { joinLive } from "@/app/[lang]/(public)/auctions/[id]/actions";

const words = {
  en: { live: "This auction is broadcasting now", join: "Join live", leave: "Leave", login: "Sign in to watch", wait: "Connecting…", closed: "The broadcast has ended.", failed: "Could not connect. Please try again.", sound: "Turn sound on" },
  sw: { live: "Mnada huu unarushwa moja kwa moja", join: "Jiunge moja kwa moja", leave: "Ondoka", login: "Ingia ili kutazama", wait: "Inaunganisha…", closed: "Matangazo yamekwisha.", failed: "Imeshindikana kuunganisha. Jaribu tena.", sound: "Washa sauti" },
  zh: { live: "本场拍卖正在直播", join: "观看直播", leave: "离开", login: "登录后观看", wait: "连接中…", closed: "直播已结束。", failed: "无法连接，请重试。", sound: "开启声音" },
};

export function WatchLive({ auctionId, lang, signedIn }: { auctionId: number; lang: string; signedIn: boolean }) {
  const t = words[lang as keyof typeof words] ?? words.en;
  const video = useRef<HTMLVideoElement>(null);
  const audio = useRef<HTMLAudioElement>(null);
  const room = useRef<Room | null>(null);
  const [state, setState] = useState<"idle" | "connecting" | "watching">("idle");
  const [problem, setProblem] = useState<"closed" | "failed" | null>(null);
  const [silent, setSilent] = useState(false);
  const here = usePathname();

  useEffect(() => () => void room.current?.disconnect(), []);

  async function join() {
    setProblem(null);
    setState("connecting");
    const next = new Room();
    room.current = next;
    next
      .on(RoomEvent.TrackSubscribed, (track: RemoteTrack) => {
        const element = track.kind === Track.Kind.Video ? video.current : audio.current;
        if (element) track.attach(element);
      })
      .on(RoomEvent.TrackUnsubscribed, (track: RemoteTrack) => void track.detach())
      .on(RoomEvent.AudioPlaybackStatusChanged, () => setSilent(!next.canPlaybackAudio))
      .on(RoomEvent.Disconnected, () => setState("idle"));
    try {
      const result = await joinLive(auctionId);
      if (!("token" in result) || !result.url || !result.token) {
        setProblem("error" in result && result.error === "closed" ? "closed" : "failed");
        return setState("idle");
      }
      await next.connect(result.url, result.token);
      setState("watching");
    } catch {
      setProblem("failed");
      setState("idle");
    }
  }

  return (
    <section className="mt-6 space-y-3 rounded-2xl border border-danger p-4">
      <p className="font-semibold text-danger">{t.live}</p>
      <video ref={video} autoPlay playsInline muted className={`aspect-video w-full rounded-lg bg-inverse object-contain ${state === "watching" ? "" : "hidden"}`} />
      <audio ref={audio} autoPlay />
      {problem && <p role="alert" className="text-danger">{t[problem]}</p>}
      <div className="flex flex-wrap gap-2">
        {!signedIn && <Link href={`/${lang}/login?next=${encodeURIComponent(here)}`} className="btn">{t.login}</Link>}
        {signedIn && state !== "watching" && <button type="button" className="btn" disabled={state === "connecting"} onClick={join}>{state === "connecting" ? t.wait : t.join}</button>}
        {state === "watching" && silent && <button type="button" className="btn" onClick={() => void room.current?.startAudio()}>{t.sound}</button>}
        {state === "watching" && <button type="button" className="rounded-lg border border-border px-4 py-3 font-semibold" onClick={() => void room.current?.disconnect()}>{t.leave}</button>}
      </div>
    </section>
  );
}
