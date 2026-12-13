"use client";

import { useRef, useState } from "react";

// Badge photo picker. Shrinks the chosen photo in the browser (a square-ish
// JPEG, 640 px at most) before it is sent, so phone photos upload quickly.
export function PhotoPicker({ name, current, initials }: { name: string; current?: string | null; initials: string }) {
  const file = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(current ?? null);
  const [removed, setRemoved] = useState(false);
  const [busy, setBusy] = useState(false);

  async function pick(f: File | undefined) {
    if (!f || !file.current) return;
    setBusy(true);
    try {
      const small = await shrink(f);
      const dt = new DataTransfer();
      dt.items.add(small);
      file.current.files = dt.files;
      setPreview(URL.createObjectURL(small));
      setRemoved(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex items-center gap-4">
      <span className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-full border border-[var(--accent-line)] bg-[var(--accent-wash)] text-xl font-semibold text-[var(--accent)]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {preview ? <img src={preview} alt="Badge photo" className="h-full w-full object-cover" /> : initials}
      </span>
      <div className="flex flex-wrap items-center gap-2">
        <label className="btn flex cursor-pointer items-center text-sm">
          {busy ? "Preparing…" : preview ? "Change photo" : "Add badge photo"}
          <input type="file" accept="image/*" className="sr-only" onChange={(e) => pick(e.target.files?.[0])} />
        </label>
        {preview && (
          <button
            type="button"
            className="min-h-11 px-2 text-sm text-[var(--ink-3)]"
            onClick={() => {
              setPreview(null);
              setRemoved(true);
              if (file.current) file.current.value = "";
            }}
          >
            Remove
          </button>
        )}
      </div>
      <input ref={file} type="file" name={name} className="hidden" tabIndex={-1} aria-hidden="true" />
      {removed && <input type="hidden" name="removePhoto" value="1" />}
    </div>
  );
}

async function shrink(f: File): Promise<File> {
  const img = await createImageBitmap(f).catch(() => null);
  if (!img) return f; // let the server explain if it can't be used
  const max = 640;
  const scale = Math.min(1, max / Math.max(img.width, img.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(img.width * scale);
  canvas.height = Math.round(img.height * scale);
  canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.85));
  return blob ? new File([blob], "badge.jpg", { type: "image/jpeg" }) : f;
}
