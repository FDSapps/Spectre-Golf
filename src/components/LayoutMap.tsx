"use client";

import { useEffect, useRef, useState } from "react";
import "leaflet/dist/leaflet.css";

export type MapLayer = {
  id: string;
  title: string;
  color: string;
  count: number;
  source: string;
};

// Course Layout: layer cards on the left (each can be shown or hidden), a
// satellite map on the right. Layers draw once their data is connected.
export function LayoutMap({
  center,
  layers,
  settingsHref,
}: {
  center: { lat: number; lng: number } | null;
  layers: MapLayer[];
  settingsHref: string | null;
}) {
  const [shown, setShown] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(layers.map((l) => [l.id, true])),
  );
  const [open, setOpen] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!center || !box.current) return;
    let map: import("leaflet").Map | null = null;
    let cancelled = false;
    import("leaflet").then((L) => {
      if (cancelled || !box.current) return;
      map = L.map(box.current, { zoomControl: true }).setView(
        [center.lat, center.lng],
        16,
      );
      L.tileLayer(
        "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
        {
          maxZoom: 20,
          maxNativeZoom: 19,
          attribution: "Imagery © Esri, Maxar, Earthstar Geographics",
        },
      ).addTo(map);
    });
    return () => {
      cancelled = true;
      map?.remove();
    };
  }, [center]);

  const selected = layers.find((l) => l.id === open);

  return (
    <div className="card flex min-h-[640px] flex-col overflow-hidden md:flex-row">
      <div className="flex w-full shrink-0 flex-col gap-2 border-[var(--hair)] p-3 md:w-[300px] md:border-r">
        <span className="lbl px-1">Layers</span>
        {layers.map((l) => {
          const on = open === l.id;
          return (
            <div key={l.id} className="sec-item" data-on={on}>
              <button
                type="button"
                className="flex min-w-0 flex-1 flex-col text-left"
                onClick={() => setOpen(on ? null : l.id)}
              >
                <span className="flex items-center gap-2 font-semibold">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ background: l.color }}
                  />
                  {l.title}
                </span>
                <span className="sec-item-sub text-[12.5px]">
                  {l.count ? `${l.count} on the map` : "No data yet"}
                </span>
              </button>
              <button
                type="button"
                role="switch"
                aria-checked={shown[l.id]}
                aria-label={`Show ${l.title}`}
                className="switch scale-90"
                onClick={() => setShown((s) => ({ ...s, [l.id]: !s[l.id] }))}
              />
            </div>
          );
        })}
      </div>

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="relative min-h-[420px] flex-1 bg-[#dfe5eb]">
          {center ? (
            <div ref={box} className="absolute inset-0" />
          ) : (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-6 text-center text-[var(--ink-2)]">
              <span className="font-semibold">
                The map needs the course&rsquo;s location.
              </span>
              <span className="text-sm">
                Add it under Map location in the course&rsquo;s settings.
              </span>
              {settingsHref && (
                <a
                  href={settingsHref}
                  className="btn-pri mt-1 inline-flex items-center"
                >
                  Add map location
                </a>
              )}
            </div>
          )}
        </div>
        {selected && (
          <div className="border-t border-[var(--hair)] p-4">
            <div className="flex items-center gap-2">
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ background: selected.color }}
              />
              <span className="font-semibold">{selected.title}</span>
            </div>
            <p className="mt-1 text-sm text-[var(--ink-3)]">
              Nothing on the map yet. This layer fills in from {selected.source}
              . More detail for each item is coming.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
