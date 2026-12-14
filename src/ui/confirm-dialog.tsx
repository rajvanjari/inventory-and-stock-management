"use client";

import { useEffect, useId, useRef } from "react";

export function ConfirmDialog({ title, detail, label, onCancel, onConfirm }: {
  title: string; detail: string; label: string; onCancel: () => void; onConfirm: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const heading = useId();
  const description = useId();
  useEffect(() => {
    const element = dialog.current!;
    const focused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    element.showModal();
    cancel.current?.focus();
    return () => {
      element.close();
      if (focused?.isConnected) focused.focus();
    };
  }, []);
  return <dialog ref={dialog} className="confirm-dialog" aria-labelledby={heading} aria-describedby={description}
    onCancel={event => { event.preventDefault(); onCancel(); }}>
    <h2 id={heading}>{title}</h2><p id={description}>{detail}</p>
    <div className="confirm-actions"><button type="button" className="button secondary" ref={cancel} onClick={onCancel}>Cancel</button>
      <button type="button" className="button" onClick={onConfirm}>{label}</button></div>
  </dialog>;
}
