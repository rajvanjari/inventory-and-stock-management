import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import Link from "next/link";
import { store } from "@/server/db";
import { sessionCookie, sessionUser, workspaces } from "@/server/auth";

export default async function Enter() {
  const db = store();
  const user = sessionUser(db, (await cookies()).get(sessionCookie)?.value);
  if (!user) redirect("/login");
  const options = workspaces(db, user.id);
  if (options.length === 1) redirect(`/workspace/${options[0].id}`);
  return <main className="auth-main"><div className="surface auth-box"><h1>Your workspaces</h1>
    {options.length ? <ul className="plain-list">{options.map(option => <li key={option.id}><Link href={`/workspace/${option.id}`}>{option.name}</Link></li>)}</ul>
      : <p>Your account has no active workspaces.</p>}
    <Link href="/">PartFleet home</Link></div></main>;
}
