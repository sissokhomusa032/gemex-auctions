"use client";

import { Room, RoomEvent, Track, type RemoteTrack } from "livekit-client";
import { useEffect, useRef, useState } from "react";
import { joinLive } from "@/app/[lang]/(public)/auctions/[id]/actions";
import { roomAction } from "@/app/[lang]/room-actions";
import type { AuctionInfo } from "@/components/auctioneer/control-room";
import { BidPanel } from "@/components/auctions/bid-panel";
import { Comments } from "@/components/live/comments";
import { LotView } from "@/components/live/lot-view";
import { button, clock, Glyph, lotNumber, money, pill, plain, useStage } from "@/components/live/shared";
import type { Dictionary } from "@/lib/i18n";

type Props = { auctionId: number; lang: string; auction: AuctionInfo; t: Dictionary["studio"]; r: Dictionary["room"]; labels: Dictionary["lots"] };

export function LiveViewer({ auctionId, lang, auction, t, r, labels }: Props) {
  const stageBox = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const audio = useRef<HTMLAudioElement>(null);
  const room = useRef<Room | null>(null);
  const videos = useRef(new Set<RemoteTrack>());
  const { stage, blocked, offline, refresh } = useStage(auctionId, lang);

  const [state, setState] = useState<"idle" | "connecting" | "watching">("idle");
  const [problem, setProblem] = useState<"closed" | "failed" | null>(null);
  const [silent, setSilent] = useState(false);
  const [halted, setHalted] = useState(false);
  const [volume, setVolume] = useState(80);
  const [count, setCount] = useState(0);
  const [seen, setSeen] = useState(false);
  const [now, setNow] = useState(0);

  const status = stage?.status;
  if (!seen && (status === "live" || status === "paused")) setSeen(true);

  useEffect(() => () => void room.current?.disconnect(), []);
  useEffect(() => {
    if (blocked) void room.current?.disconnect();
  }, [blocked]);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  // A shared screen takes the place of the camera until it stops.
  function paint() {
    const all = [...videos.current];
    const track = all.find((item) => item.source === Track.Source.ScreenShare) ?? all[0];
    if (track && video.current) track.attach(video.current);
  }

  async function join() {
    setProblem(null);
    setHalted(false);
    setState("connecting");
    const next = new Room();
    room.current = next;
    videos.current.clear();
    const people = () => setCount(1 + [...next.remoteParticipants.values()].filter((p) => p.identity.startsWith("viewer-")).length);
    next
      .on(RoomEvent.TrackSubscribed, (track: RemoteTrack) => {
        if (track.kind === Track.Kind.Video) { videos.current.add(track); paint(); }
        else if (audio.current) track.attach(audio.current);
      })
      .on(RoomEvent.TrackUnsubscribed, (track: RemoteTrack) => { track.detach(); videos.current.delete(track); paint(); })
      .on(RoomEvent.ParticipantConnected, people)
      .on(RoomEvent.ParticipantDisconnected, people)
      .on(RoomEvent.AudioPlaybackStatusChanged, () => setSilent(!next.canPlaybackAudio))
      .on(RoomEvent.Disconnected, () => { setState("idle"); setCount(0); });
    try {
      const result = await joinLive(auctionId);
      if (!("token" in result) || !result.url || !result.token) {
        setProblem("error" in result && result.error === "closed" ? "closed" : "failed");
        return setState("idle");
      }
      await next.connect(result.url, result.token);
      setState("watching");
      people();
      refresh();
    } catch {
      setProblem("failed");
      setState("idle");
    }
  }

  async function leave() {
    await room.current?.disconnect();
    if (stage) await roomAction(stage.sessionId, { type: "leave" }).catch(() => false);
    refresh();
  }

  function togglePlayback() {
    for (const element of [video.current, audio.current]) {
      if (halted) void element?.play().catch(() => {});
      else element?.pause();
    }
    setHalted(!halted);
  }

  function fullscreen() {
    // iPhones can only make the video element itself full screen.
    if (stageBox.current?.requestFullscreen) void stageBox.current.requestFullscreen();
    else (video.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null)?.webkitEnterFullscreen?.();
  }

  if (blocked) return <div data-live-room className="rounded-lg border border-danger p-6 text-danger" role="alert">{r.removed}</div>;
  const visible = stage && (status === "live" || status === "paused" || (seen && (status === "completed" || status === "cancelled")));
  if (!visible) return null;

  const { lot } = stage;
  const over = status === "completed" || status === "cancelled";
  const watching = state === "watching" ? count : stage.room.watching;
  const startedAt = stage.room.startedAt;
  const seconds = startedAt ? Math.max(0, Math.floor((now - Date.parse(startedAt)) / 1000)) : 0;
  const timer = [seconds / 3600, (seconds / 60) % 60, seconds % 60].map((n) => String(Math.floor(n)).padStart(2, "0")).join(":");
  const control = "rounded p-2 hover:text-primary disabled:opacity-40";

  return (
    <div data-live-room className="-mx-5 -my-12 bg-background lg:mx-0 lg:my-0">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3 sm:px-6">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 text-sm tabular-nums text-muted">
            <span className={`${pill} uppercase ${status === "live" ? "bg-danger text-on-primary" : "bg-surface"}`}>{t[stage.status]}</span>
            {auction.location}{startedAt && ` · ${r.started} ${clock(lang, startedAt)} EAT`} · {watching} {r.watching}
          </p>
          <h1 className="mt-1 break-words font-display text-[26px] leading-8">{auction.title}</h1>
        </div>
        {state === "watching" && <button type="button" className={`${plain} hover:border-danger hover:text-danger`} onClick={leave}>{r.leave}</button>}
      </header>

      {(status === "paused" || offline) && (
        <p role="status" className="border-b border-warning bg-warning-soft px-4 py-2 text-warning sm:px-6">{offline ? r.reconnecting : r.hostPaused}</p>
      )}

      <div className="flex flex-col lg:grid lg:grid-cols-12">
        <div className="contents lg:col-span-8 lg:flex lg:flex-col lg:border-r lg:border-border">
          <section ref={stageBox} className="order-1 flex flex-col justify-center bg-stage text-on-inverse">
            <div className="relative aspect-video w-full">
              <video ref={video} autoPlay playsInline muted className={`h-full w-full object-contain ${state === "watching" ? "" : "invisible"}`} />
              <audio ref={audio} autoPlay />
              {state === "watching" && status === "live" && (
                <p className="absolute left-3 top-3 flex gap-2">
                  <span className={`${pill} bg-danger`}>{t.live}</span>
                  {startedAt && now > 0 && <span className={`${pill} bg-stage tabular-nums`}>{timer}</span>}
                </p>
              )}
              {(state !== "watching" || halted) && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-stage/75 p-4 text-center">
                  {halted && state === "watching" ? (
                    <>
                      <p className="font-display text-xl">{r.playbackPaused}</p>
                      <button type="button" className={`${button} bg-danger px-6`} onClick={togglePlayback}>{r.returnLive}</button>
                    </>
                  ) : status === "live" ? (
                    <button type="button" className={`${button} bg-danger px-6`} disabled={state === "connecting"} onClick={join}>
                      <Glyph name="play" />{state === "connecting" ? t.connecting : r.join}
                    </button>
                  ) : <p className="font-display text-xl">{over ? t[stage.status] : r.waiting}</p>}
                  {problem && <p role="alert">{t[problem]}</p>}
                </div>
              )}
            </div>
            <div className="flex items-center justify-between gap-3 px-4 py-1">
              <div className="flex min-w-0 items-center gap-2">
                <button type="button" aria-label={halted ? r.play : r.pausePlayback} disabled={state !== "watching"} className={control} onClick={togglePlayback}>
                  <Glyph name={halted ? "play" : "pause"} className="size-5" />
                </button>
                <Glyph name="volume" className="size-5" />
                <input type="range" min={0} max={100} value={volume} aria-label={r.volume} className="w-24 accent-primary" onChange={(event) => {
                  const value = Number(event.target.value);
                  setVolume(value);
                  if (audio.current) audio.current.volume = value / 100;
                }} />
                {silent && state === "watching" && <button type="button" className={`${button} bg-inverse`} onClick={() => void room.current?.startAudio()}>{r.sound}</button>}
                {lot && <span className="truncate text-xs opacity-90">{t.presenting}: {lotNumber(lot.number)}</span>}
              </div>
              <button type="button" aria-label={r.fullscreen} className={control} onClick={fullscreen}><Glyph name="full" className="size-5" /></button>
            </div>
          </section>

          <section className="order-2 border-b border-border p-4 sm:p-6">
            {lot ? <LotView key={lot.id} lot={lot} presenting lang={lang} t={t} r={r} labels={labels} /> : <p className="text-muted">{r.noLot}</p>}
          </section>

          <section className="order-4 border-b border-border p-4 sm:p-6">
            <h2 className="mb-2 font-display text-xl">{r.about}</h2>
            {auction.bannerId && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={`/api/media/${auction.bannerId}`} alt="" className="mb-3 aspect-[16/6] w-full rounded-lg object-cover" />
            )}
            <p className="text-sm text-muted">{auction.date}{auction.category && ` · ${auction.category}`}</p>
            <p className="mt-2 whitespace-pre-line break-words">{auction.description}</p>
          </section>

          <section className="order-5 p-4 sm:p-6">
            <h2 className="mb-3 font-display text-xl">{r.progress}</h2>
            <ul className="divide-y divide-border">
              {stage.room.lots.map((item) => (
                <li key={item.id} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
                  <span className="min-w-0 break-words"><b className="mr-3 tabular-nums">{lotNumber(item.number)}</b>{item.name} · {item.category}</span>
                  <span className={`tabular-nums ${lot?.id === item.id || item.outcome === "sold" ? "text-success" : "text-muted"}`}>
                    {item.outcome === "sold" ? t.sold : item.outcome === "unsold" ? t.unsold
                      : lot?.id === item.id ? (item.open ? `${t.presenting} · ${t.open}` : t.presenting) : `${r.upcoming} · ${money(lang, item.startingPrice)}`}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </div>

        <div className="contents lg:col-span-4 lg:flex lg:flex-col">
          <div className="order-3"><BidPanel stage={stage} host={false} lang={lang} t={t} r={r} refresh={refresh} /></div>
          <div className="order-6 flex flex-1 flex-col"><Comments stage={stage} lang={lang} r={r} refresh={refresh} /></div>
        </div>
      </div>
    </div>
  );
}
