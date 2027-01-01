"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Room, RoomEvent, Track, type RemoteTrack } from "livekit-client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Card, eastAfricaDate } from "@/components/admin/ui";
import { parseAuctionBroadcast } from "@/components/live/shared";
import type { MonitorState } from "@/lib/admin-live";
import { formatTzs } from "@/lib/money";

// Keeps the ongoing sessions list fresh without a manual refresh.
export function AutoRefresh() {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, 5000);
    return () => clearInterval(timer);
  }, [router]);
  return null;
}

const date = (v: string | null) => {
  if (!v) return "—";
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? "—" : eastAfricaDate.format(d);
};
const clock = (v: string | null) => {
  if (!v) return "—";
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleTimeString("en", { timeZone: "Africa/Dar_es_Salaam" });
};
const duration = (ms: number) => {
  const total = Math.max(0, Math.floor(ms / 1000));
  return [total / 3600, (total / 60) % 60, total % 60]
    .map((n) => String(Math.floor(n)).padStart(2, "0")).join(":");
};
const badge = (text: string, tone: string) => (
  <span className={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-bold uppercase ${tone}`}>{text}</span>
);
const statusTone = (status: string) => status === "live" ? "bg-danger text-on-primary"
  : status === "paused" ? "bg-warning-soft text-warning" : "bg-surface text-muted";

function Table({ head, rows, empty }: { head: string[]; rows: ReactNode[][]; empty: string }) {
  if (!rows.length) return <p className="text-sm text-muted">{empty}</p>;
  return (
    <div className="max-h-96 overflow-auto rounded-lg border border-border">
      <table className="w-full whitespace-nowrap text-left text-sm">
        <thead className="sticky top-0 bg-surface">
          <tr>{head.map((h) => <th key={h} className="p-2.5 font-semibold">{h}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i} className="border-t border-border">
              {row.map((cell, j) => <td key={j} className="p-2.5 align-top">{cell}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// Watch-only LiveKit receiver. Uses the hidden monitor token: no camera, microphone or control grants.
function Video({ sessionId, onStatus }: { sessionId: number; onStatus: (s: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const room = useRef<Room | null>(null);
  const tracks = useRef(new Set<RemoteTrack>());
  const [status, setStatus] = useState("Connecting…");
  const [muted, setMuted] = useState(true);
  const [attempt, setAttempt] = useState(0);

  const change = (next: string) => {
    setStatus(next);
    onStatus(next);
  };

  useEffect(() => {
    let active = true;
    let retry: ReturnType<typeof setTimeout> | undefined;
    // The auctioneer may not be on air yet, or the link may drop, so try again shortly.
    const again = () => {
      clearTimeout(retry);
      if (active) retry = setTimeout(() => setAttempt((n) => n + 1), 8000);
    };
    const next = new Room();
    room.current = next;

    // One MediaStream with the selected video and every audio track gives native volume and fullscreen controls.
    const paint = () => {
      const element = video.current;
      if (!element) return;
      const all = [...tracks.current];
      const screen = all.find((t) => t.source === Track.Source.ScreenShare && t.kind === Track.Kind.Video);
      const visual = screen ?? all.find((t) => t.kind === Track.Kind.Video);
      const media = new MediaStream([
        ...(visual?.mediaStreamTrack ? [visual.mediaStreamTrack] : []),
        ...all.filter((t) => t.kind === Track.Kind.Audio && t.mediaStreamTrack).map((t) => t.mediaStreamTrack!),
      ]);
      element.srcObject = media;
      if (media.getTracks().length) void element.play().catch(() => {});
    };
    const reset = () => {
      tracks.current.clear();
      if (video.current) video.current.srcObject = null;
    };

    next
      .on(RoomEvent.TrackSubscribed, (track: RemoteTrack) => {
        if (track.kind === Track.Kind.Video || track.kind === Track.Kind.Audio) {
          tracks.current.add(track);
          paint();
        }
      })
      .on(RoomEvent.TrackUnsubscribed, (track: RemoteTrack) => {
        tracks.current.delete(track);
        paint();
      })
      .on(RoomEvent.Reconnecting, () => change("Reconnecting…"))
      .on(RoomEvent.Reconnected, () => change("Connected"))
      .on(RoomEvent.Disconnected, () => {
        if (!active) return;
        change("Disconnected");
        again();
      });

    async function connect() {
      change("Connecting…");
      try {
        const response = await fetch(`/api/admin-live/${sessionId}`, { method: "POST", cache: "no-store" });
        if (!response.ok) {
          if (!active) return;
          change(response.status === 429 ? "Too many attempts" : "Broadcast unavailable");
          again();
          return;
        }
        const { url, token } = await response.json() as { url: string; token: string };
        if (!active) return;
        await next.connect(url, token);
        if (!active) return;
        change("Connected");
      } catch {
        if (!active) return;
        change("Could not connect");
        again();
      }
    }
    void connect();

    return () => {
      active = false;
      clearTimeout(retry);
      reset();
      void next.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId, attempt]);

  async function enableSound() {
    const element = video.current;
    if (element) {
      element.muted = false;
      void element.play().catch(() => {});
    }
    await room.current?.startAudio().catch(() => {});
  }

  function fullscreen() {
    const element = video.current;
    if (!element) return;
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    else if (element.requestFullscreen) void element.requestFullscreen().catch(() => {});
    else (element as HTMLVideoElement & { webkitEnterFullscreen?: () => void }).webkitEnterFullscreen?.();
  }

  return (
    <Card title="Live broadcast (watch only)">
      <div className="overflow-hidden rounded-lg bg-inverse">
        <video ref={video} autoPlay playsInline muted controls onVolumeChange={(e) => setMuted(e.currentTarget.muted)}
          className="aspect-video w-full bg-inverse object-contain" />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span role="status" className={`text-sm ${status === "Connected" ? "text-success" : "text-muted"}`}>LiveKit: {status}</span>
        {muted && status === "Connected" && <button type="button" className="btn" onClick={() => void enableSound()}>Turn sound on</button>}
        <button type="button" className="rounded-lg border border-border px-3 py-2 text-sm font-semibold" onClick={fullscreen}>Fullscreen</button>
        <span className="text-xs text-muted">Watch only · camera and microphone disabled</span>
      </div>
    </Card>
  );
}

export function LiveMonitor({ lang, initial }: { lang: string; initial: MonitorState }) {
  const [state, setState] = useState(initial);
  const [offline, setOffline] = useState(false);
  const [now, setNow] = useState<number | null>(null);
  const [connection, setConnection] = useState("Not connected");
  const version = useRef(initial.version);
  const { session, lot, bidding } = state;

  const load = async (signal?: AbortSignal) => {
    try {
      const response = await fetch(`/api/admin-live/${initial.session.id}?lang=${lang}`, { cache: "no-store", signal });
      setOffline(!response.ok);
      if (response.ok) {
        const next = await response.json() as MonitorState;
        if (next.version >= version.current) {
          version.current = next.version;
          setState(next);
        }
      }
    } catch {
      if (!signal?.aborted) setOffline(true);
    }
  };

  // Server-pushed auction updates through the existing SSE channel, with polling for presence and recovery.
  useEffect(() => {
    const controller = new AbortController();
    const auctionId = initial.session.auctionId;
    const source = new EventSource(`/api/live/${auctionId}/events`);
    source.addEventListener("auction", (event) => {
      const payload = parseAuctionBroadcast((event as MessageEvent).data);
      if (payload && payload.version > version.current) void load(controller.signal);
    });
    source.onerror = () => setOffline(true);
    source.onopen = () => void load(controller.signal);

    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      if (document.visibilityState === "visible") await load(controller.signal);
      const delay = document.visibilityState === "hidden" ? 10000 : 3000;
      timer = setTimeout(() => void tick(), delay + Math.random() * 400);
    };
    timer = setTimeout(() => void tick(), 1500);
    return () => {
      controller.abort();
      clearTimeout(timer);
      source.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial.session.id, initial.session.auctionId, lang]);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const ongoing = session.status === "live" || session.status === "paused";
  const end = session.endedAt ? Date.parse(session.endedAt) : now;
  const paused = (session.pausedAt && end ? Math.max(0, end - Date.parse(session.pausedAt)) : 0) + session.pausedSeconds * 1000;
  const elapsed = session.startedAt && end ? Math.max(0, end - Date.parse(session.startedAt) - paused) : 0;
  const lotTitle = lot ? (lot.source === "manual" ? lot.name : `Lot ${lot.number}: ${lot.name}`) : "Current lot";
  const joinHref = `/${lang}/auctions/${session.auctionId}?session=${session.id}`;

  return (
    <div className="mx-auto grid max-w-7xl gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="break-words font-display text-2xl">{session.title}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
            {badge(session.status === "live" ? "● Live" : session.status, statusTone(session.status))}
            <span>{session.location}</span>
            <span>Auctioneer: {session.auctioneer}</span>
            <span className="tabular-nums">{session.viewers} connected</span>
            <span>{offline ? "Reconnecting data…" : "Updates live"}</span>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={`/${lang}/admin/live-sessions`} className="rounded-lg border border-border px-4 py-2.5 font-semibold">Back</Link>
          {session.status === "live" && <Link href={joinHref} className="btn">Join Live (viewer)</Link>}
        </div>
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] xl:items-start">
        {ongoing ? <Video sessionId={session.id} onStatus={setConnection} /> : (
          <Card title="Broadcast">
            <p className="text-sm text-muted">This session is {session.status}. The LiveKit broadcast is no longer available.</p>
          </Card>
        )}

        <div className="grid gap-5">
          <Card title="Session information">
            <dl className="grid gap-2 text-sm sm:grid-cols-2">
              <div><dt className="text-xs text-muted">Status</dt><dd className="font-semibold uppercase">{session.status}</dd></div>
              <div><dt className="text-xs text-muted">Actual start</dt><dd>{date(session.startedAt)}</dd></div>
              <div><dt className="text-xs text-muted">Live duration</dt><dd className="tabular-nums">{session.startedAt && end ? duration(elapsed) : "—"}</dd></div>
              <div><dt className="text-xs text-muted">Connected viewers</dt><dd className="tabular-nums">{session.viewers}</dd></div>
              <div><dt className="text-xs text-muted">Connection</dt><dd>{ongoing ? connection : "Ended"}</dd></div>
              <div><dt className="text-xs text-muted">Auctioneer</dt><dd>{session.auctioneer}</dd></div>
              <div className="sm:col-span-2"><dt className="text-xs text-muted">Auctioneer contact</dt><dd>{session.contact || "—"}</dd></div>
              <div className="sm:col-span-2"><dt className="text-xs text-muted">Location</dt><dd>{session.location}</dd></div>
              <div className="sm:col-span-2"><dt className="text-xs text-muted">Description</dt><dd className="whitespace-pre-line text-muted">{session.description || "—"}</dd></div>
            </dl>
          </Card>

          <Card title={lotTitle}>
            {!lot ? <p className="text-sm text-muted">No lot is being presented.</p> : (
              <div className="grid gap-3 text-sm">
                {lot.media.length > 0 && (
                  <div className="flex gap-2 overflow-x-auto">
                    {lot.media.map((m) => m.mime.startsWith("video/")
                      ? <video key={m.id} src={`/api/media/${m.id}`} controls preload="metadata" className="h-36 rounded-lg" />
                      // eslint-disable-next-line @next/next/no-img-element
                      : <img key={m.id} src={`/api/media/${m.id}`} alt={lot.name} className="h-36 rounded-lg object-cover" />)}
                  </div>
                )}
                <dl className="grid grid-cols-2 gap-2 rounded-lg bg-surface p-3 tabular-nums">
                  <div><dt className="text-xs text-muted">Starting price</dt><dd className="font-bold">{formatTzs(lot.start)}</dd></div>
                  <div><dt className="text-xs text-muted">Bid increment</dt><dd className="font-bold">{formatTzs(lot.step)}</dd></div>
                  <div><dt className="text-xs text-muted">Current highest bid</dt><dd className="font-bold text-primary-strong">{formatTzs(bidding.highest)}</dd></div>
                  <div><dt className="text-xs text-muted">Minimum next bid</dt><dd className="font-bold">{formatTzs(bidding.next)}</dd></div>
                  <div><dt className="text-xs text-muted">Leading bidder</dt><dd>{bidding.leader || "—"}</dd></div>
                  <div><dt className="text-xs text-muted">Accepted bids</dt><dd>{bidding.count}</dd></div>
                </dl>
                <p className="flex items-center gap-2 font-semibold">
                  Bidding status: {badge(bidding.open ? "Open" : "Closed", bidding.open ? "bg-success-soft text-success" : "bg-surface text-muted")}
                </p>
                {lot.description && <p className="whitespace-pre-line break-words">{lot.description}</p>}
                {lot.specifications && <p className="whitespace-pre-line break-words text-xs text-muted">{lot.specifications}</p>}
              </div>
            )}
          </Card>
        </div>
      </div>

      <Card title={`Live bid history (${state.bids.length} newest accepted bids)`}>
        <Table empty="No accepted bids yet." head={["Lot", "Bidder", "Amount", "Bid time", "Status"]}
          rows={state.bids.map((b) => [
            b.lot, b.name, <span key="a" className="font-bold tabular-nums">{formatTzs(b.amount)}</span>,
            <span key="t" className="tabular-nums">{clock(b.at)}</span>,
            badge(b.status, "bg-success-soft text-success"),
          ])} />
      </Card>

      <Card title={`Participants (${session.viewers} connected, ${state.people.length} attended)`}>
        <Table empty="No participants have joined yet." head={["Name", "Role", "Contact", "Joined", "Connection", "Bids"]}
          rows={state.people.map((p) => [
            p.name, p.role, p.contact || "—", <span key="j" className="tabular-nums">{date(p.joinedAt)}</span>,
            badge(p.status, p.status === "Connected" ? "bg-success-soft text-success" : p.status === "Blocked" ? "bg-danger text-on-primary" : "bg-surface text-muted"),
            p.bids,
          ])} />
      </Card>

      <Card title="Auction lots and progress">
        <Table empty="No lots." head={["Lot", "Name", "Starting price", "Progress", "Current"]}
          rows={state.items.map((i) => [
            i.number, i.name, formatTzs(i.start),
            badge(i.progress, i.isCurrent ? "bg-primary/15 text-primary-strong" : "bg-surface text-muted"),
            i.isCurrent ? "Yes" : "",
          ])} />
      </Card>

      <Card title="Confirmed winners">
        <Table empty="No confirmed winners yet." head={["Lot", "Winner", "Winning bid", "Confirmed", "Follow-up"]}
          rows={state.winners.map((w) => [
            w.lot, w.name, <span key="a" className="font-bold tabular-nums">{formatTzs(w.amount)}</span>,
            date(w.confirmedAt), w.status,
          ])} />
      </Card>
    </div>
  );
}
