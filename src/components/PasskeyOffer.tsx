"use client";

import { useEffect, useState } from "react";
import { useUser } from "@clerk/nextjs";

const DISMISS_KEY = "spectre.passkeyOfferDismissed";

// After a code sign-in, offers to save a passkey so next time is Face ID or a
// fingerprint instead of a texted code. Hidden once the person has a passkey,
// on browsers without passkey support, or after "Not now" on this device.
export function PasskeyOffer() {
  const { user, isLoaded } = useUser();
  const [show, setShow] = useState(false);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!isLoaded || !user) return;
    let dismissed = false;
    try {
      dismissed = localStorage.getItem(DISMISS_KEY) === "1";
    } catch {}
    setShow(!dismissed && user.passkeys.length === 0 && "PublicKeyCredential" in window);
  }, [isLoaded, user]);

  if (!show || !user) return null;

  async function save() {
    setBusy(true);
    setMsg("");
    try {
      await user!.createPasskey();
      setMsg("Saved. Next time, sign in with Face ID or your fingerprint.");
      setTimeout(() => setShow(false), 2500);
    } catch (e) {
      const code = (e as { errors?: { code?: string }[]; code?: string })?.errors?.[0]?.code ?? (e as { code?: string })?.code;
      if (code !== "passkey_registration_cancelled" && code !== "passkey_operation_aborted") {
        setMsg("That didn't work on this phone. You can keep signing in with a code.");
      }
    } finally {
      setBusy(false);
    }
  }

  function notNow() {
    try {
      localStorage.setItem(DISMISS_KEY, "1");
    } catch {}
    setShow(false);
  }

  return (
    <div className="mt-6 rounded-xl border border-[#2b4a72] bg-[var(--navy-deep)] p-4">
      <div className="font-semibold">Sign in faster next time</div>
      <p className="mt-1 text-sm text-slate-300">
        Use Face ID or your fingerprint instead of waiting for a code. Skip this if you share this phone.
      </p>
      {msg && <p className="mt-2 text-sm text-sky-200">{msg}</p>}
      <div className="mt-3 flex gap-3">
        <button
          onClick={save}
          disabled={busy}
          className="min-h-11 rounded-lg bg-[var(--sky)] px-4 font-semibold text-[#06213d] disabled:opacity-60"
        >
          Turn on
        </button>
        <button onClick={notNow} className="min-h-11 rounded-lg px-4 text-slate-300">
          Not now
        </button>
      </div>
    </div>
  );
}
