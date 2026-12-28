"use client";

import { ConnectionQuality, createLocalTracks, LocalVideoTrack, Room, RoomEvent, Track, type LocalTrack } from "livekit-client";
import { useEffect, useRef, useState } from "react";
import { controlLive, present } from "@/app/[lang]/auctioneer/live/actions";
import { BidPanel } from "@/components/auctions/bid-panel";
import { Comments } from "@/components/live/comments";
import { LotView } from "@/components/live/lot-view";
import { clock, Glyph, lotNumber, Modal, money, pill, Switch, Tabs, useStage, type StageLot } from "@/components/live/shared";
import type { Dictionary } from "@/lib/i18n";
import type { LiveStatus } from "@/lib/live";

export type AuctionInfo = {
  title: string; location: string; description: string; date: string; category: string | null; bannerId: number | null; published: boolean;
};
type Props = {
  sessionId: number; auctionId: number; lang: string; initial: LiveStatus; auction: AuctionInfo; lots: StageLot[]; initialLot: number | null;
  t: Dictionary["studio"]; r: Dictionary["room"]; labels: Dictionary["lots"]; published: string; draft: string;
};
// Control sizes from the Stitch presenter design.
const button = "inline-flex items-center justify-center gap-1 rounded-lg px-3 py-2 text-xs font-bold disabled:opacity-40";
const plain = `${button} border border-border bg-surface hover:border-primary`;

type Problem = "permission" | "config" | "closed" | "failed";
type Devices = { video: MediaDeviceInfo[]; audio: MediaDeviceInfo[] };

const elapsed = (from: string, now: number) => {
  const s = Math.max(0, Math.floor((now - Date.parse(from)) / 1000));
  return [s / 3600, (s / 60) % 60, s % 60].map((n) => String(Math.floor(n)).padStart(2, "0")).join(":");
};

export function ControlRoom(props: Props) {
  const { sessionId, auctionId, lang, initial, auction, lots, initialLot, t, r, labels } = props;
  const video = useRef<HTMLVideoElement>(null);
  const tracks = useRef<LocalTrack[]>([]);
  const room = useRef<Room | null>(null);
  const { stage: latest, offline, refresh } = useStage(auctionId, lang);
  const stage = latest?.sessionId === sessionId ? latest : null;

  const [status, setStatus] = useState<LiveStatus>(initial);
  const [preview, setPreview] = useState(false);
  const [connection, setConnection] = useState<"offline" | "connecting" | "connected" | "reconnecting">("offline");
  const [quality, setQuality] = useState<string | null>(null);
  const [viewers, setViewers] = useState<string[]>([]);
  const [muted, setMuted] = useState({ audio: false, video: false });
  const [sharing, setSharing] = useState(false);
  const [devices, setDevices] = useState<Devices>({ video: [], audio: [] });
  const [problem, setProblem] = useState<Problem | null>(null);
  const [ending, setEnding] = useState(false);
  const [production, setProduction] = useState(false);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(0);
  const [tab, setTab] = useState("lots");

  // The lot the auctioneer is looking at is not necessarily the one viewers see.
  const [selected, setSelected] = useState(initialLot ?? lots[0]?.id ?? null);
  const [presented, setPresented] = useState(initialLot);
  const [presentFailed, setPresentFailed] = useState(false);

  const release = () => {
    void room.current?.disconnect();
    room.current = null;
    tracks.current.forEach((track) => track.stop());
    tracks.current = [];
  };
  // Leaving the page turns the camera off. The session itself stays, so it can be resumed.
  useEffect(() => release, []);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  async function turnOn() {
    setProblem(null);
    setBusy(true);
    try {
      tracks.current = await createLocalTracks({ audio: true, video: true });
      tracks.current.find((track) => track.kind === "video")?.attach(video.current!);
      setPreview(true);
      setMuted({ audio: false, video: false });
      const [cameras, microphones] = await Promise.all([Room.getLocalDevices("videoinput", false), Room.getLocalDevices("audioinput", false)]);
      setDevices({ video: cameras, audio: microphones });
    } catch {
      setProblem("permission");
    }
    setBusy(false);
  }

  async function broadcast() {
    setProblem(null);
    setBusy(true);
    try {
      const result = await controlLive(sessionId, "start");
      if ("error" in result) return setProblem(result.error ?? "failed");
      if (!result.url || !result.token) return setProblem("failed");
      const next = new Room();
      const count = () => setViewers([...next.remoteParticipants.values()].map((p) => p.name || p.identity));
      next.on(RoomEvent.ParticipantConnected, count).on(RoomEvent.ParticipantDisconnected, count)
        .on(RoomEvent.Reconnecting, () => setConnection("reconnecting"))
        .on(RoomEvent.Reconnected, () => setConnection("connected"))
        .on(RoomEvent.ConnectionQualityChanged, (value: ConnectionQuality, participant) => {
          if (participant.identity === next.localParticipant.identity) setQuality(value);
        })
        .on(RoomEvent.LocalTrackUnpublished, (publication) => {
          if (publication.source === Track.Source.ScreenShare) setSharing(false);
        })
        .on(RoomEvent.Disconnected, () => { setConnection("offline"); setViewers([]); setSharing(false); setQuality(null); });
      setConnection("connecting");
      await room.current?.disconnect();
      room.current = next;
      await next.connect(result.url, result.token);
      for (const track of tracks.current) await next.localParticipant.publishTrack(track);
      setConnection("connected");
      setStatus("live");
      count();
      refresh();
    } catch {
      setConnection("offline");
      setProblem("failed");
    } finally {
      setBusy(false);
    }
  }

  async function stop(action: "pause" | "end") {
    setBusy(true);
    const result = await controlLive(sessionId, action).catch(() => ({ error: "failed" as const }));
    if ("error" in result) setProblem(result.error ?? "failed");
    else {
      release();
      setPreview(false);
      setStatus(result.status);
      refresh();
    }
    setEnding(false);
    setBusy(false);
  }

  async function toggle(kind: "audio" | "video") {
    const track = tracks.current.find((item) => item.kind === kind);
    if (!track) return;
    await (muted[kind] ? track.unmute() : track.mute());
    setMuted({ ...muted, [kind]: !muted[kind] });
  }

  async function choose(kind: "audio" | "video", deviceId: string) {
    const track = tracks.current.find((item) => item.kind === kind) as LocalVideoTrack | undefined;
    await track?.setDeviceId(deviceId).catch(() => setProblem("permission"));
  }

  async function share() {
    try {
      await room.current?.localParticipant.setScreenShareEnabled(!sharing);
      setSharing(!sharing);
    } catch {} // The auctioneer closed the browser's screen picker.
  }

  async function show(id: number) {
    setBusy(true);
    setPresentFailed(false);
    const done = await present(sessionId, id).catch(() => false);
    if (done) { setPresented(id); refresh(); }
    else setPresentFailed(true);
    setBusy(false);
  }

  const over = status === "completed" || status === "cancelled";
  const onAir = connection !== "offline";
  const index = lots.findIndex((lot) => lot.id === selected);
  const lot = lots[index];
  const onScreen = lots.find((item) => item.id === presented);
  const progress = new Map(stage?.room.lots.map((item) => [item.id, item]) ?? []);
  const startedAt = stage?.room.startedAt;
  const dark = `${button} bg-inverse text-on-inverse`;
  const media = "inline-flex items-center gap-1 rounded-lg bg-inverse px-2 py-1 text-xs font-bold text-on-inverse disabled:opacity-40";

  return (
    <div className="-m-4 bg-background sm:-m-6">
      <header className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 border-b border-border bg-background px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <span role="status" className={`${pill} uppercase ${status === "live" ? "bg-danger text-on-primary" : "bg-surface"}`}>
            {status === "live" && <span className="size-2 rounded-full bg-on-primary motion-safe:animate-pulse" />}{t[status]}
          </span>
          <div className="min-w-0 max-md:hidden">
            <h1 className="truncate font-display text-xl">{auction.title}</h1>
            <p className="text-sm tabular-nums text-muted">
              {auction.location}{startedAt && ` · ${r.started} ${clock(lang, startedAt)} EAT`} · {viewers.length} {r.viewers}
              {startedAt && !over && now > 0 && ` · ${elapsed(startedAt, now)}`} · {t[offline ? "reconnecting" : connection]}
              {quality && ` · ${r.quality}: ${quality}`}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!over && !preview && <button type="button" className={plain} disabled={busy} onClick={turnOn}>{t.turnOn}</button>}
          {!over && preview && !onAir && (
            <button type="button" className={`${button} ${status === "ready" ? "bg-success" : "bg-primary-strong"} text-on-primary`} disabled={busy} onClick={broadcast}>
              <Glyph name="live" />{status === "ready" ? r.startBroadcast : r.resumeBroadcast}
            </button>
          )}
          {status === "live" && <button type="button" className={plain} disabled={busy} onClick={() => stop("pause")}><Glyph name="pause" />{r.pauseBroadcast}</button>}
          {!over && <button type="button" className={`${button} bg-danger text-on-primary`} disabled={busy} onClick={() => setEnding(true)}><Glyph name="stop" />{r.endBroadcast}</button>}
          <button type="button" aria-expanded={production} className={plain} onClick={() => setProduction(!production)}><Glyph name="tune" />{r.production}</button>
        </div>
      </header>

      {production && (
        <aside aria-label={r.production} className="fixed inset-y-0 right-0 z-40 w-full max-w-sm overflow-y-auto border-l border-border bg-background p-6 shadow-xl">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-xl">{r.production}</h2>
            <button type="button" className={plain} onClick={() => setProduction(false)}>{t.cancel}</button>
          </div>
          {[[r.music, r.screenAudio, r.recording], ["YouTube Live", "Facebook Live", "Twitch"]].map((group) => (
            <ul key={group[0]} className="mt-4 divide-y divide-border border-y border-border">
              {group.map((name) => (
                <li key={name} className="flex items-center justify-between gap-3 py-3 text-sm">
                  <span>{name}<span className="block text-xs text-muted">{r.soon}</span></span>
                  <span className="pointer-events-none opacity-40" inert><Switch on={false} label={name} onChange={() => {}} /></span>
                </li>
              ))}
            </ul>
          ))}
        </aside>
      )}

      {(problem || status === "paused") && (
        <p role="alert" className="border-b border-warning bg-warning-soft px-4 py-2 text-warning sm:px-6">{problem ? t[problem] : r.hostPaused}</p>
      )}

      <div className="flex flex-col md:grid md:grid-cols-2 lg:grid-cols-12">
        <div className="contents lg:col-span-7 lg:flex lg:flex-col lg:border-r lg:border-border">
          <section className="order-1 bg-stage text-on-inverse">
            <div className="relative aspect-video w-full overflow-hidden lg:max-h-[52vh]">
              <video ref={video} autoPlay muted playsInline className="h-full w-full object-cover" />
              {onScreen && (
                <p className="absolute bottom-3 left-3 right-3 w-fit rounded-lg bg-stage px-3 py-1 text-xs font-bold">
                  {t.presenting}: {lotNumber(lots.indexOf(onScreen) + 1)} — {onScreen.name}
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2">
              <div className="flex flex-wrap gap-2">
                <button type="button" aria-pressed={!muted.video} disabled={!preview} className={media} onClick={() => toggle("video")}><Glyph name="camera" />{preview && !muted.video ? r.camOn : r.camOff}</button>
                <button type="button" aria-pressed={!muted.audio} disabled={!preview} className={media} onClick={() => toggle("audio")}><Glyph name="mic" />{preview && !muted.audio ? r.micOn : r.micOff}</button>
                <button type="button" aria-pressed={sharing} disabled={connection !== "connected"} className={media} onClick={share}><Glyph name="screen" />{sharing ? r.stopShare : r.share}</button>
              </div>
              <div className="flex min-w-0 flex-wrap gap-2">
                {(["video", "audio"] as const).map((kind) => devices[kind].length > 0 && preview && (
                  <select key={kind} aria-label={kind === "video" ? r.camera : r.microphone} onChange={(event) => choose(kind, event.target.value)}
                    className="max-w-48 rounded-lg bg-inverse px-2 py-1 text-xs text-on-inverse">
                    {devices[kind].map((device) => <option key={device.deviceId} value={device.deviceId}>{device.label}</option>)}
                  </select>
                ))}
              </div>
            </div>
          </section>

          <Tabs className="order-3 px-4 max-md:hidden md:col-span-2" value={tab} onChange={setTab} tabs={[["lots", labels.title], ["comments", r.comments]]} />
          <section className={`order-3 flex flex-col gap-4 p-4 sm:p-6 md:col-span-2 ${tab === "lots" ? "" : "max-lg:hidden"}`}>
            {presentFailed && <p role="alert" className="text-danger">{t.presentFailed}</p>}
            {lot && (
              <>
                <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex min-w-0 items-start gap-3">
                  <div className="grid h-20 w-24 shrink-0 place-content-center overflow-hidden rounded-lg border border-border bg-surface text-muted">
                    {lot.media[0] && (lot.media[0].mime.startsWith("video/") ? <Glyph name="play" />
                      // eslint-disable-next-line @next/next/no-img-element
                      : <img src={`/api/media/${lot.media[0].id}`} alt={lot.name} className="h-20 w-24 object-cover" />)}
                  </div>
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 text-sm font-bold">
                      <span className="rounded-lg bg-inverse px-2 py-1 text-xs tabular-nums text-on-inverse">{lotNumber(index + 1)}</span>
                      <span className="text-primary-strong">{lot.category}</span>
                      {presented === lot.id && <span className={`${pill} bg-tint`}>{t.presenting}</span>}
                    </p>
                    <h2 className="mt-1 break-words font-display text-xl">{lot.name}</h2>
                    <p className="line-clamp-2 break-words text-xs text-muted">{lot.specifications}</p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button type="button" className={plain} disabled={index <= 0} onClick={() => setSelected(lots[index - 1].id)}>{r.previous}</button>
                  <button type="button" className={plain} disabled={index >= lots.length - 1} onClick={() => setSelected(lots[index + 1].id)}>{r.next}</button>
                  <button type="button" className={dark} disabled={busy || over || presented === lot.id || !!stage?.room.lots.some((item) => item.open)} onClick={() => show(lot.id)}>
                    {presented === lot.id ? t.presenting : t.presentLot}
                  </button>
                </div>
                </div>
                <details key={lot.id}>
                  <summary className="cursor-pointer text-sm font-bold text-primary-strong">{labels.view}</summary>
                  <div className="mt-3"><LotView lot={lot} presenting={presented === lot.id} lang={lang} t={t} r={r} labels={labels} /></div>
                </details>
              </>
            )}
            <div className="border-t border-border pt-3">
              <h3 className="mb-2 text-sm font-bold text-muted">{r.queue} ({lots.length})</h3>
              <ul className="divide-y divide-border">
                {lots.map((item, position) => {
                  const done = progress.get(item.id);
                  return (
                    <li key={item.id}>
                      <button type="button" aria-current={item.id === selected} onClick={() => setSelected(item.id)}
                        className={`flex w-full flex-wrap items-center justify-between gap-2 px-1 py-2 text-left text-sm hover:bg-surface ${item.id === selected ? "bg-surface" : ""}`}>
                        <span className="min-w-0 flex-1 truncate"><b className="mr-3 tabular-nums">{lotNumber(position + 1)}</b>{item.name} ({item.category})</span>
                        <span className="tabular-nums text-muted">{money(lang, item.startingPrice)}</span>
                        <span className={`${pill} ${presented === item.id || done?.outcome === "sold" ? "bg-success-soft text-success" : "bg-surface text-muted"}`}>
                          {done?.outcome === "sold" ? t.sold : done?.outcome === "unsold" ? t.unsold : presented === item.id ? (done?.open ? t.open : t.presenting) : r.upcoming}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
            <div className="border-t border-border pt-3">
              <h3 className="mb-2 text-sm font-bold text-muted">{r.about}</h3>
              {auction.bannerId && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={`/api/media/${auction.bannerId}`} alt="" className="mb-3 aspect-[16/6] w-full rounded-lg object-cover" />
              )}
              <p className="text-sm text-muted">{auction.date}{auction.category && ` · ${auction.category}`} · {auction.published ? props.published : props.draft}</p>
              <p className="mt-2 whitespace-pre-line break-words">{auction.description}</p>
            </div>
          </section>
        </div>

        <div className="contents lg:col-span-5 lg:flex lg:flex-col">
          <div className="order-2">
            {!stage && <p role="status" className="min-h-48 bg-surface p-6 text-muted">{offline ? t.failed : `${t.connecting}…`}</p>}
            {stage && <BidPanel stage={stage} host lang={lang} t={t} r={r} refresh={refresh} showHistory={tab === "bids"}
              tabs={<Tabs className="md:hidden" value={tab} onChange={setTab} tabs={[["lots", labels.title], ["bids", t.bids], ["comments", r.comments]]} />} />}
          </div>
          <div className={`order-4 flex flex-1 flex-col md:col-span-2 ${tab === "comments" ? "" : "max-lg:hidden"}`}>
            {stage && <Comments stage={stage} lang={lang} r={r} refresh={refresh} />}
          </div>
        </div>
      </div>

      {ending && (
        <Modal>
          <h2 className="font-display text-xl">{r.endBroadcast}</h2>
          <p className="mt-2 text-muted">{r.endQuestion}</p>
          <div className="mt-6 flex justify-end gap-2">
            <button type="button" className={plain} onClick={() => setEnding(false)}>{t.cancel}</button>
            <button type="button" className={`${button} bg-danger text-on-primary`} disabled={busy} onClick={() => stop("end")}>{t.confirmEnd}</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
