"use client";

import { useEffect, useState } from "react";
import type { ChatText } from "@/lib/chat-i18n";
import {
  pushKeyAction,
  subscribePushAction,
  unsubscribePushAction,
} from "@/app/courses/[courseId]/chat/actions";

type State = "loading" | "unsupported" | "install" | "off" | "on" | "blocked";

function keyBytes(base64: string) {
  const pad = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

// Turns new-message notifications on or off for this phone or computer.
// iPhones only allow them once Spectre is added to the Home Screen.
export function PushToggle({ courseId, t }: { courseId: string; t: ChatText }) {
  const [state, setState] = useState<State>("loading");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const ios = /iPad|iPhone|iPod/.test(navigator.userAgent);
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
      setState(ios && !standalone ? "install" : "unsupported");
      return;
    }
    if (Notification.permission === "denied") {
      setState("blocked");
      return;
    }
    navigator.serviceWorker
      .register("/sw.js")
      .then((reg) => reg.pushManager.getSubscription())
      .then((sub) => setState(sub ? "on" : "off"))
      .catch(() => setState("unsupported"));
  }, []);

  const turnOn = async () => {
    setBusy(true);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setState(permission === "denied" ? "blocked" : "off");
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: keyBytes(await pushKeyAction()),
      });
      await subscribePushAction(courseId, sub.toJSON(), navigator.userAgent);
      setState("on");
    } catch (e) {
      console.error(e);
    } finally {
      setBusy(false);
    }
  };

  const turnOff = async () => {
    setBusy(true);
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        await unsubscribePushAction(courseId, sub.endpoint);
        await sub.unsubscribe();
      }
      setState("off");
    } finally {
      setBusy(false);
    }
  };

  if (state === "loading" || state === "unsupported") return null;
  if (state === "install" || state === "blocked")
    return (
      <p className="px-1 text-xs text-[var(--ink-3)]">
        🔔 {state === "install" ? t.pushInstall : t.pushBlocked}
      </p>
    );
  return (
    <div className="flex items-center justify-between gap-3 px-1 text-sm">
      <span>🔔 {t.pushLabel}</span>
      <button
        type="button"
        role="switch"
        aria-checked={state === "on"}
        aria-label={t.pushLabel}
        disabled={busy}
        onClick={state === "on" ? turnOff : turnOn}
        className="switch"
      />
    </div>
  );
}
