import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { LiveMonitor } from "@/components/admin/live-monitor";
import { loading } from "@/components/admin/ui";
import { requireAdmin } from "@/lib/admin";
import { monitorAccess, monitorState } from "@/lib/admin-live";

async function Monitor({ params }: { params: Promise<{ lang: string; id: string }> }) {
  await connection();
  const { lang, id } = await params;
  const admin = await requireAdmin(lang, /^\d+$/.test(id) ? `/live-sessions/${id}` : "/live-sessions");
  const state = /^\d+$/.test(id) ? await monitorState(Number(id), lang) : null;
  if (!state) notFound();
  await monitorAccess(state.session.id, admin);
  return <LiveMonitor key={state.session.id} lang={lang} initial={state} />;
}

export default function AdminLiveSessionPage({ params }: { params: Promise<{ lang: string; id: string }> }) {
  return <Suspense fallback={loading}><Monitor params={params} /></Suspense>;
}
