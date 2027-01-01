import { connection } from "next/server";
import { Suspense } from "react";
import { AdminShell } from "@/components/admin/shell";
import { getAdmin } from "@/lib/admin";

// Each page redirects visitors who are not admins, because only it knows its own address.
async function Frame({ params, children }: { params: Promise<{ lang: string }>; children: React.ReactNode }) {
  await connection();
  const { lang } = await params;
  const admin = await getAdmin();
  return admin ? <AdminShell lang={lang} name={admin.name}>{children}</AdminShell> : children;
}

export default function AdminLayout({ children, params }: { children: React.ReactNode; params: Promise<{ lang: string }> }) {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-xl bg-surface" />}>
      <Frame params={params}>{children}</Frame>
    </Suspense>
  );
}
