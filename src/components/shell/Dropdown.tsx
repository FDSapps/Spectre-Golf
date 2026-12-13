"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

// A header drop-down that closes when you tap elsewhere or move to another page.
export function Dropdown({ className, children }: { className?: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);
  const pathname = usePathname();
  useEffect(() => {
    if (ref.current) ref.current.open = false;
  }, [pathname]);
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      if (ref.current?.open && !ref.current.contains(e.target as Node)) ref.current.open = false;
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, []);
  return (
    <details ref={ref} className={`menu relative ${className ?? ""}`}>
      {children}
    </details>
  );
}
