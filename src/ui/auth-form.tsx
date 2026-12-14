"use client";

import Link from "next/link";
import { useState } from "react";
import { ActionForm, Field, stringField } from "./forms";

export function AuthForm({ mode, token }: { mode: string; token?: string }) {
  const [link, setLink] = useState<string>();
  const [requested, setRequested] = useState(false);
  const signup = mode === "signup";
  const forgot = mode === "forgot-password";
  const verify = mode === "verify-email";
  const reset = mode === "reset-password";
  const command = signup ? "register" : forgot ? "forgot" : verify ? "verify" : reset ? "reset" : "login";
  const title = signup ? "Create your workspace" : forgot ? "Reset your password" : verify ? "Verify your email" : reset ? "Choose a new password" : "Sign in to PartFleet";
  return <>
    <h1>{title}</h1>
    <p className="muted">{signup ? "Set up your business and its first warehouse." : verify ? "Confirm the email address for your workspace." : forgot ? "Enter your account email." : reset ? "Use at least 12 characters." : "Open your business workspace."}</p>
    {requested ? <div className="notice info" role="status">{signup ? "Your workspace is ready for email verification." : "If an eligible account exists, a reset has been requested."}
      {link && <p><Link href={link}>{signup ? "Open local verification link" : "Open local password reset link"}</Link></p>}</div> :
    <ActionForm command={command} label={signup ? "Create workspace" : verify ? "Verify email" : forgot ? "Request reset" : reset ? "Save new password" : "Sign in"}
      className="stack" collect={form => ({ ...Object.fromEntries(form), token, email: stringField(form, "email") })}
      onSuccess={result => { if (signup || forgot) { setRequested(true); setLink(result.verification ?? result.reset ?? undefined); } }} disabled={(verify || reset) && !token}>
      {signup && <Field label="Full name" name="name" autoComplete="name" required maxLength={100} />}
      {!verify && !reset && <Field label="Work email" name="email" type="email" autoComplete="email" required maxLength={254} />}
      {!verify && !forgot && <Field label={reset ? "New password" : "Password"} name="password" type="password" autoComplete={signup || reset ? "new-password" : "current-password"} required maxLength={128} />}
      {signup && <><Field label="Business name" name="organization" autoComplete="organization" required maxLength={120} /><Field label="Primary warehouse" name="warehouse" required maxLength={120} /></>}
      {(verify || reset) && !token && <p className="notice danger">Open the link generated for your account.</p>}
    </ActionForm>}
    <div className="auth-links">{mode === "login" ? <><Link href="/forgot-password">Forgot password?</Link><Link href="/signup">Create an account</Link></> : <Link href="/login">Back to sign in</Link>}</div>
    <p className="local-note">Local evaluation. Email links are shown in this browser.</p>
  </>;
}
