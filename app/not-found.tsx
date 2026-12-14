import Link from "next/link";

export default function NotFound() {
  return <main className="auth-main"><div className="auth-box stack">
    <h1>Page unavailable</h1><p>The page or record you requested could not be found.</p>
    <Link className="button" href="/enter">Open your workspaces</Link><Link href="/">PartFleet home</Link>
  </div></main>;
}
