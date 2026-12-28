"use client";

import { Room, RoomEvent, Track, type RemoteTrack } from "livekit-client";
import { useEffect, useRef, useState } from "react";
import { joinLive } from "@/app/[lang]/(public)/auctions/[id]/actions";
import { roomAction } from "@/app/[lang]/room-actions";
import { BidHistory, NowSelling } from "@/components/live/now-selling";
import { button, Glyph, lotLabel, money, pill, plain, useElapsed, useStage, type AuctionInfo } from "@/components/live/shared";
import type { Dictionary } from "@/lib/i18n";

type Props = { auctionId: number; lang: string; auction: AuctionInfo; t: Dictionary["studio"]; r: Dictionary["room"] };

function beep() {
  const context = new AudioContext();
  const tone = context.createOscillator();
  const volume = context.createGain();
  volume.gain.value = 0.08;
  tone.frequency.value = 880;
  tone.connect(volume).connect(context.destination);
  tone.start();
  tone.stop(context.currentTime + 0.15);
  tone.onended = () => void context.close();
}

export function ViewerRoom({ auctionId, lang, auction, t, r }: Props) {
  const stageBox = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const audio = useRef<HTMLAudioElement>(null);
  const room = useRef<Room | null>(null);
  const videos = useRef(new Set<RemoteTrack>());
  const { stage, blocked, offline, refresh } = useStage(auctionId, lang);
  const duration = useElapsed(stage?.room.startedAt);

  const [state, setState] = useState<"idle" | "connecting" | "watching">("idle");
  const [problem, setProblem] = useState<"closed" | "failed" | null>(null);
  const [silent, setSilent] = useState(false);
  const [halted, setHalted] = useState(false);
  const [volume, setVolume] = useState(80);
  const [count, setCount] = useState(0);
  const [seen, setSeen] = useState(false);
  const [sound, setSound] = useState(false);
  const heard = useRef<number | null>(null);

  const status = stage?.status;
  if (!seen && (status === "live" || status === "paused")) setSeen(true);
  const highest = stage?.bidding?.bids[0]?.amount ?? 0;

  useEffect(() => () => void room.current?.disconnect(), []);
  useEffect(() => {
    if (blocked) void room.current?.disconnect();
  }, [blocked]);
  useEffect(() => {
    if (sound && heard.current !== null && highest > heard.current) beep();
    heard.current = highest;
  }, [highest, sound]);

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
  const control = "rounded p-2 hover:text-primary disabled:opacity-40";
  const items = [
    ...stage.room.lots.map((item) => ({ ...item, source: "lot" as const })),
    ...stage.room.manual.map((item) => ({ ...item, source: "manual" as const, name: r.manualItem })),
  ];

  return (
    <div data-live-room className="@container w-full">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
        <div className="min-w-0">
          <h1 className="break-words font-display text-2xl">{auction.title}</h1>
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm tabular-nums text-muted">
            <span className={`${pill} uppercase ${status === "live" ? "bg-danger text-on-primary" : "bg-surface"}`}>{t[stage.status]}</span>
            <span>{auction.location}</span>
            <span>{r.viewers}: {watching}</span>
            {duration && !over && <span>{r.duration}: {duration}</span>}
          </p>
        </div>
        {state === "watching" && <button type="button" className={plain} onClick={leave}>{r.leave}</button>}
      </header>

      {(status === "paused" || offline) && (
        <p role="status" className="mt-4 rounded-lg bg-warning-soft px-4 py-2 text-warning">{offline ? r.reconnecting : r.hostPaused}</p>
      )}

      <div className="mt-4 flex flex-col gap-4 @4xl:grid @4xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] @4xl:items-start">
        <div className="contents @4xl:flex @4xl:flex-col @4xl:gap-4">
          <section ref={stageBox} aria-label={r.broadcast} className="order-1 flex flex-col justify-center overflow-hidden rounded-lg bg-stage text-on-inverse">
            <div className="relative aspect-video w-full">
              <video ref={video} autoPlay playsInline muted className={`h-full w-full object-contain ${state === "watching" ? "" : "invisible"}`} />
              <audio ref={audio} autoPlay />
              {lot && <p className="absolute left-3 top-3 rounded-lg bg-stage px-3 py-1 text-sm font-bold">{lotLabel(lot.number)}</p>}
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
            <div className="flex flex-wrap items-center justify-between gap-3 px-3 py-1">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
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
                <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={sound} onChange={() => setSound(!sound)} />{r.bidSound}</label>
              </div>
              <button type="button" aria-label={r.fullscreen} className={control} onClick={fullscreen}><Glyph name="full" className="size-5" /></button>
            </div>
          </section>

          {lot?.source === "lot" && (
            <section className="order-3">
              <h2 className="break-words font-display text-2xl">{lot.name}</h2>
              {lot.media.length > 0 && (
                <div className="mt-2 flex gap-3 overflow-x-auto">
                  {lot.media.map((item) => item.mime.startsWith("video/")
                    ? <video key={item.id} src={`/api/media/${item.id}`} controls preload="metadata" className="h-48 rounded-lg" />
                    // eslint-disable-next-line @next/next/no-img-element
                    : <img key={item.id} src={`/api/media/${item.id}`} alt={lot.name ?? ""} className="h-48 rounded-lg object-cover" />)}
                </div>
              )}
              <p className="mt-2 whitespace-pre-line break-words">{lot.description}</p>
              {lot.specifications && (
                <>
                  <h3 className="mt-3 text-xs font-bold uppercase text-muted">{r.specifications}</h3>
                  <p className="whitespace-pre-line break-words text-sm">{lot.specifications}</p>
                </>
              )}
            </section>
          )}

          <section className="order-5">
            <h2 className="mb-2 font-display text-xl">{r.progress}</h2>
            <ul className="divide-y divide-border border-y border-border">
              {items.map((item) => {
                const current = lot?.source === item.source && lot.id === item.id;
                return (
                  <li key={`${item.source}-${item.id}`} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                    <span className={`min-w-0 break-words ${current ? "font-bold" : ""}`}><b className="mr-3 tabular-nums">{lotLabel(item.number)}</b>{item.name}</span>
                    <span className={`text-xs tabular-nums ${current || item.outcome === "sold" ? "font-bold text-success" : "text-muted"}`}>
                      {item.outcome === "sold" ? t.sold : item.outcome === "unsold" ? t.unsold
                        : current ? (item.open ? t.open : t.presenting) : `${r.upcoming} · ${money(lang, item.startingPrice)}`}
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>

          <section className="order-6">
            <h2 className="mb-2 font-display text-xl">{r.about}</h2>
            <p className="text-sm text-muted">{auction.date}{auction.category && ` · ${auction.category}`}</p>
            <p className="mt-2 whitespace-pre-line break-words">{auction.description}</p>
          </section>
        </div>

        <div className="contents @4xl:flex @4xl:flex-col @4xl:gap-4">
          <div className="order-2"><NowSelling stage={stage} host={false} lang={lang} t={t} r={r} refresh={refresh} /></div>
          <div className="order-4"><BidHistory stage={stage} lang={lang} r={r} /></div>
        </div>
      </div>
    </div>
  );
}
