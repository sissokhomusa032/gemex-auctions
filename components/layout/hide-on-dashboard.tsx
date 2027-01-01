"use client";

import { usePathname } from "next/navigation";
import { Suspense } from "react";

function Hide({ children }: { children: React.ReactNode }) {
  const [, , area, page] = usePathname().split("/");
  return area === "auctioneer" || (area === "admin" && page !== "migrations") ? null : children;
}

// Hides the public website header and footer on the dashboard.
export function HideOnDashboard({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={children}>
      <Hide>{children}</Hide>
    </Suspense>
  );
}
