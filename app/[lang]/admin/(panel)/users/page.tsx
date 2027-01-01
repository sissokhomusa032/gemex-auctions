import { Suspense } from "react";
import { UserTable } from "@/components/admin/user-table";
import { eastAfricaDate, loading } from "@/components/admin/ui";
import { requireAdmin } from "@/lib/admin";
import { listUsers } from "@/lib/users";

async function Users({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  const admin = await requireAdmin(lang, "/users");
  const date = (value: Date | null) => (value ? eastAfricaDate.format(value) : "");
  const rows = (await listUsers()).map((row) => ({ ...row, created: date(row.created), verified: date(row.verified), deactivated: date(row.deactivated) }));
  return <UserTable userId={admin.id} rows={rows} />;
}

export default function AdminUsersPage({ params }: PageProps<"/[lang]/admin/users">) {
  return (
    <Suspense fallback={loading}>
      <Users params={params} />
    </Suspense>
  );
}
