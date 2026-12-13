"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

// The ControlPoint record layout Spectre uses for its sections: a "Needs
// attention" row, summary cards on the left, and the chosen card's detail
// in a panel on the right (a full-screen sheet on phones). Empty fields show
// by default (Michael, Dec 13) and can be hidden; sections not in use are
// listed instead of shown.

export type Tone = "ok" | "warn" | "bad" | "wait" | "acc";
export type Field = { k: string; v?: string | null; wide?: boolean };
export type SectionCard = {
  id: string;
  title: string;
  pill: { label: string; tone: Tone };
  facts: Field[];
  more?: string;
  groups: { title: string; fields: Field[] }[];
  tables?: {
    title: string;
    head: string[];
    rows: string[][];
    empty?: string;
  }[];
  actions?: { label: string; href: string; primary?: boolean }[];
  open?: { label: string; href: string }; // a pill at the top right that opens the full record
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
  tiles,
}: {
  attention: Attention[];
  cards: SectionCard[];
  notInUse?: string;
  initial?: string;
  toolbar?: React.ReactNode; // shown above the cards (e.g. a view toggle)
  tiles?: { label: string; n: string | number; tone?: Tone; section: string }[]; // count tiles over the section
}) {
  // undefined: nothing picked yet (desktop shows the first card); null: the
  // person unselected the card by clicking it again.
  const [open, setOpen] = useState<string | null | undefined>(
    initial ?? undefined,
  );
  const [showEmpty, setShowEmpty] = useState(true);
  // Desktop shows the first card until one is picked; clicking the selected
  // card again unselects it. Phones show the stack until a card is tapped.
  const card =
    open === null
      ? undefined
      : (cards.find((c) => c.id === open) ??
        (open === undefined
          ? (cards.find((c) => c.variant !== "add") ?? cards[0])
          : undefined));
  const selected = card;

  // Keep the open section in the address, so a link or refresh lands on it.
  useEffect(() => {
    const url = new URL(window.location.href);
    if (open) url.searchParams.set("section", open);
    else url.searchParams.delete("section");
    window.history.replaceState(null, "", url);
  }, [open]);

  return (
    <div className="flex flex-col gap-4">
      {tiles && tiles.length > 0 && (
        <section
          aria-label="At a glance"
          className="grid gap-2.5 [grid-template-columns:repeat(auto-fill,minmax(150px,170px))]"
        >
          {tiles.map((t) => (
            <button
              key={t.label}
              type="button"
              className="tile"
              aria-pressed={card?.id === t.section && !!open}
              onClick={() => setOpen(card?.id === t.section ? null : t.section)}
            >
              <span className="lbl">{t.label}</span>
              <span
                className={`mono text-[26px] font-medium leading-tight ${t.tone ? `tone-${t.tone}` : ""}`}
              >
                {t.n}
              </span>
            </button>
          ))}
        </section>
      )}

      {attention.length > 0 && (
        <section aria-label="Needs attention" className="flex flex-col gap-2">
          <span className="lbl">Needs attention · {attention.length}</span>
          <div className="grid gap-2 [grid-template-columns:repeat(auto-fit,minmax(260px,1fr))]">
            {attention.map((a) => {
              const inner = (
                <>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="font-semibold">{a.title}</span>
                    <span className="text-xs text-[var(--ink-2)]">
                      {a.detail}
                    </span>
                  </span>
                  <span className="whitespace-nowrap text-xs text-[var(--accent)]">
                    {a.go.label} ›
                  </span>
                </>
              );
              return a.go.href ? (
                <Link
                  key={a.title}
                  href={a.go.href}
                  className={`att ${a.tone}`}
                >
                  {inner}
                </Link>
              ) : (
                <button
                  key={a.title}
                  type="button"
                  className={`att ${a.tone}`}
                  onClick={() => setOpen(a.go.section ?? null)}
                >
                  {inner}
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* ControlPoint section layout: a narrow stack of cards on the left,
          the chosen card filling the wide area on the right. On phones the
          stack is the page and a card opens full screen. */}
      <div className="flex min-h-[60vh] items-stretch overflow-hidden rounded-xl border border-[var(--hair)] bg-[var(--panel)]">
        <section
          aria-label="Sections"
          className="flex w-full shrink-0 flex-col gap-2 border-[var(--hair)] bg-[var(--panel)] p-3 md:w-[260px] md:border-r lg:w-[280px]"
        >
          {toolbar}
          {cards.map((c) => {
            const on = selected?.id === c.id;
            return (
              <button
                key={c.id}
                type="button"
                className={`sec-item ${c.variant === "add" ? "sec-item-add" : ""}`}
                aria-pressed={on}
                onClick={() => setOpen(on ? null : c.id)}
              >
                {(c.avatar || c.photoUrl) && (
                  <Avatar text={c.avatar} photoUrl={c.photoUrl} size={32} />
                )}
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm font-semibold">
                    {c.title}
                  </span>
                  {c.variant !== "add" && (
                    <span className="truncate text-xs">
                      <span className={`tone-${c.pill.tone}`}>
                        {c.pill.label}
                      </span>
                      {c.subtitle && (
                        <span className="sec-item-sub"> · {c.subtitle}</span>
                      )}
                    </span>
                  )}
                </span>
              </button>
            );
          })}
          {notInUse && (
            <p className="px-1 text-xs text-[var(--ink-3)]">{notInUse}</p>
          )}
        </section>

        {!card && (
          <div className="hidden flex-1 items-center justify-center p-6 text-[var(--ink-3)] md:flex">
            Pick a card to see its details.
          </div>
        )}
        {card && (
          <aside
            aria-label={card.title}
            className={`${open ? "fixed inset-0 z-40 flex" : "hidden md:flex"} min-w-0 flex-col gap-4 overflow-y-auto bg-[var(--panel)] p-4 md:static md:z-auto md:flex-1 md:px-6 md:py-5`}
          >
            <div className="flex items-center gap-3">
              {(card.avatar || card.photoUrl) && (
                <Avatar text={card.avatar} photoUrl={card.photoUrl} size={72} />
              )}
              <div className="flex min-w-0 flex-col items-start gap-1">
                <h2 className="text-lg font-semibold">{card.title}</h2>
                {card.subtitle && card.variant !== "add" && (
                  <span className="text-sm text-[var(--ink-2)]">
                    {card.subtitle}
                  </span>
                )}
              </div>
              {card.variant !== "add" && (
                <span className={`pill p-${card.pill.tone} self-start`}>
                  <i />
                  {card.pill.label}
                </span>
              )}
              {card.open && (
                <Link
                  href={card.open.href}
                  className="open-pill ml-auto self-start"
                >
                  {card.open.label}
                  <span aria-hidden>→</span>
                </Link>
              )}
              <button
                type="button"
                onClick={() => setOpen(null)}
                aria-label="Close"
                className={`${card.open ? "" : "ml-auto"} flex h-11 w-11 items-center justify-center rounded-full text-xl text-[var(--ink-3)] hover:bg-[var(--soft)] md:hidden`}
              >
                ×
              </button>
            </div>

            {card.facts.length > 0 && (
              <div className="grid gap-2 [grid-template-columns:repeat(auto-fill,minmax(160px,1fr))]">
                {card.facts.map((f) => (
                  <div key={f.k} className="stat">
                    <span className="stat-k">{f.k}</span>
                    <span
                      className={`stat-v ${filled(f) && /^[\d\s.,:/%·+\-–—]+$/.test(String(f.v)) ? "mono" : ""}`}
                    >
                      {filled(f) ? f.v : "—"}
                    </span>
                  </div>
                ))}
              </div>
            )}

            <div className="grid gap-x-8 gap-y-4 xl:grid-cols-2">
              {card.groups.map((g) => {
                const shown = g.fields.filter((f) => showEmpty || filled(f));
                if (!shown.length) return null;
                return (
                  <div
                    key={g.title}
                    className="flex flex-col gap-2 border-t border-[var(--hair)] pt-2.5"
                  >
                    <span className="lbl">{g.title}</span>
                    <dl className="kv">
                      {shown.map((f) => (
                        <div
                          key={f.k}
                          className={`contents ${f.wide ? "[&>dd]:col-span-2" : ""}`}
                        >
                          <dt>{f.k}</dt>
                          <dd>{filled(f) ? f.v : "—"}</dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                );
              })}
            </div>

            {(card.chips ?? []).map((c) => (
              <div
                key={c.title}
                className="flex flex-col gap-2 border-t border-[var(--hair)] pt-2.5"
              >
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
                  <p className="text-sm text-[var(--ink-3)]">
                    {c.empty ?? "None yet."}
                  </p>
                )}
              </div>
            ))}

            {card.text && (card.text.body || card.text.empty) && (
              <div className="flex flex-col gap-1.5 border-t border-[var(--hair)] pt-2.5">
                <span className="lbl">{card.text.title}</span>
                {card.text.body ? (
                  <p className="whitespace-pre-line text-sm leading-relaxed text-[var(--ink)]">
                    {card.text.body}
                  </p>
                ) : (
                  <p className="text-sm text-[var(--ink-3)]">
                    {card.text.empty}
                  </p>
                )}
              </div>
            )}

            {(card.tables ?? []).map((t) => (
              <div
                key={t.title}
                className="flex flex-col gap-1.5 border-t border-[var(--hair)] pt-2.5"
              >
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
                  <p className="text-sm text-[var(--ink-3)]">
                    {t.empty ?? "Nothing yet."}
                  </p>
                )}
              </div>
            ))}

            {card.note && (
              <p className="text-sm text-[var(--ink-2)]">{card.note}</p>
            )}

            {card.actions && card.actions.length > 0 && (
              <div className="flex flex-wrap gap-2 border-t border-[var(--hair)] pt-3">
                {card.actions.map((a) => (
                  <Link
                    key={a.href}
                    href={a.href}
                    className={`${a.primary ? "btn-pri" : "btn"} flex items-center text-sm`}
                  >
                    {a.label}
                  </Link>
                ))}
              </div>
            )}

            {card.extra}

            <EmptyToggle
              card={card}
              showEmpty={showEmpty}
              onToggle={() => setShowEmpty(!showEmpty)}
            />
          </aside>
        )}
      </div>
    </div>
  );
}

function EmptyToggle({
  card,
  showEmpty,
  onToggle,
}: {
  card: SectionCard;
  showEmpty: boolean;
  onToggle: () => void;
}) {
  const hidden = card.groups.reduce(
    (n, g) => n + g.fields.filter((f) => !filled(f)).length,
    0,
  );
  if (!hidden) return null;
  return (
    <div className="flex items-center justify-between border-t border-[var(--hair)] pt-2.5 text-xs text-[var(--ink-3)]">
      <span>
        {hidden} empty {hidden === 1 ? "field" : "fields"}{" "}
        {showEmpty ? "shown" : "hidden"}
      </span>
      <button
        type="button"
        onClick={onToggle}
        className="min-h-9 text-xs text-[var(--accent)]"
      >
        {showEmpty ? "Hide empty fields" : "Show empty fields"}
      </button>
    </div>
  );
}

function Avatar({
  text,
  photoUrl,
  size,
}: {
  text?: string;
  photoUrl?: string | null;
  size: number;
}) {
  const style = { width: size, height: size, fontSize: Math.round(size / 3) };
  if (photoUrl)
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={photoUrl}
        alt=""
        style={style}
        className="shrink-0 rounded-full border border-[var(--hair-2)] object-cover"
      />
    );
  return (
    <span
      style={style}
      className="flex shrink-0 items-center justify-center rounded-full border border-[var(--accent-line)] bg-[var(--accent-wash)] font-semibold text-[var(--accent)]"
    >
      {text}
    </span>
  );
}
