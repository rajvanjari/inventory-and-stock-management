"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

export function ImportProgress({ processed, total }: { processed: number; total: number }) {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => { if (document.visibilityState === "visible") router.refresh(); }, 1700);
    return () => clearInterval(timer);
  }, [router]);
  return <div className="import-progress inner-pad" role="status">
    <p>{processed.toLocaleString("en-IN")} of {total.toLocaleString("en-IN")} rows processed</p>
    <progress aria-label="Rows processed" value={processed} max={total || 1} />
    <small>{processed ? "This page updates as rows are processed." : "Waiting for the import worker. You can leave this page and return from import history."}</small>
  </div>;
}
