"use client";

import { ConnectionQuality, createLocalTracks, LocalVideoTrack, Room, RoomEvent, Track, type LocalTrack } from "livekit-client";
import { useEffect, useRef, useState } from "react";
import { controlLive } from "@/app/[lang]/auctioneer/live/actions";
import { roomAction } from "@/app/[lang]/room-actions";
import { LotPicker } from "@/components/live/lot-picker";
import { BidHistory, NowSelling } from "@/components/live/now-selling";
import { button, Glyph, lotLabel, Modal, pill, plain, primary, useElapsed, useStage, type AuctionInfo, type StageLot } from "@/components/live/shared";
import type { Dictionary } from "@/lib/i18n";
import type { LiveStatus } from "@/lib/live";

type Props = {
  sessionId: number; auctionId: number; lang: string; initial: LiveStatus; auction: AuctionInfo; lots: StageLot[];
  t: Dictionary["studio"]; r: Dictionary["room"]; labels: Dictionary["lots"];
};
type Problem = "permission" | "config" | "closed" | "failed";
type Devices = { video: MediaDeviceInfo[]; audio: MediaDeviceInfo[] };

function DeviceSelect({ label, devices, onPick }: { label: string; devices: MediaDeviceInfo[]; onPick: (deviceId: string) => void }) {
  if (!devices.length) return null;
  return (
    <select aria-label={label} onChange={(event) => onPick(event.target.value)}
      className="min-h-10 max-w-48 rounded-lg bg-inverse px-2 text-sm text-on-inverse">
      {devices.map((device) => <option key={device.deviceId} value={device.deviceId}>{device.label}</option>)}
    </select>
  );
}

export function AuctioneerRoom({ sessionId, auctionId, lang, initial, auction, lots, t, r, labels }: Props) {
  const video = useRef<HTMLVideoElement>(null);
  const tracks = useRef<LocalTrack[]>([]);
  const room = useRef<Room | null>(null);
  const { stage: latest, offline, refresh, signal } = useStage(auctionId, lang);
  const stage = latest?.sessionId === sessionId ? latest : null;
  const duration = useElapsed(stage?.room.startedAt, stage?.room.pausedSeconds, stage?.room.pausedAt);

  const [status, setStatus] = useState<LiveStatus>(initial);
  const [preview, setPreview] = useState(false);
  const [connection, setConnection] = useState<"offline" | "connecting" | "connected" | "reconnecting">("offline");
  const [quality, setQuality] = useState<string | null>(null);
  const [viewers, setViewers] = useState(0);
  const [muted, setMuted] = useState({ audio: false, video: false });
  const [sharing, setSharing] = useState(false);
  const [devices, setDevices] = useState<Devices>({ video: [], audio: [] });
  const [problem, setProblem] = useState<Problem | null>(null);
  const [ending, setEnding] = useState(false);
  const [busy, setBusy] = useState(false);

  const release = () => {
    void room.current?.disconnect();
    room.current = null;
    tracks.current.forEach((track) => track.stop());
    tracks.current = [];
  };
  // Leaving the page turns the camera off. The session itself stays, so it can be resumed.
  useEffect(() => release, []);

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
      const count = () => setViewers(next.remoteParticipants.size);
      next.on(RoomEvent.ParticipantConnected, count).on(RoomEvent.ParticipantDisconnected, count)
        .on(RoomEvent.DataReceived, (payload, sender, _kind, topic) => {
          if (!sender && topic === "auction") signal(payload);
        })
        .on(RoomEvent.Reconnecting, () => setConnection("reconnecting"))
        .on(RoomEvent.Reconnected, () => setConnection("connected"))
        .on(RoomEvent.ConnectionQualityChanged, (value: ConnectionQuality, participant) => {
          if (participant.identity === next.localParticipant.identity) setQuality(value);
        })
        .on(RoomEvent.LocalTrackUnpublished, (publication) => {
          if (publication.source === Track.Source.ScreenShare) setSharing(false);
        })
        .on(RoomEvent.Disconnected, () => { setConnection("offline"); setViewers(0); setSharing(false); setQuality(null); });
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

  async function block(userId: number, blocked: boolean) {
    if (!(await roomAction(sessionId, { type: "sessionBlock", userId, blocked }).catch(() => false))) setProblem("failed");
    refresh();
  }

  const over = status === "completed" || status === "cancelled";
  const onAir = connection !== "offline";
  const media = `${button} bg-inverse text-on-inverse`;

  return (
    // Columns follow the width of the content area, so they adjust when the sidebar is collapsed.
    <div className="@container mx-auto w-full max-w-7xl">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
        <div className="min-w-0">
          <h1 className="break-words font-display text-2xl">{auction.title}</h1>
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm tabular-nums text-muted">
            <span role="status" className={`${pill} uppercase ${status === "live" ? "bg-danger text-on-primary" : "bg-background"}`}>{t[status]}</span>
            <span>{t[offline ? "reconnecting" : connection]}{quality && ` · ${r.quality}: ${quality}`}</span>
            <span>{r.viewers}: {viewers}</span>
            {duration && !over && <span>{r.duration}: {duration}</span>}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {!over && !preview && <button type="button" className={primary} disabled={busy} onClick={turnOn}>{t.turnOn}</button>}
          {!over && preview && !onAir && (
            <button type="button" className={`${button} bg-success text-on-primary`} disabled={busy} onClick={broadcast}>
              <Glyph name="live" />{status === "ready" ? r.startBroadcast : r.resumeBroadcast}
            </button>
          )}
          {status === "live" && <button type="button" className={plain} disabled={busy} onClick={() => stop("pause")}><Glyph name="pause" />{r.pauseBroadcast}</button>}
          {!over && <button type="button" className={`${button} bg-danger text-on-primary`} disabled={busy} onClick={() => setEnding(true)}><Glyph name="stop" />{r.endBroadcast}</button>}
        </div>
      </header>

      {(problem || status === "paused") && (
        <p role="alert" className="mt-4 rounded-lg bg-warning-soft px-4 py-2 text-warning">{problem ? t[problem] : r.hostPaused}</p>
      )}

      <div className="mt-4 flex flex-col gap-4 @4xl:grid @4xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] @4xl:items-start">
        <div className="contents @4xl:flex @4xl:flex-col @4xl:gap-4">
          <section aria-label={r.broadcast} className="order-1 overflow-hidden rounded-lg bg-stage text-on-inverse">
            <div className="relative aspect-video w-full">
              <video ref={video} autoPlay muted playsInline className="h-full w-full object-contain" />
              {stage?.lot && <p className="absolute bottom-3 left-3 rounded-lg bg-stage px-3 py-1 text-sm font-bold">{lotLabel(stage.lot.number)}</p>}
            </div>
            <div className="flex flex-wrap items-center gap-2 p-3">
              <button type="button" aria-pressed={!muted.video} disabled={!preview} className={media} onClick={() => toggle("video")}><Glyph name="camera" />{preview && !muted.video ? r.camOn : r.camOff}</button>
              <button type="button" aria-pressed={!muted.audio} disabled={!preview} className={media} onClick={() => toggle("audio")}><Glyph name="mic" />{preview && !muted.audio ? r.micOn : r.micOff}</button>
              <button type="button" aria-pressed={sharing} disabled={connection !== "connected"} className={media} onClick={share}><Glyph name="screen" />{sharing ? r.stopShare : r.share}</button>
              {preview && <DeviceSelect label={r.camera} devices={devices.video} onPick={(id) => choose("video", id)} />}
              {preview && <DeviceSelect label={r.microphone} devices={devices.audio} onPick={(id) => choose("audio", id)} />}
            </div>
          </section>

          <div className="order-3">
            <LotPicker sessionId={sessionId} lang={lang} lots={lots} stage={stage} over={over} refresh={refresh} t={t} r={r} labels={labels} />
          </div>
        </div>

        <div className="contents @4xl:flex @4xl:flex-col @4xl:gap-4">
          <div className="order-2">
            {stage ? <NowSelling stage={stage} host lang={lang} t={t} r={r} refresh={refresh} />
              : <p role="status" className="rounded-lg border border-border p-6 text-muted">{offline ? t.failed : `${t.connecting}…`}</p>}
          </div>
          {stage && (
            <div className="order-4 space-y-4">
              <BidHistory stage={stage} lang={lang} r={r} />
              <details>
                <summary className="cursor-pointer font-bold">{r.participants} ({stage.room.participants.length})</summary>
                <ul className="mt-2 max-h-64 divide-y divide-border overflow-y-auto border-y border-border">
                  {stage.room.participants.map((person) => (
                    <li key={person.userId} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                      <span className="min-w-0 break-words">{person.name}
                        {(person.blocked || !person.online) && <span className="text-muted"> · {person.blocked ? r.blocked : r.left}</span>}
                      </span>
                      <button type="button" disabled={over} className={`${plain} ${person.blocked ? "" : "text-danger"}`}
                        onClick={() => block(person.userId, !person.blocked)}>{person.blocked ? r.unblockSession : r.blockSession}</button>
                    </li>
                  ))}
                </ul>
              </details>
            </div>
          )}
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
