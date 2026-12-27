"use client";

import { createLocalTracks, Room, RoomEvent, type LocalTrack } from "livekit-client";
import { useEffect, useRef, useState } from "react";
import { controlLive } from "@/app/[lang]/auctioneer/live/actions";
import type { Dictionary } from "@/lib/i18n";
import type { LiveStatus } from "@/lib/live";

type Props = { sessionId: number; initial: LiveStatus; t: Dictionary["studio"] };
type Problem = "permission" | "config" | "closed" | "failed";

export function ControlRoom({ sessionId, initial, t }: Props) {
  const video = useRef<HTMLVideoElement>(null);
  const tracks = useRef<LocalTrack[]>([]);
  const room = useRef<Room | null>(null);
  const [status, setStatus] = useState<LiveStatus>(initial);
  const [preview, setPreview] = useState(false);
  const [connection, setConnection] = useState<"offline" | "connecting" | "connected" | "reconnecting">("offline");
  const [viewers, setViewers] = useState<string[]>([]);
  const [muted, setMuted] = useState({ audio: false, video: false });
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
        .on(RoomEvent.Disconnected, () => { setConnection("offline"); setViewers([]); });
      setConnection("connecting");
      await room.current?.disconnect();
      room.current = next;
      await next.connect(result.url, result.token);
      for (const track of tracks.current) await next.localParticipant.publishTrack(track);
      setConnection("connected");
      setStatus("live");
      count();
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
      setEnding(false);
      setStatus(result.status);
    }
    setBusy(false);
  }

  async function toggle(kind: "audio" | "video") {
    const track = tracks.current.find((item) => item.kind === kind);
    if (!track) return;
    await (muted[kind] ? track.unmute() : track.mute());
    setMuted({ ...muted, [kind]: !muted[kind] });
  }

  const over = status === "completed" || status === "cancelled";
  const onAir = connection !== "offline";

  return (
    <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
      <section className="space-y-3 rounded-xl border border-border bg-background p-4">
        <p role="status" className="flex flex-wrap items-center gap-3 font-semibold">
          <span className={`rounded-md px-3 py-1 ${status === "live" ? "bg-danger text-on-primary" : "bg-surface"}`}>{t[status]}</span>
          <span className="text-muted">{t[connection]}</span>
        </p>
        <video ref={video} autoPlay muted playsInline className="aspect-video w-full rounded-lg bg-inverse object-cover" />
        {problem && <p role="alert" className="text-danger">{t[problem]}</p>}
        {!over && (
          <div className="flex flex-wrap gap-2">
            {!preview && <button type="button" className="btn" disabled={busy} onClick={turnOn}>{t.turnOn}</button>}
            {preview && !onAir && <button type="button" className="btn" disabled={busy} onClick={broadcast}>{status === "ready" ? t.start : t.resume}</button>}
            {preview && (["video", "audio"] as const).map((kind) => (
              <button key={kind} type="button" aria-pressed={muted[kind]} className="rounded-lg border border-border px-4 py-3 font-semibold" onClick={() => toggle(kind)}>
                {kind === "video" ? (muted.video ? t.cameraOn : t.cameraOff) : muted.audio ? t.micOn : t.micOff}
              </button>
            ))}
            {status === "live" && <button type="button" className="rounded-lg border border-border px-4 py-3 font-semibold" disabled={busy} onClick={() => stop("pause")}>{t.pause}</button>}
            {!ending && <button type="button" className="rounded-lg border border-danger px-4 py-3 font-semibold text-danger" disabled={busy} onClick={() => setEnding(true)}>{t.end}</button>}
            {ending && <button type="button" className="rounded-lg bg-danger px-4 py-3 font-semibold text-on-primary" disabled={busy} onClick={() => stop("end")}>{t.confirmEnd}</button>}
            {ending && <button type="button" className="rounded-lg border border-border px-4 py-3 font-semibold" onClick={() => setEnding(false)}>{t.cancel}</button>}
          </div>
        )}
      </section>
      <section className="rounded-xl border border-border bg-background p-4">
        <h2 className="font-semibold">{t.viewers}: {viewers.length}</h2>
        <ul className="mt-2 max-h-80 overflow-y-auto text-sm">
          {viewers.map((name, index) => <li key={index} className="break-words py-1">{name}</li>)}
        </ul>
      </section>
    </div>
  );
}
