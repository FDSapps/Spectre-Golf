import { notFound, redirect } from "next/navigation";
import { getMe, staffView } from "@/lib/people";
import {
  listTurflogicCourses,
  rankMatches,
  turflogicConfigured,
} from "@/lib/turflogic";
import { TurflogicLink, TurflogicSync, type TurflogicChoice } from "@/components/TurflogicLink";
import { PogoLink } from "@/components/PogoLink";
import { getCourseAccess } from "@/lib/shell";
import { supabaseAdmin, supabaseForUser } from "@/lib/supabase";
import { SOURCES } from "@/lib/data-sources";
import {
  SectionCards,
  type Attention,
  type SectionCard,
} from "@/components/SectionCards";
import { FileUpload } from "@/components/FileUpload";
import { IntegrationForm } from "@/components/IntegrationForm";
import { DeaconBookmark } from "@/components/DeaconBookmark";
import {
  DEFAULT_RUN_AT,
  parseRunAt,
  runAtLabel,
  runState,
} from "@/lib/deacon-schedule";
import {
  kindLabel,
  scheduleLabel,
  type IntegrationRow,
} from "@/lib/integrations";
import {
  linkPogoAction,
  linkTurflogicAction,
  makeDeaconBookmarkAction,
  saveDeaconRunTimeAction,
  removeFileAction,
  backfillPogoAction,
  syncPogoAction,
  syncTurflogicAction,
  removeIntegrationAction,
  saveIntegrationAction,
  setIntegrationPausedAction,
} from "./actions";

export const dynamic = "force-dynamic";
// Linking POGO copies its history, which can take a minute.
export const maxDuration = 120;

type FileRow = {
  id: string;
  source: string;
  file_name: string;
  path: string;
  size_bytes: number | null;
  status: string;
  uploaded_at: string;
  by: { full_name: string } | null;
};

const date = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
const size = (n: number | null) =>
  n == null
    ? ""
    : n < 1024 * 1024
      ? `${Math.max(1, Math.round(n / 1024))} KB`
      : `${(n / 1024 / 1024).toFixed(1)} MB`;

// A course's data sources: a card per source, with its files and an upload
// box (every source can be fed by files while direct connections are built).
export default async function DataPage({
  params,
  searchParams,
}: {
  params: Promise<{ courseId: string }>;
  searchParams: Promise<{ section?: string; edit?: string }>;
}) {
  const { courseId } = await params;
  const { section, edit } = await searchParams;
  const me = await getMe();
  if (!me) notFound();
  const access = await getCourseAccess(me, courseId);
  if (!access) notFound();
  if (!access.modules)
    redirect(access.chat ? `/courses/${courseId}/chat` : "/");

  const db = access.role ? await supabaseForUser() : supabaseAdmin();
  const { data: rows } = await db
    .from("course_files")
    .select(
      "id, source, file_name, path, size_bytes, status, uploaded_at, by:people!course_files_uploaded_by_fkey(full_name)",
    )
    .eq("course_id", courseId)
    .neq("status", "uploading")
    .order("uploaded_at", { ascending: false });
  const files = (rows ?? []) as unknown as FileRow[];

  // Private files: short-lived download links, made in one call.
  const links = new Map<string, string>();
  if (files.length) {
    const { data } = await supabaseAdmin()
      .storage.from("course-files")
      .createSignedUrls(
        files.map((f) => f.path),
        60 * 60,
        {},
      );
    for (const s of data ?? [])
      if (s.path && s.signedUrl) links.set(s.path, s.signedUrl);
  }
  const canUpload = access.settings;

  const { data: intRows } = await db
    .from("course_integrations")
    .select(
      "id, kind, provider, source, config, secret_id, schedule, status, last_run_at, last_error, note, created_at",
    )
    .eq("course_id", courseId)
    .order("created_at");
  const integrations = (intRows ?? []) as IntegrationRow[];
  const deacon = integrations.find((i) => i.source === "deacon");
  const deaconCard = await deaconDetails(courseId, deacon?.id ?? null);
  const tz = access.course.timezone;
  const runAt = parseRunAt(deacon?.config.run_at) ?? DEFAULT_RUN_AT;
  const runSet = !!parseRunAt(deacon?.config.run_at);
  const today =
    deacon && deacon.status !== "paused" && deacon.last_run_at
      ? runState(runAt, tz, deacon.last_run_at)
      : null;
  const TODAY = {
    done: "Done",
    upcoming: `Due at ${runAtLabel(runAt)}`,
    missed: "Missed",
  } as const;
  const turflogic = integrations.find((i) => i.source === "turflogic");
  const tlCard = await turflogicDetails(courseId, turflogic?.id ?? null);
  // Linking is for Spectre staff: the list is every Turflogic customer.
  const staff = staffView(me);
  const relinking = staff && edit === "1" && section === `int-${turflogic?.id}`;
  const tl = staff && (!turflogic || relinking) ? await turflogicChoices(courseId) : null;
  const pogo = integrations.find((i) => i.source === "pogo");
  const pogoCard = await pogoDetails(courseId, pogo?.id ?? null);
  const pogoRelinking = canUpload && edit === "1" && section === `int-${pogo?.id}`;

  const STATUS: Record<IntegrationRow["status"], SectionCard["pill"]> = {
    waiting: { label: "Waiting for first run", tone: "wait" },
    active: { label: "Collecting", tone: "ok" },
    paused: { label: "Paused", tone: "warn" },
    error: { label: "Needs attention", tone: "bad" },
  };
  const sourceLabel = (k: string) =>
    SOURCES.find((s) => s.key === k)?.label ?? "Other";

  const integrationCards: SectionCard[] = integrations.map((i) => {
    if (i.source === "turflogic") {
      const cfg = i.config as { turflogic_course_id?: number; turflogic_course_name?: string };
      return {
        id: `int-${i.id}`,
        open:
          staff && !relinking
            ? { label: "Change course", href: `/courses/${courseId}/data?section=int-${i.id}&edit=1` }
            : undefined,
        title: "Turflogic",
        subtitle: "Turfscores, flights, moisture, prescriptions and maps",
        pill: STATUS[i.status] ?? STATUS.waiting,
        facts: [],
        more: "Details ›",
        groups: [
          {
            title: "Linked to",
            fields: [
              { k: "Turflogic course", v: cfg.turflogic_course_name ?? null, wide: true },
              { k: "Turflogic id", v: cfg.turflogic_course_id != null ? String(cfg.turflogic_course_id) : null },
            ],
          },
          {
            title: "Copied so far",
            fields: [
              ...tlCard.counts,
              { k: "Latest flight", v: tlCard.latest },
            ],
          },
          {
            title: "Collecting",
            fields: [
              { k: "How", v: "Turflogic's API, with Spectre's own key", wide: true },
              { k: "How often", v: scheduleLabel(i.schedule) },
              { k: "Last run", v: i.last_run_at ? date(i.last_run_at) : "Not yet" },
              { k: "Problem", v: i.last_error, wide: true },
            ],
          },
        ],
        actions: [
          { label: "See Turfscores", href: `/courses/${courseId}/intelligence?section=turfscore`, primary: true },
        ],
        tables: [
          {
            title: "Recent syncs",
            head: ["Started", "Copied", "Result"],
            rows: tlCard.runs,
            empty: "No syncs yet.",
          },
        ],
        extra: canUpload ? (
          <div key={i.id} className="flex flex-col gap-3 border-t border-[var(--hair)] pt-3">
            {relinking && tl && (
              tl.error ? (
                <p className="text-sm text-[var(--bad)]">{tl.error}</p>
              ) : (
                <TurflogicLink
                  action={linkTurflogicAction.bind(null, courseId)}
                  choices={tl.choices}
                  current={cfg.turflogic_course_id ?? null}
                />
              )
            )}
            <TurflogicSync sync={syncTurflogicAction.bind(null, courseId, i.id)} />
            <div className="flex flex-wrap gap-2">
              <form action={setIntegrationPausedAction.bind(null, courseId, i.id, i.status !== "paused")}>
                <button className="btn min-h-[34px] px-3 text-[13px]">
                  {i.status === "paused" ? "Resume" : "Pause"}
                </button>
              </form>
              <form action={removeIntegrationAction.bind(null, courseId, i.id)}>
                <button className="btn min-h-[34px] px-3 text-[13px] text-[var(--bad)]">
                  Remove (and its copied data)
                </button>
              </form>
            </div>
          </div>
        ) : undefined,
      };
    }
    if (i.source === "pogo") {
      const cfg = i.config as { property_name?: string; property_link?: string; map_link?: string };
      return {
        id: `int-${i.id}`,
        open:
          canUpload && !pogoRelinking
            ? { label: "Change link", href: `/courses/${courseId}/data?section=int-${i.id}&edit=1` }
            : undefined,
        title: "POGO TurfPro",
        subtitle: "Moisture meter readings and heatmaps",
        pill: STATUS[i.status] ?? STATUS.waiting,
        facts: [],
        more: "Details ›",
        groups: [
          {
            title: "Linked to",
            fields: [
              { k: "POGO course", v: cfg.property_name ?? null, wide: true },
              { k: "Open in POGO", v: cfg.property_link ?? null, wide: true },
            ],
          },
          {
            title: "Copied so far",
            fields: [
              ...pogoCard.counts,
              { k: "Earliest reading", v: pogoCard.earliest },
              { k: "Latest reading", v: pogoCard.latest },
              { k: "History fetched", v: pogoCard.history, wide: true },
            ],
          },
          {
            title: "Collecting",
            fields: [
              { k: "How", v: "POGO's partner feed, with the course's key", wide: true },
              { k: "How often", v: "Daily, and when the course's pages are opened" },
              { k: "Last run", v: i.last_run_at ? date(i.last_run_at) : "Not yet" },
              { k: "Problem", v: i.last_error, wide: true },
            ],
          },
        ],
        actions: [
          { label: "See readings", href: `/courses/${courseId}/intelligence?section=pogo`, primary: true },
          { label: "Heatmaps on the map", href: `/courses/${courseId}/layout` },
        ],
        tables: [
          {
            title: "Recent syncs",
            head: ["Started", "Copied", "Result"],
            rows: pogoCard.runs,
            empty: "No syncs yet.",
          },
        ],
        extra: canUpload ? (
          <div key={i.id} className="flex flex-col gap-3 border-t border-[var(--hair)] pt-3">
            {pogoRelinking && <PogoLink action={linkPogoAction.bind(null, courseId)} linked />}
            <TurflogicSync sync={syncPogoAction.bind(null, courseId, i.id)} />
            {pogoCard.historyLeft && (
              <TurflogicSync
                sync={backfillPogoAction.bind(null, courseId, i.id)}
                label="Fetch older history now"
                busyLabel="Fetching history…"
              />
            )}
            <div className="flex flex-wrap gap-2">
              <form action={setIntegrationPausedAction.bind(null, courseId, i.id, i.status !== "paused")}>
                <button className="btn min-h-[34px] px-3 text-[13px]">
                  {i.status === "paused" ? "Resume" : "Pause"}
                </button>
              </form>
              <form action={removeIntegrationAction.bind(null, courseId, i.id)}>
                <button className="btn min-h-[34px] px-3 text-[13px] text-[var(--bad)]">
                  Remove (and its copied data)
                </button>
              </form>
            </div>
          </div>
        ) : undefined,
      };
    }
    if (i.source === "deacon")
      return {
        id: `int-${i.id}`,
        title: i.provider,
        subtitle: `Green tests, copied daily at ${runAtLabel(runAt)}`,
        pill:
          today === "missed"
            ? { label: "Missed today's run", tone: "warn" }
            : (STATUS[i.status] ?? STATUS.waiting),
        facts: [],
        more: "Details ›",
        groups: [
          {
            title: "Copied so far",
            fields: [
              ...deaconCard.counts,
              { k: "First test", v: deaconCard.first },
              { k: "Latest test", v: deaconCard.latest },
            ],
          },
          {
            title: "Collecting",
            fields: [
              { k: "How", v: "Bookmark run on deacon.usga.org, signed in", wide: true },
              {
                k: "Daily run",
                v: `${runAtLabel(runAt)} course time${runSet ? "" : " (default)"}${tz ? ` · ${tz.replace(/_/g, " ")}` : ""}`,
                wide: true,
              },
              { k: "Today", v: today ? TODAY[today] : null },
              { k: "Last run", v: i.last_run_at ? date(i.last_run_at) : "Not yet" },
              { k: "Problem", v: i.last_error, wide: true },
            ],
          },
        ],
        actions: [
          { label: "Open greens report", href: `/courses/${courseId}/data/deacon`, primary: true },
        ],
        tables: [
          {
            title: "Recent pulls",
            head: ["Started", "Days", "Copied", "Result"],
            rows: deaconCard.runs,
            empty: "No pulls yet.",
          },
        ],
        extra: canUpload ? (
          <div key={i.id} className="flex flex-col gap-3 border-t border-[var(--hair)] pt-3">
            <DeaconBookmark
              make={makeDeaconBookmarkAction.bind(null, courseId)}
              hasToken={deaconCard.hasToken}
            />
            <form
              action={saveDeaconRunTimeAction.bind(null, courseId, i.id)}
              className="flex flex-col gap-2"
            >
              <label className="lbl" htmlFor={`run-at-${i.id}`}>
                Daily run time (course time)
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  id={`run-at-${i.id}`}
                  name="run_at"
                  type="time"
                  step={900}
                  required
                  defaultValue={runAt}
                  className="field w-[140px]"
                />
                <button className="btn min-h-[34px] px-3 text-[13px]">Save time</button>
              </div>
              <p className="text-xs text-[var(--ink-3)]">
                The pull runs in a browser signed in to Deacon at this time each
                day. The card shows &ldquo;Missed today&rsquo;s run&rdquo; if no pull
                arrives within an hour of it.
              </p>
            </form>
            <div className="flex flex-wrap gap-2">
              <form
                action={setIntegrationPausedAction.bind(null, courseId, i.id, i.status !== "paused")}
              >
                <button className="btn min-h-[34px] px-3 text-[13px]">
                  {i.status === "paused" ? "Resume" : "Pause"}
                </button>
              </form>
            </div>
          </div>
        ) : undefined,
      };
    const secretWord = i.kind === "api" ? "API key" : "Password";
    const details =
      i.kind === "shared_folder"
        ? [{ k: "Folder", v: i.config.folder ?? null, wide: true }]
        : [
            {
              k: i.kind === "api" ? "API address" : "Sign-in page",
              v: i.config.url ?? null,
              wide: true,
            },
            { k: "User name", v: i.config.username ?? null },
            { k: "Account or site ID", v: i.config.account ?? null },
            {
              k: secretWord,
              v: i.secret_id ? "Saved (encrypted)" : "Not saved yet",
            },
          ];
    // Edit in place from an "Edit" pill at the top right.
    const editing = canUpload && edit === "1" && section === `int-${i.id}`;
    return {
      id: `int-${i.id}`,
      open:
        canUpload && !editing
          ? {
              label: "Edit",
              href: `/courses/${courseId}/data?section=int-${i.id}&edit=1`,
            }
          : undefined,
      title: i.provider,
      subtitle: kindLabel(i.kind),
      pill: STATUS[i.status] ?? STATUS.waiting,
      facts: [],
      more: "Details ›",
      groups: editing
        ? []
        : [
            {
              title: "Connection",
              fields: [
                { k: "Brings in", v: sourceLabel(i.source) },
                ...details,
              ],
            },
            {
              title: "Collecting",
              fields: [
                { k: "How often", v: scheduleLabel(i.schedule) },
                {
                  k: "Last run",
                  v: i.last_run_at ? date(i.last_run_at) : "Not yet",
                },
                { k: "Problem", v: i.last_error, wide: true },
                { k: "Added", v: date(i.created_at) },
              ],
            },
          ],
      text: i.note && !editing ? { title: "Note", body: i.note } : undefined,
      extra: canUpload ? (
        <div
          key={i.id}
          className="flex flex-col gap-3 border-t border-[var(--hair)] pt-3"
        >
          {editing && (
            <IntegrationForm
              action={saveIntegrationAction.bind(null, courseId, i.id)}
              row={i}
              doneHref={`/courses/${courseId}/data?section=int-${i.id}`}
            />
          )}
          <div className="flex flex-wrap gap-2">
            <form
              action={setIntegrationPausedAction.bind(
                null,
                courseId,
                i.id,
                i.status !== "paused",
              )}
            >
              <button className="btn min-h-[34px] px-3 text-[13px]">
                {i.status === "paused" ? "Resume" : "Pause"}
              </button>
            </form>
            <form action={removeIntegrationAction.bind(null, courseId, i.id)}>
              <button className="btn min-h-[34px] px-3 text-[13px] text-[var(--bad)]">
                Remove
              </button>
            </form>
          </div>
        </div>
      ) : undefined,
    };
  });

  const addDeacon: SectionCard[] =
    canUpload && !deacon
      ? [
          {
            id: "add-deacon",
            title: "Connect USGA Deacon",
            variant: "add",
            pill: { label: "Green tests", tone: "acc" },
            facts: [],
            groups: [],
            note: "Copies soil, roll and drop tests and clipping yields from Deacon every day, so they show in Intelligence.",
            extra: (
              <DeaconBookmark
                key="deacon"
                make={makeDeaconBookmarkAction.bind(null, courseId)}
                hasToken={false}
              />
            ),
          },
        ]
      : [];

  const addPogo: SectionCard[] =
    canUpload && !pogo
      ? [
          {
            id: "add-pogo",
            title: "Connect POGO",
            variant: "add",
            pill: { label: "Moisture meter", tone: "acc" },
            facts: [],
            groups: [],
            note: "Paste the course's POGO TurfPro feed link. Spectre then copies each green's moisture, EC, salinity and temperature readings, with POGO's heatmaps, and keeps the history.",
            extra: <PogoLink key="pogo" action={linkPogoAction.bind(null, courseId)} />,
          },
        ]
      : [];

  const addTurflogic: SectionCard[] =
    !turflogic && staff
      ? [
          {
            id: "add-turflogic",
            title: "Connect Turflogic",
            variant: "add",
            pill: { label: "Turfscores", tone: "acc" },
            facts: [],
            groups: [],
            note: "Links this course to its Turflogic course. Spectre then copies Turfscores, flights, soil moisture surveys, prescriptions, mapped outlines and irrigation heads every day.",
            extra: tl?.error ? (
              <p key="tl" className="text-sm text-[var(--bad)]">{tl.error}</p>
            ) : (
              <TurflogicLink
                key="tl"
                action={linkTurflogicAction.bind(null, courseId)}
                choices={tl?.choices ?? []}
              />
            ),
          },
        ]
      : [];

  const addCard: SectionCard[] = canUpload
    ? [
        {
          id: "add-integration",
          title: "Add integration",
          variant: "add",
          pill: { label: "New", tone: "acc" },
          facts: [],
          groups: [],
          note: "An API connection, a login to the course's account on another system, or a folder shared from Google Drive, Dropbox or similar.",
          extra: (
            <IntegrationForm
              key="add"
              action={saveIntegrationAction.bind(null, courseId, null)}
            />
          ),
        },
      ]
    : [];

  const cards: SectionCard[] = SOURCES.map((s) => {
    const mine = files.filter((f) => f.source === s.key);
    return {
      id: s.key,
      title: s.label,
      subtitle: s.what,
      pill: mine.length
        ? {
            label: `${mine.length} ${mine.length === 1 ? "file" : "files"}`,
            tone: "acc",
          }
        : { label: "Nothing yet", tone: "wait" },
      facts: [],
      more: "Files ›",
      groups: [
        {
          title: "How it connects",
          fields: [
            { k: "Today", v: s.connection, wide: true },
            { k: "Last added", v: mine[0] ? date(mine[0].uploaded_at) : null },
          ],
        },
      ],
      chips: [{ title: "Fills in", items: s.feeds }],
      extra: (
        <div
          key={s.key}
          className="flex flex-col gap-3 border-t border-[var(--hair)] pt-3"
        >
          <span className="lbl">Files · {mine.length}</span>
          {mine.length ? (
            <ul className="flex flex-col divide-y divide-[var(--hair)]">
              {mine.map((f) => (
                <li key={f.id} className="flex items-center gap-2 py-2">
                  <span className="flex min-w-0 flex-1 flex-col">
                    {links.get(f.path) ? (
                      <a
                        href={links.get(f.path)}
                        target="_blank"
                        rel="noreferrer"
                        className="truncate text-sm font-medium text-[var(--accent)]"
                      >
                        {f.file_name}
                      </a>
                    ) : (
                      <span className="truncate text-sm font-medium">
                        {f.file_name}
                      </span>
                    )}
                    <span className="text-xs text-[var(--ink-3)]">
                      {[
                        date(f.uploaded_at),
                        f.by?.full_name,
                        size(f.size_bytes),
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </span>
                  {canUpload && (
                    <form action={removeFileAction.bind(null, courseId, f.id)}>
                      <button
                        className="min-h-9 px-2 text-xs text-[var(--bad)]"
                        aria-label={`Remove ${f.file_name}`}
                      >
                        Remove
                      </button>
                    </form>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-[var(--ink-3)]">No files yet.</p>
          )}
          {canUpload ? (
            <FileUpload courseId={courseId} source={s.key} accept={s.accept} />
          ) : (
            <p className="text-xs text-[var(--ink-3)]">
              The superintendent or Spectre staff can add files.
            </p>
          )}
        </div>
      ),
    };
  });

  const empty = SOURCES.filter((s) => !files.some((f) => f.source === s.key));
  const attention: Attention[] = [
    ...(deacon && today === "missed"
      ? [
          {
            title: "Deacon pull missed today",
            detail: `No pull since ${deacon.last_run_at ? date(deacon.last_run_at) : "setup"}. Open Deacon signed in and run the bookmark.`,
            tone: "warn" as const,
            go: { label: "See", section: `int-${deacon.id}` },
          },
        ]
      : []),
    ...(empty.length
    ? [
        {
          title: `${empty.length} of ${SOURCES.length} sources have nothing yet`,
          detail: empty.map((s) => s.label).join(", "),
          tone: "info" as const,
          go: { label: canUpload ? "Add files" : "See", section: empty[0].key },
        },
      ]
    : []),
  ];

  return (
    <div className="px-4 py-6 md:px-6">
      <div className="mb-4">
        <h1 className="text-[22px] font-bold">Integrations</h1>
        <p className="text-[var(--ink-3)]">
          Where {access.course.name}&rsquo;s information comes from. Set up
          connections and shared folders, or add files to any source.
        </p>
      </div>
      <SectionCards
        attention={attention}
        cards={[...addCard, ...addTurflogic, ...addPogo, ...addDeacon, ...integrationCards, ...cards]}
        initial={section}
      />
    </div>
  );
}

// Counts, date range and recent pulls for the Deacon card.
async function deaconDetails(courseId: string, integrationId: string | null) {
  const empty = {
    counts: [] as { k: string; v: string }[],
    first: null as string | null,
    latest: null as string | null,
    runs: [] as string[][],
    hasToken: false,
  };
  if (!integrationId) return empty;
  const admin = supabaseAdmin();
  const kinds = [
    ["soil", "Soil tests"],
    ["roll", "Roll tests"],
    ["drop", "Drop tests"],
    ["clipping_yield", "Clipping yields (per green)"],
  ] as const;
  const [counts, first, latest, runs, tok] = await Promise.all([
    Promise.all(
      kinds.map(([k]) =>
        admin
          .from("green_tests")
          .select("id", { count: "exact", head: true })
          .eq("course_id", courseId)
          .eq("kind", k),
      ),
    ),
    admin.from("green_tests").select("tested_at").eq("course_id", courseId).order("tested_at").limit(1).maybeSingle(),
    admin.from("green_tests").select("tested_at").eq("course_id", courseId).order("tested_at", { ascending: false }).limit(1).maybeSingle(),
    admin
      .from("integration_runs")
      .select("started_at, from_date, to_date, counts, error, finished_at")
      .eq("integration_id", integrationId)
      .order("started_at", { ascending: false })
      .limit(10),
    admin.from("course_integrations").select("ingest_token_hash").eq("id", integrationId).maybeSingle(),
  ]);
  const when = (iso: string) =>
    new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  return {
    counts: kinds.map(([, label], i) => ({ k: label, v: String(counts[i].count ?? 0) })),
    first: first.data ? date(first.data.tested_at) : null,
    latest: latest.data ? date(latest.data.tested_at) : null,
    runs: (runs.data ?? []).map((r) => {
      const c = (r.counts ?? {}) as Record<string, number>;
      const copied = ["soil", "roll", "drop", "clipping_yield"].reduce((a, k) => a + (c[k] ?? 0), 0);
      return [
        when(r.started_at),
        r.from_date && r.to_date ? `${r.from_date} to ${r.to_date}` : "",
        `${copied} tests`,
        r.error ? `Failed: ${r.error}` : r.finished_at ? "Done" : "Stopped early",
      ];
    }),
    hasToken: Boolean(tok.data?.ingest_token_hash),
  };
}

// The Turflogic courses Spectre's key reaches, best guesses first.
async function turflogicChoices(
  courseId: string,
): Promise<{ choices: TurflogicChoice[]; error?: string }> {
  if (!turflogicConfigured())
    return { choices: [], error: "Spectre's Turflogic key (TURFLOGIC_API_KEY) isn't set up on the server yet." };
  try {
    const [courses, { data: me }] = await Promise.all([
      listTurflogicCourses(),
      supabaseAdmin().from("courses").select("name, latitude, longitude").eq("id", courseId).maybeSingle(),
    ]);
    const ranked = rankMatches(courses, {
      name: me?.name ?? "",
      latitude: me?.latitude ?? null,
      longitude: me?.longitude ?? null,
    });
    const top = ranked[0]?.score >= 10 ? ranked[0].score : Infinity;
    const label = (c: (typeof courses)[number]) =>
      [
        c.name,
        [c.city, c.state].filter(Boolean).join(", "),
        c.latest_flight_date ? `last flown ${c.latest_flight_date}` : "no flights",
      ]
        .filter(Boolean)
        .join(" · ");
    return {
      choices: ranked.map((r) => ({
        id: r.course.id,
        label: label(r.course),
        suggested: r.score >= top,
      })),
    };
  } catch (e) {
    return { choices: [], error: `Couldn't load Turflogic's courses: ${(e as Error).message}` };
  }
}

// Counts, latest flight and recent syncs for the Turflogic card.
async function turflogicDetails(courseId: string, integrationId: string | null) {
  const empty = { counts: [] as { k: string; v: string }[], latest: null as string | null, runs: [] as string[][] };
  if (!integrationId) return empty;
  const admin = supabaseAdmin();
  const count = (table: string, extra?: [string, string]) => {
    let q = admin.from(table).select("id", { count: "exact", head: true }).eq("course_id", courseId);
    if (extra) q = q.eq(extra[0], extra[1]);
    return q;
  };
  const [scored, surveys, rx, outlines, heads, latest, runs] = await Promise.all([
    admin.from("turflogic_flights").select("id", { count: "exact", head: true }).eq("course_id", courseId).not("scores", "is", null),
    count("turflogic_moisture_surveys"),
    count("turflogic_prescriptions"),
    count("course_features", ["source", "turflogic"]),
    count("irrigation_heads", ["source", "turflogic"]),
    admin.from("turflogic_flights").select("flight_date").eq("course_id", courseId).order("flight_date", { ascending: false }).limit(1).maybeSingle(),
    admin
      .from("integration_runs")
      .select("started_at, counts, error, finished_at")
      .eq("integration_id", integrationId)
      .order("started_at", { ascending: false })
      .limit(10),
  ]);
  const when = (iso: string) =>
    new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  return {
    counts: [
      { k: "Flights with Turfscores", v: String(scored.count ?? 0) },
      { k: "Soil moisture surveys", v: String(surveys.count ?? 0) },
      { k: "Prescriptions", v: String(rx.count ?? 0) },
      { k: "Mapped outlines", v: String(outlines.count ?? 0) },
      { k: "Irrigation heads", v: String(heads.count ?? 0) },
    ],
    latest: latest.data ? date(`${latest.data.flight_date}T12:00:00Z`) : null,
    runs: (runs.data ?? []).map((r) => {
      const c = (r.counts ?? {}) as Record<string, number>;
      return [
        when(r.started_at),
        r.error ? "" : `${c.turfscores ?? 0} scored flights, ${c.outlines ?? 0} outlines`,
        r.error ? `Failed: ${r.error}` : r.finished_at ? "Done" : "Stopped early",
      ];
    }),
  };
}

// Counts, latest reading and recent syncs for the POGO card.
async function pogoDetails(courseId: string, integrationId: string | null) {
  if (!integrationId)
    return { counts: [], latest: null, earliest: null, history: null, historyLeft: false, runs: [] as string[][] };
  const admin = supabaseAdmin();
  const [zones, readings, latest, runs, earliest, hist] = await Promise.all([
    admin.from("pogo_zones").select("id", { count: "exact", head: true }).eq("course_id", courseId),
    admin.from("pogo_readings").select("id", { count: "exact", head: true }).eq("course_id", courseId),
    admin.from("pogo_readings").select("read_at").eq("course_id", courseId).order("read_at", { ascending: false }).limit(1).maybeSingle(),
    admin
      .from("integration_runs")
      .select("started_at, counts, error, finished_at")
      .eq("integration_id", integrationId)
      .order("started_at", { ascending: false })
      .limit(10),
    admin.from("pogo_readings").select("read_at").eq("course_id", courseId).order("read_at").limit(1).maybeSingle(),
    admin.from("pogo_zones").select("history_done, zone_id").eq("course_id", courseId).not("zone_id", "is", null).limit(5000),
  ]);
  const when = (iso: string) =>
    new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const hz = hist.data ?? [];
  const hDone = hz.filter((z) => z.history_done).length;
  return {
    earliest: earliest.data ? date(earliest.data.read_at) : null,
    history: hz.length
      ? hDone === hz.length
        ? `Complete for all ${hz.length} zones`
        : `${hDone} of ${hz.length} zones complete; the daily sync keeps going`
      : null,
    historyLeft: hz.length > 0 && hDone < hz.length,
    counts: [
      { k: "Mapped zones", v: String(zones.count ?? 0) },
      { k: "Readings kept", v: String(readings.count ?? 0) },
    ],
    latest: latest.data ? date(latest.data.read_at) : null,
    runs: (runs.data ?? []).map((r) => {
      const c = (r.counts ?? {}) as Record<string, number>;
      return [
        when(r.started_at),
        r.error ? "" : `${c.new_readings ?? 0} new of ${c.readings ?? 0} readings`,
        r.error ? `Failed: ${r.error}` : r.finished_at ? "Done" : "Stopped early",
      ];
    }),
  };
}
