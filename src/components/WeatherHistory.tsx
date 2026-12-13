import { unitLabels, type Units, type WeatherWeek } from "@/lib/weather";

// Weather history: one collapsible group per week of the year (all closed to
// start), with the week's totals on its header and one line per day inside.
export function WeatherHistory({
  weeks,
  units,
}: {
  weeks: WeatherWeek[];
  units: Units;
}) {
  const u = unitLabels(units);
  const dp = units === "us" ? 2 : 1;
  const amt = (n: number) => n.toFixed(dp);
  const span = (a: string | null, b: string | null) =>
    a && b && a !== b ? `${a}–${b}` : (a ?? "");
  const dayName = (d: string) =>
    new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    });

  return (
    <div className="wx-hist flex flex-col">
      <div className="wx-row wx-head">
        <span>Week</span>
        <span>Temp</span>
        <span>Rain</span>
        <span>Wind</span>
        <span>Hail</span>
        <span>ET</span>
        <span>Fog</span>
      </div>
      {weeks.map((w) => {
        const first = w.days[w.days.length - 1]?.date;
        const last = w.days[0]?.date;
        return (
          <details key={w.key} className="wx-week">
            <summary className="wx-row wx-sum">
              <span>
                <b>Week {w.week}</b>
                <span className="wx-sub">
                  {first && last
                    ? `${dayName(first).replace(/^\w+, /, "")} – ${dayName(last).replace(/^\w+, /, "")}`
                    : ""}
                  {w.days.length < 7 ? ` · ${w.days.length} days` : ""}
                </span>
              </span>
              <span className="mono">
                {w.high != null ? `${w.high}°` : "—"} /{" "}
                {w.low != null ? `${w.low}°` : "—"}
              </span>
              <span className="mono">
                {amt(w.rain)} {u.rain}
              </span>
              <span className="mono">
                {w.gust != null ? `${w.gust} ${u.wind}` : "—"}
              </span>
              <span className="mono">
                {w.hailDays
                  ? `${w.hailDays} ${w.hailDays === 1 ? "day" : "days"}`
                  : "—"}
              </span>
              <span className="mono">
                {amt(w.et)} {u.rain}
              </span>
              <span className="mono">
                {w.fogDays
                  ? `${w.fogDays} ${w.fogDays === 1 ? "day" : "days"}`
                  : "—"}
              </span>
            </summary>
            {w.days.map((d) => (
              <div key={d.date} className="wx-row wx-day">
                <span>{dayName(d.date)}</span>
                <span>
                  {d.high != null ? (
                    <>
                      <span className="mono">
                        {d.high}° / {d.low}°
                      </span>
                      <span className="wx-sub">
                        {d.highAt} / {d.lowAt}
                      </span>
                    </>
                  ) : (
                    "—"
                  )}
                </span>
                <span>
                  {d.rain > 0 ? (
                    <>
                      <span className="mono">
                        {amt(d.rain)} {u.rain}
                      </span>
                      <span className="wx-sub">
                        {span(d.rainFrom, d.rainTo)}
                      </span>
                    </>
                  ) : (
                    <span className="mono">0</span>
                  )}
                </span>
                <span>
                  {d.gust != null ? (
                    <>
                      <span className="mono">
                        {d.gust} {u.wind} {d.windDir ?? ""}
                      </span>
                      <span className="wx-sub">gust at {d.gustAt}</span>
                    </>
                  ) : (
                    "—"
                  )}
                </span>
                <span>
                  {d.hail ? (
                    <>
                      <span>Yes</span>
                      <span className="wx-sub">{d.hailAt}</span>
                    </>
                  ) : (
                    "—"
                  )}
                </span>
                <span className="mono">
                  {amt(d.et)} {u.rain}
                </span>
                <span>
                  {d.fogFrom ? (
                    <span className="wx-sub !text-[var(--ink)]">
                      {span(d.fogFrom, d.fogTo)}
                    </span>
                  ) : (
                    "—"
                  )}
                </span>
              </div>
            ))}
          </details>
        );
      })}
    </div>
  );
}
