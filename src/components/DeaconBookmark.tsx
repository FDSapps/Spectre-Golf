"use client";

import { useEffect, useRef, useState } from "react";

// Makes the "Pull from Deacon" bookmark. The link carries a new token, so
// it is shown once; making another retires the old bookmark.
export function DeaconBookmark({
  make,
  hasToken,
}: {
  make: () => Promise<{ href: string; token: string } | { error: string }>;
  hasToken: boolean;
}) {
  const [href, setHref] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [copied, setCopied] = useState<"link" | "token" | null>(null);
  const link = useRef<HTMLAnchorElement>(null);

  // React won't render a javascript: link, so set it directly.
  useEffect(() => {
    if (href && link.current) link.current.setAttribute("href", href);
  }, [href]);

  async function go() {
    setBusy(true);
    setError(null);
    const res = await make();
    setBusy(false);
    if ("error" in res) setError(res.error);
    else {
      setHref(res.href);
      setToken(res.token);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <span className="lbl">Daily pull from Deacon</span>
      {!href && (
        <>
          <p className="text-sm text-[var(--ink-2)]">
            Deacon has no export or API yet, so Spectre copies the tests
            through a bookmark. Once a day, open Deacon&rsquo;s Calendar
            (signed in) and click the bookmark. The first run copies
            everything; later runs copy the last few days.
          </p>
          <button
            type="button"
            onClick={go}
            disabled={busy}
            className="btn-pri self-start"
          >
            {busy ? "Making…" : hasToken ? "Make a new bookmark" : "Make the bookmark"}
          </button>
          {hasToken && (
            <p className="text-xs text-[var(--ink-3)]">
              A new bookmark stops the old one from working.
            </p>
          )}
        </>
      )}
      {href && (
        <div className="flex flex-col gap-2 rounded-lg border border-[var(--hair)] p-3">
          <p className="text-sm">
            Drag this to your bookmarks bar (shown once):
          </p>
          <a
            ref={link}
            onClick={(e) => e.preventDefault()}
            className="self-start rounded-lg bg-[var(--accent)] px-3 py-2 text-sm font-bold text-white"
            title="Drag me to the bookmarks bar"
          >
            Pull from Deacon
          </a>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="btn min-h-[34px] px-3 text-[13px]"
              onClick={async () => {
                await navigator.clipboard.writeText(href);
                setCopied("link");
              }}
            >
              {copied === "link" ? "Copied" : "Copy as text instead"}
            </button>
            {token && (
              <button
                type="button"
                className="btn min-h-[34px] px-3 text-[13px]"
                title="For the Deacon runner on your Mac (courses.env)"
                onClick={async () => {
                  await navigator.clipboard.writeText(token);
                  setCopied("token");
                }}
              >
                {copied === "token" ? "Copied" : "Copy token for the Mac runner"}
              </button>
            )}
          </div>
          <ol className="list-decimal pl-5 text-sm text-[var(--ink-2)]">
            <li>Open deacon.usga.org and sign in.</li>
            <li>Pick the course and open its Calendar.</li>
            <li>Click &ldquo;Pull from Deacon&rdquo;. A box shows progress.</li>
          </ol>
        </div>
      )}
      {error && <p className="text-sm text-[var(--bad)]">{error}</p>}
    </div>
  );
}
