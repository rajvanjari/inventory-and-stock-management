import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { can, DomainError, membership } from "@/server/access";
import { sessionCookie, sessionUser } from "@/server/auth";
import { store } from "@/server/db";
import { Shell } from "@/ui/shell";

export default async function WorkspaceLayout({ params, children }: { params: Promise<{ org: string }>; children: ReactNode }) {
  const { org } = await params;
  const db = store();
  const user = sessionUser(db, (await cookies()).get(sessionCookie)?.value);
  if (!user) redirect("/login");

  try {
    const actor = membership(db, user.id, org);
    return <Shell base={`/workspace/${org}`} orgName={actor.orgName} demo={Boolean(actor.demo)} user={user.name} role={actor.role}
      allowStock={can(actor, "stock")} allowImport={can(actor, "import")} allowAudit={can(actor, "audit")}
      allowSettings={can(actor, "settings")}>{children}</Shell>;
  } catch (error) {
    if (!(error instanceof DomainError)) throw error;
    return <main className="auth-main"><div className="auth-box stack"><h1>Workspace access denied</h1>
      <p>{error.message}</p><Link href="/enter">Open your workspaces</Link></div></main>;
  }
}
