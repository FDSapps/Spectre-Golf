"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

// The ControlPoint record layout Spectre uses for its sections: a "Needs
// attention" row, summary cards on the left, and the chosen card's detail
// in a panel on the right (a full-screen sheet on phones). Empty fields are
// hidden until asked for; sections not in use are listed instead of shown.

export type Tone = "ok" | "warn" | "bad" | "wait" | "acc";
export type Field = { k: string; v?: string | null; wide?: boolean };
export type SectionCard = {
  id: string;
  title: string;
  pill: { label: string; tone: Tone };
  facts: Field[];
  more?: string;
  groups: { title: string; fields: Field[] }[];
  tables?: { title: string; head: string[]; rows: string[][]; empty?: string }[];
  actions?: { label: string; href: string; primary?: boolean }[];
  note?: string;
  avatar?: string; // initials shown on the card, for people
  photoUrl?: string | null; // a photo shown in place of the initials
  chips?: { title: string; items: string[]; empty?: string }[];
  text?: { title: string; body?: string | null; empty?: string }; // a long written description
  subtitle?: string;
  variant?: "add"; // a dashed "+ Add …" card
  extra?: React.ReactNode; // shown at the end of the detail panel (forms, buttons)
};
export type Attention = {
  title: string;
  detail: string;
  tone: "bad" | "warn" | "info";
  go: { label: string; section?: string; href?: string };
};

const filled = (f: Field) => f.v !== null && f.v !== undefined && f.v !== "";

export function SectionCards({
  attention,
  cards,
  notInUse,
  initial,
  toolbar,
}: {
  attention: Attention[];
  cards: SectionCard[];
  notInUse?: string;
  initial?: string;
  toolbar?: React.ReactNode; // shown above the cards (e.g. a view toggle)
}) {
  const [open, setOpen] = useState<string | null>(initial ?? null);
  const [showEmpty, setShowEmpty] = useState(false);
  const card = cards.find((c) => c.id === open);

  // Keep the open section in the address, so a link or refresh lands on it.
  useEffect(() => {
    const url = new URL(window.location.href);
    if (open) url.searchParams.set("section", open);
    else url.searchParams.delete("section");
    window.history.replaceState(null, "", url);
  }, [open]);

  return (
    <div className="flex flex-col gap-4">
      {attention.length > 0 && (
        <section aria-label="Needs attention" className="flex flex-col gap-2">
          <span className="lbl">Needs attention · {attention.length}</span>
          <div className="grid gap-2 [grid-template-columns:repeat(auto-fit,minmax(260px,1fr))]">
            {attention.map((a) => {
              const inner = (
                <>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="font-semibold">{a.title}</span>
                    <span className="text-xs text-[var(--ink-2)]">{a.detail}</span>
                  </span>
                  <span className="whitespace-nowrap text-xs text-[var(--accent)]">{a.go.label} ›</span>
                </>
              );
              return a.go.href ? (
                <Link key={a.title} href={a.go.href} className={`att ${a.tone}`}>
                  {inner}
                </Link>
              ) : (
                <button key={a.title} type="button" className={`att ${a.tone}`} onClick={() => setOpen(a.go.section ?? null)}>
                  {inner}
                </button>
              );
            })}
          </div>
        </section>
      )}

      <div className="flex flex-wrap items-start gap-4">
        <section aria-label="Sections" className="flex min-w-0 flex-[999_1_520px] flex-col gap-2.5">
          {toolbar}
          <div className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(250px,1fr))]">
            {cards.map((c) => (
              <button
                key={c.id}
                type="button"
                className={`sec-card ${c.variant === "add" ? "sec-card-add" : ""}`}
                aria-pressed={open === c.id}
                onClick={() => setOpen(open === c.id ? null : c.id)}
              >
                <span className="flex w-full items-center justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-2.5">
                    {(c.avatar || c.photoUrl) && <Avatar text={c.avatar} photoUrl={c.photoUrl} size={40} />}
                    <span className="flex min-w-0 flex-col">
                      <span className="truncate text-sm font-semibold">{c.title}</span>
                      {c.subtitle && <span className="truncate text-xs text-[var(--ink-3)]">{c.subtitle}</span>}
                    </span>
                  </span>
                  {c.variant !== "add" && (
                    <span className={`pill p-${c.pill.tone}`}>
                      <i />
                      {c.pill.label}
                    </span>
                  )}
                </span>
                <span className="flex w-full flex-col gap-1.5">
                  {c.facts.map((f) => (
                    <span key={f.k} className="sec-fact">
                      <span>{f.k}</span>
                      <span>{filled(f) ? f.v : "—"}</span>
                    </span>
                  ))}
                </span>
                {c.more && <span className="text-xs text-[var(--accent)]">{c.more}</span>}
              </button>
            ))}
          </div>
          {notInUse && <p className="text-xs text-[var(--ink-3)]">{notInUse}</p>}
        </section>

        {card && (
          <aside
            aria-label={card.title}
            className="fixed inset-0 z-40 flex flex-col gap-3.5 overflow-y-auto bg-[var(--panel)] p-4 md:static md:z-auto md:max-w-[480px] md:flex-[1_1_400px] md:rounded-xl md:border md:border-[var(--hair-2)] md:px-[18px]"
          >
            <div className="flex items-center gap-2.5">
              {(card.avatar || card.photoUrl) && <Avatar text={card.avatar} photoUrl={card.photoUrl} size={72} />}
              <div className="flex min-w-0 flex-col items-start gap-1">
                <h2 className="text-base font-semibold">{card.title}</h2>
                {card.subtitle && card.variant !== "add" && <span className="text-sm text-[var(--ink-2)]">{card.subtitle}</span>}
              </div>
              {card.variant !== "add" && (
                <span className={`pill p-${card.pill.tone} self-start`}>
                  <i />
                  {card.pill.label}
                </span>
              )}
              <button
                type="button"
                onClick={() => setOpen(null)}
                aria-label="Close"
                className="ml-auto flex h-11 w-11 items-center justify-center rounded-full text-xl text-[var(--ink-3)] hover:bg-[var(--soft)]"
              >
                ×
              </button>
            </div>

            {card.groups.map((g) => {
              const shown = g.fields.filter((f) => showEmpty || filled(f));
              if (!shown.length) return null;
              return (
                <div key={g.title} className="flex flex-col gap-2 border-t border-[var(--hair)] pt-2.5">
                  <span className="lbl">{g.title}</span>
                  <dl className="kv">
                    {shown.map((f) => (
                      <div key={f.k} className={`contents ${f.wide ? "[&>dd]:col-span-2" : ""}`}>
                        <dt>{f.k}</dt>
                        <dd>{filled(f) ? f.v : "—"}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              );
            })}

            {(card.chips ?? []).map((c) => (
              <div key={c.title} className="flex flex-col gap-2 border-t border-[var(--hair)] pt-2.5">
                <span className="lbl">{c.title}</span>
                {c.items.length ? (
                  <ul className="flex flex-wrap gap-1.5">
                    {c.items.map((it) => (
                      <li key={it} className="chip">
                        {it}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-[var(--ink-3)]">{c.empty ?? "None yet."}</p>
                )}
              </div>
            ))}

            {card.text && (card.text.body || card.text.empty) && (
              <div className="flex flex-col gap-1.5 border-t border-[var(--hair)] pt-2.5">
                <span className="lbl">{card.text.title}</span>
                {card.text.body ? (
                  <p className="whitespace-pre-line text-sm leading-relaxed text-[var(--ink)]">{card.text.body}</p>
                ) : (
                  <p className="text-sm text-[var(--ink-3)]">{card.text.empty}</p>
                )}
              </div>
            )}

            {(card.tables ?? []).map((t) => (
              <div key={t.title} className="flex flex-col gap-1.5 border-t border-[var(--hair)] pt-2.5">
                <span className="lbl">{t.title}</span>
                {t.rows.length ? (
                  <div className="overflow-x-auto">
                    <table className="tbl">
                      <thead>
                        <tr>
                          {t.head.map((h) => (
                            <th key={h}>{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {t.rows.map((r, i) => (
                          <tr key={i}>
                            {r.map((v, j) => (
                              <td key={j}>{v}</td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="text-sm text-[var(--ink-3)]">{t.empty ?? "Nothing yet."}</p>
                )}
              </div>
            ))}

            {card.note && <p className="text-sm text-[var(--ink-2)]">{card.note}</p>}

            {card.actions && card.actions.length > 0 && (
              <div className="flex flex-wrap gap-2 border-t border-[var(--hair)] pt-3">
                {card.actions.map((a) => (
                  <Link key={a.href} href={a.href} className={`${a.primary ? "btn-pri" : "btn"} flex items-center text-sm`}>
                    {a.label}
                  </Link>
                ))}
              </div>
            )}

            {card.extra}

            <EmptyToggle card={card} showEmpty={showEmpty} onToggle={() => setShowEmpty(!showEmpty)} />
          </aside>
        )}
      </div>
    </div>
  );
}

function EmptyToggle({ card, showEmpty, onToggle }: { card: SectionCard; showEmpty: boolean; onToggle: () => void }) {
  const hidden = card.groups.reduce((n, g) => n + g.fields.filter((f) => !filled(f)).length, 0);
  if (!hidden) return null;
  return (
    <div className="flex items-center justify-between border-t border-[var(--hair)] pt-2.5 text-xs text-[var(--ink-3)]">
      <span>
        {hidden} empty {hidden === 1 ? "field" : "fields"} {showEmpty ? "shown" : "hidden"}
      </span>
      <button type="button" onClick={onToggle} className="min-h-9 text-xs text-[var(--accent)]">
        {showEmpty ? "Hide empty fields" : "Show empty fields"}
      </button>
    </div>
  );
}

function Avatar({ text, photoUrl, size }: { text?: string; photoUrl?: string | null; size: number }) {
  const style = { width: size, height: size, fontSize: Math.round(size / 3) };
  if (photoUrl)
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={photoUrl} alt="" style={style} className="shrink-0 rounded-full border border-[var(--hair-2)] object-cover" />;
  return (
    <span
      style={style}
      className="flex shrink-0 items-center justify-center rounded-full border border-[var(--accent-line)] bg-[var(--accent-wash)] font-semibold text-[var(--accent)]"
    >
      {text}
    </span>
  );
}
