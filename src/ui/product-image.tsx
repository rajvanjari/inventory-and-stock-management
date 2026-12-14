"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";

export function ProductImageForm({ path, hasImage }: { path: string; hasImage: boolean }) {
  const router = useRouter();
  const busy = useRef(false);
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; error?: boolean }>();
  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    const form = event.currentTarget;
    const image = new FormData(form).get("image");
    if (!(image instanceof File) || image.size < 1 || image.size > 5_000_000) {
      setFeedback({ text: "Choose a JPEG, PNG or WebP image up to 5 MB.", error: true });
      return;
    }
    busy.current = true;
    setPending(true);
    setFeedback(undefined);
    try {
      const response = await fetch(path, { method: "POST", body: image });
      const result = await response.json() as { message?: string; error?: string };
      setFeedback({ text: result.message ?? result.error ?? "The image could not be saved.", error: !response.ok });
      if (response.ok) { form.reset(); router.refresh(); }
    } catch {
      setFeedback({ text: "The image could not be uploaded. Try again.", error: true });
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  return <form onSubmit={upload} className="stack product-image-form" aria-busy={pending}>
    <label className="field">Product image<input name="image" type="file" accept="image/jpeg,image/png,image/webp" required /></label>
    {feedback && <p role={feedback.error ? "alert" : "status"} className={`notice ${feedback.error ? "danger" : "success"}`}>{feedback.text}</p>}
    <button className="button secondary" disabled={pending}>{pending ? "Uploading…" : hasImage ? "Replace image" : "Upload image"}</button>
  </form>;
}
