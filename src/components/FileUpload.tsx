"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@supabase/supabase-js";
import { finishUploadAction, startUploadAction } from "@/app/courses/[courseId]/data/actions";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!.replace(/\/(rest\/v1\/?)?$/, "");

// Upload files for one data source. Files go straight from the browser to
// private storage through one-time links, so large files are fine.
export function FileUpload({ courseId, source, accept }: { courseId: string; source: string; accept: string }) {
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function upload(files: FileList) {
    const storage = createClient(url, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!).storage.from("course-files");
    let done = 0;
    setMsg(null);
    for (const file of Array.from(files)) {
      setBusy(`Uploading ${file.name}…`);
      const start = await startUploadAction(courseId, source, { name: file.name, size: file.size, type: file.type });
      if ("error" in start) {
        setMsg({ ok: false, text: start.error });
        continue;
      }
      const { error } = await storage.uploadToSignedUrl(start.path, start.token, file, { contentType: file.type || undefined });
      await finishUploadAction(courseId, start.id, !error);
      if (error) setMsg({ ok: false, text: `${file.name} didn't upload: ${error.message}` });
      else done += 1;
    }
    setBusy(null);
    if (done) setMsg({ ok: true, text: `Uploaded ${done} ${done === 1 ? "file" : "files"}.` });
    if (input.current) input.current.value = "";
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-2">
      <input
        ref={input}
        type="file"
        multiple
        accept={accept}
        className="hidden"
        onChange={(e) => e.target.files?.length && upload(e.target.files)}
      />
      <button type="button" className="btn-pri self-start" disabled={!!busy} onClick={() => input.current?.click()}>
        {busy ? "Uploading…" : "Upload files"}
      </button>
      {busy && <p className="text-sm text-[var(--ink-2)]">{busy}</p>}
      {msg && (
        <p role={msg.ok ? "status" : "alert"} className={`text-sm ${msg.ok ? "text-[var(--ok)]" : "text-[var(--bad)]"}`}>
          {msg.text}
        </p>
      )}
    </div>
  );
}
