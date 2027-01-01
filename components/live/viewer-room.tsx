"use client";

import { Room, RoomEvent, Track, type RemoteTrack } from "livekit-client";
import { useEffect, useRef, useState } from "react";
import { joinLive } from "@/app/[lang]/(public)/auctions/[id]/actions";
import { roomAction } from "@/app/[lang]/room-actions";
import { BidHistory, NowSelling } from "@/components/live/now-selling";
import { button, Glyph, lotLabel, money, pill, plain, setCurrentViewer, useElapsed, useStage, type AuctionInfo } from "@/components/live/shared";
import type { Dictionary } from "@/lib/i18n";

type Props = { auctionId: number; userId: number; lang: string; auction: AuctionInfo; autoJoin: boolean; t: Dictionary["studio"]; r: Dictionary["room"] };
type StreamInfo = { deliveryMode: "livekit" | "hls"; hlsUrl: string | null; watching: number; threshold: number };

const words = {
  en: { mute: "Mute", unmute: "Unmute", exit: "Exit full screen" },
  sw: { mute: "Zima sauti", unmute: "Washa sauti", exit: "Ondoka kwenye skrini nzima" },
  zh: { mute: "静音", unmute: "取消静音", exit: "退出全屏" },
};

export function ViewerRoom({ auctionId, userId, lang, auction, autoJoin, t, r }: Props) {
  const stageBox = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const audio = useRef<HTMLAudioElement>(null);
  const room = useRef<Room | null>(null);
  const videos = useRef(new Set<RemoteTrack>());
  // The viewer's own choice. LiveKit unmutes an element whenever it attaches a track to it.
  const wantsMute = useRef(false);
  const joinedOnce = useRef(false);

  const [state, setState] = useState<"idle" | "connecting" | "watching">("idle");
  const [linked, setLinked] = useState(false);
  // Connected viewers receive pushes from LiveKit and/or SSE; periodic reads remain the safety net.
  const { stage, blocked, offline, refresh, signal } = useStage(auctionId, lang, linked ? 15000 : state === "watching" ? 5000 : 2000);
  const duration = useElapsed(stage?.room.startedAt, stage?.room.pausedSeconds, stage?.room.pausedAt);
  const [problem, setProblem] = useState<"closed" | "failed" | null>(null);
  const [silent, setSilent] = useState(false);
  const [halted, setHalted] = useState(false);
  const [muted, setMuted] = useState(false);
  const [full, setFull] = useState(false);
  const [shown, setShown] = useState(false);
  const hideTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [count, setCount] = useState(0);
  const [seen, setSeen] = useState(false);
  const [stream, setStream] = useState<StreamInfo | null>(null);
  const w = words[lang as keyof typeof words] ?? words.en;

  const status = stage?.status;
  if (!seen && (status === "live" || status === "paused")) setSeen(true);
  const top = stage?.bidding?.bids[0];
  const bidding = stage?.bidding?.state;
  const sessionId = stage?.sessionId;
  const hlsActive = Boolean(stream?.hlsUrl) && (stage?.deliveryMode === "hls" || stream?.deliveryMode === "hls");

  useEffect(() => { setCurrentViewer(userId); }, [userId]);
  useEffect(() => () => void room.current?.disconnect(), []);
  useEffect(() => {
    if (blocked) void room.current?.disconnect();
  }, [blocked]);
  useEffect(() => {
    const change = () => setFull(!!document.fullscreenElement && document.fullscreenElement === stageBox.current);
    document.addEventListener("fullscreenchange", change);
    return () => {
      document.removeEventListener("fullscreenchange", change);
      clearTimeout(hideTimer.current);
    };
  }, []);

  // Delivery decision and CDN manifest URL, refreshed regularly so audience size can switch modes.
  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const response = await fetch(`/api/live/${auctionId}/stream`, { cache: "no-store" });
        if (response.ok && active) setStream(await response.json() as StreamInfo);
      } catch {}
    };
    void load();
    const timer = setInterval(load, 20000);
    return () => { active = false; clearInterval(timer); };
  }, [auctionId, status]);

  // Lightweight auction channel: works without a LiveKit viewer seat and catches up on reconnect.
  useEffect(() => {
    const source = new EventSource(`/api/live/${auctionId}/events`);
    source.addEventListener("auction", (event) => signal((event as MessageEvent).data));
    source.onopen = () => setLinked(true);
    source.onerror = () => {
      setLinked(false);
      refresh();
    };
    return () => {
      source.close();
      setLinked(false);
    };
  }, [auctionId, sessionId, signal, refresh]);

  // Batched attendance heartbeat, used for accurate viewer counts and delivery mode switching.
  useEffect(() => {
    if (!sessionId || blocked) return;
    // A hidden tab keeps reporting: the viewer can still hear the auction, so they still count.
    const send = () => {
      void fetch(`/api/live/${auctionId}/heartbeat`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId, deliveryMode: hlsActive ? "hls" : "livekit" }),
      }).catch(() => {});
    };
    send();
    const timer = setInterval(send, 10000);
    return () => clearInterval(timer);
  }, [auctionId, sessionId, blocked, hlsActive, state]);

  // A signed-in viewer goes straight into the broadcast once, using HLS for large audiences.
  useEffect(() => {
    if (!autoJoin || status !== "live" || joinedOnce.current || !stream) return;
    const timer = setTimeout(() => {
      if (joinedOnce.current) return;
      joinedOnce.current = true;
      void join();
    }, 0);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoJoin, status, stream]);

  // CDN-backed adaptive video. Bidding stays on the lightweight auction channel.
  useEffect(() => {
    const element = video.current;
    if (!element || !hlsActive || state !== "watching" || status !== "live" || halted) return;
    let active = true;
    let hls: { destroy: () => void } | null = null;
    const play = () => { if (active) void element.play().catch(() => setSilent(true)); };
    const url = stream!.hlsUrl!;
    element.muted = wantsMute.current;
    void import("hls.js").then(({ default: Hls }) => {
      if (!active) return;
      if (Hls.isSupported()) {
        const instance = new Hls({ enableWorker: true, lowLatencyMode: true });
        hls = instance;
        instance.on(Hls.Events.MANIFEST_PARSED, play);
        instance.on(Hls.Events.ERROR, (_event, data) => {
          if (data.fatal) setProblem("failed");
        });
        instance.loadSource(url);
        instance.attachMedia(element);
      } else if (element.canPlayType("application/vnd.apple.mpegurl")) {
        element.src = url;
        element.addEventListener("loadedmetadata", play, { once: true });
      } else setProblem("failed");
    }).catch(() => { if (active) setProblem("failed"); });
    return () => {
      active = false;
      hls?.destroy();
      element.removeAttribute("src");
      element.load();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hlsActive, state, status, halted, stream?.hlsUrl]);

  // Controls appear on mouse movement or a tap, then hide again.
  function reveal(delay = 3000) {
    setShown(true);
    clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => setShown(false), delay);
  }

  // If the browser blocked sound, the first press turns it on.
  function toggleMute() {
    if (silent && video.current) {
      video.current.muted = false;
      void video.current.play().catch(() => {});
    }
    if (silent) void room.current?.startAudio().catch(() => {});
    const next = silent ? false : !muted;
    wantsMute.current = next;
    if (audio.current) audio.current.muted = next;
    if (video.current) video.current.muted = next;
    setMuted(next);
    setSilent(false);
  }

  // A shared screen takes the place of the camera until it stops.
  function paint() {
    const all = [...videos.current];
    const track = all.find((item) => item.source === Track.Source.ScreenShare) ?? all[0];
    if (track && video.current) track.attach(video.current);
  }

  async function join() {
    // A manual join also counts, so leaving is never undone by the automatic join.
    joinedOnce.current = true;
    setProblem(null);
    setHalted(false);
    if (hlsActive && stream?.hlsUrl) {
      setState("watching");
      refresh();
      return;
    }
    setState("connecting");
    const next = new Room();
    room.current = next;
    videos.current.clear();
    const people = () => setCount(1 + [...next.remoteParticipants.values()].filter((p) => p.identity.startsWith("viewer-")).length);
    next
      .on(RoomEvent.TrackSubscribed, (track: RemoteTrack) => {
        if (track.kind === Track.Kind.Video) { videos.current.add(track); paint(); }
        else if (audio.current) {
          track.attach(audio.current);
          audio.current.muted = wantsMute.current;
        }
      })
      .on(RoomEvent.TrackUnsubscribed, (track: RemoteTrack) => { track.detach(); videos.current.delete(track); paint(); })
      .on(RoomEvent.ParticipantConnected, people)
      .on(RoomEvent.ParticipantDisconnected, people)
      // Only the server's messages count. They carry no participant.
      .on(RoomEvent.DataReceived, (payload, sender, _kind, topic) => {
        if (!sender && topic === "auction") signal(payload);
      })
      // Anything missed while the connection was down is read again.
      .on(RoomEvent.Reconnected, refresh)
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
    if (stage && !hlsActive) await roomAction(stage.sessionId, { type: "leave" }).catch(() => false);
    setState("idle");
    refresh();
  }

  function togglePlayback() {
    if (halted) void video.current?.play().catch(() => {});
    else video.current?.pause();
    if (room.current) {
      for (const element of [video.current, audio.current]) {
        if (halted) void element?.play().catch(() => {});
        else element?.pause();
      }
    }
    setHalted(!halted);
  }

  function fullscreen() {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    // iPhones can only make the video element itself full screen.
    else if (stageBox.current?.requestFullscreen) void stageBox.current.requestFullscreen().catch(() => {});
    else (video.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null)?.webkitEnterFullscreen?.();
  }

  if (blocked) return <div data-live-room className="rounded-lg border border-danger p-6 text-danger" role="alert">{r.removed}</div>;
  const visible = stage && (status === "live" || status === "paused" || (seen && (status === "completed" || status === "cancelled")));
  if (!visible) return null;

  const { lot } = stage;
  const over = status === "completed" || status === "cancelled";
  const watching = state === "watching" ? (hlsActive ? stream?.watching ?? stage.room.watching : count) : stage.room.watching;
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
          <section ref={stageBox} aria-label={r.broadcast} className={`order-1 overflow-hidden bg-stage text-on-inverse ${full ? "h-full w-full" : "rounded-lg"}`}
            onPointerMove={(event) => event.pointerType === "mouse" && reveal()} onPointerDown={() => reveal()}
            onPointerLeave={(event) => event.pointerType === "mouse" && reveal(800)}>
            <div className={`relative w-full ${full ? "h-full" : "aspect-video"}`}>
              <video ref={video} autoPlay playsInline muted={muted} className={`h-full w-full object-contain ${state === "watching" ? "" : "invisible"}`} />
              <audio ref={audio} autoPlay muted={muted} />
              {lot && (
                <p className="absolute left-3 top-3 max-w-[70%] rounded-lg bg-stage px-3 py-1 text-sm font-bold tabular-nums">
                  {lotLabel(lot.number)}
                  {full && top && ` · ${money(lang, top.amount)}`}
                  {full && (bidding === "open" ? ` · ${t.open}` : bidding === "closed" ? ` · ${t.awaiting}` : bidding === "sold" ? ` · ${t.sold}` : bidding === "unsold" ? ` · ${t.unsold}` : "")}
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
              {silent && state === "watching" && !halted && (
                <button type="button" className={`${button} absolute right-3 top-3 bg-inverse`} onClick={toggleMute}>{r.sound}</button>
              )}
              {(state === "watching" || full) && (
                <div className={`absolute inset-x-0 bottom-0 flex items-center justify-between gap-3 bg-stage/75 px-3 py-1 transition-opacity has-[:focus-visible]:pointer-events-auto has-[:focus-visible]:opacity-100 ${shown || halted ? "opacity-100" : "pointer-events-none opacity-0"}`}>
                  <div className="flex items-center gap-2">
                    <button type="button" aria-label={halted ? r.play : r.pausePlayback} disabled={state !== "watching"} className={control} onClick={togglePlayback}>
                      <Glyph name={halted ? "play" : "pause"} className="size-5" />
                    </button>
                    <button type="button" aria-label={muted || silent ? w.unmute : w.mute} disabled={state !== "watching"} className={control} onClick={toggleMute}>
                      <Glyph name={muted || silent ? "muted" : "volume"} className="size-5" />
                    </button>
                  </div>
                  <button type="button" aria-label={full ? w.exit : r.fullscreen} className={control} onClick={fullscreen}>
                    <Glyph name={full ? "shrink" : "full"} className="size-5" />
                  </button>
                </div>
              )}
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
