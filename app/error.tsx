"use client";

import Link from "next/link";
import { useEffect } from "react";

export default function ErrorPage({ reset }: { reset: () => void }) {
  useEffect(() => { document.getElementById("error-title")?.focus(); }, []);
  return <main className="auth-main"><div className="auth-box stack">
    <h1 id="error-title" tabIndex={-1}>This page could not load</h1>
    <p>Try opening it again. If the issue continues, return to your workspace.</p>
    <button type="button" className="button" onClick={reset}>Try again</button>
    <Link href="/enter">Open your workspaces</Link>
  </div></main>;
}
