"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Icon } from "./icons";
import type { NavItem } from "./nav";

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(href + "/");
}

// The labelled icon rail on the left (tablet and desktop).
export function Rail({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Areas" className="rail hidden w-[88px] shrink-0 flex-col gap-1.5 overflow-y-auto bg-[var(--navy)] px-2 py-2.5 md:flex">
      {items.map((it) => (
        <Link key={it.href} href={it.href} className={isActive(pathname, it.href) ? "on" : ""} aria-current={isActive(pathname, it.href) ? "page" : undefined}>
          <Icon name={it.icon} />
          <span>{it.label}</span>
        </Link>
      ))}
    </nav>
  );
}

// The same places as a slide-in menu on phones.
export function PhoneMenu({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [pathname]);
  if (items.length < 2) return null;
  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="-ml-1 flex h-11 w-11 items-center justify-center rounded-lg text-[#eef6fc] md:hidden"
        aria-label="Menu"
        aria-expanded={open}
      >
        <Icon name="menu" />
      </button>
      {open && (
        <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button className="absolute inset-0 bg-black/40" aria-label="Close menu" onClick={() => setOpen(false)} />
          <nav className="rail-drawer absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col gap-1.5 bg-[var(--navy)] p-3 pt-[max(12px,env(safe-area-inset-top))]">
            <div className="mb-2 flex items-center justify-between">
              <Brand />
              <button onClick={() => setOpen(false)} className="flex h-11 w-11 items-center justify-center text-[#eef6fc]" aria-label="Close menu">
                <Icon name="close" />
              </button>
            </div>
            {items.map((it) => (
              <Link key={it.href} href={it.href} className={isActive(pathname, it.href) ? "on" : ""} aria-current={isActive(pathname, it.href) ? "page" : undefined}>
                <Icon name={it.icon} />
                <span>{it.label}</span>
              </Link>
            ))}
          </nav>
        </div>
      )}
    </>
  );
}

export function Brand() {
  return (
    <Link href="/" className="flex items-center gap-2 text-[15px] font-bold tracking-[.14em] text-[#eef6fc]">
      <span className="h-2.5 w-2.5 rounded-[3px] bg-[var(--sky)]" />
      SPECTRE
    </Link>
  );
}
