"use client";

import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ConfirmDialog } from "./confirm-dialog";

type Payload = { error?: string; href?: string; message?: string; verification?: string; reset?: string | null; fields?: { name: string; message: string }[] };
export const stringField = (form: FormData, field: string) => String(form.get(field) ?? "");
export const numberField = (form: FormData, field: string) => Number(form.get(field) || 0);

export function ActionForm({ command, label, children, collect, onSuccess, reset = false, confirm, className = "", disabled = false }:
  { command: string; label: string; children?: ReactNode; collect: (form: FormData) => unknown;
    onSuccess?: (result: Payload) => void; reset?: boolean; confirm?: string; className?: string; disabled?: boolean }) {
  const router = useRouter();
  const guard = useRef(false);
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<Payload>({});
  const error = useRef<HTMLParagraphElement>(null);

  const [confirmation, setConfirmation] = useState<{ form: HTMLFormElement; values: FormData }>();
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (guard.current || confirmation) return;
    const form = event.currentTarget;
    const values = new FormData(form);
    if (confirm) { setConfirmation({ form, values }); return; }
    void send(form, values);
  }

  async function send(form: HTMLFormElement, values: FormData) {
    if (guard.current) return;
    guard.current = true;
    setPending(true);
    setFeedback({});
    try {
      const input = await collect(values);
      const response = await fetch(`/api/action/${command}`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input),
      });
      const result = await response.json() as Payload;
      setFeedback(result);
      if (response.ok) {
        if (reset) form.reset();
        onSuccess?.(result);
        if (result.href) router.push(result.href);
        else router.refresh();
      } else {
        requestAnimationFrame(() => error.current?.focus());
      }
    } catch (reason) {
      setFeedback({ error: reason instanceof Error && reason.message.startsWith("Choose a") ? reason.message : "The submission could not be sent. Try again." });
      requestAnimationFrame(() => error.current?.focus());
    } finally {
      setPending(false);
      guard.current = false;
    }
  }

  return <form className={className} onSubmit={submit} aria-busy={pending}>
    {children}
    {confirmation && confirm && <ConfirmDialog title={label} detail={confirm} label={label}
      onCancel={() => setConfirmation(undefined)} onConfirm={() => {
        setConfirmation(undefined);
        void send(confirmation.form, confirmation.values);
      }} />}
    {pending && <span className="sr-only" role="status">Submitting {label.toLowerCase()}</span>}
    {feedback.error && <div className="notice danger">
      <p tabIndex={-1} ref={error} role="alert">{feedback.error}</p>
      {feedback.fields?.length ? <ul>{feedback.fields.map((field, index) => <li key={index}>{field.name ? `${field.name.replaceAll("_", " ")}: ` : ""}{field.message}</li>)}</ul> : null}
    </div>}
    {feedback.message && <p className="notice success" role="status">{feedback.message}</p>}
    <button className="button" disabled={pending || disabled} type="submit">{pending ? "Working…" : label}</button>
  </form>;
}

export function Field({ label, name, type = "text", required, defaultValue, maxLength, min, max, step, autoComplete }:
  { label: string; name: string; type?: string; required?: boolean; defaultValue?: string | number;
    maxLength?: number; min?: number; max?: number; step?: string; autoComplete?: string }) {
  return <label className="field"><span>{label}{required && <span className="required" aria-hidden> *</span>}</span>
    <input name={name} type={type} required={required} defaultValue={defaultValue} maxLength={maxLength}
      min={min} max={max} step={step} autoComplete={autoComplete} /></label>;
}
