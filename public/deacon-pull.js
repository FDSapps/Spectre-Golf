/*
 * Spectre: copy a course's green tests from USGA Deacon into Spectre.
 *
 * Runs on deacon.usga.org in a browser that is signed in to Deacon, from
 * the "Pull from Deacon" bookmark made on Spectre's Integrations page.
 * It only reads from Deacon (the same data Deacon's own screens show) and
 * posts the records to Spectre with the course's Deacon token.
 *
 * Until Deacon publishes an API, run it once a day.
 */
(function () {
  "use strict";
  var cfg = window.__SPECTRE_DEACON || {};
  var DAY = 864e5;

  function ymd(d) {
    return d.toISOString().slice(0, 10);
  }
  function sleep(ms) {
    return new Promise(function (r) {
      setTimeout(r, ms);
    });
  }

  // ---- Reading Deacon ----

  async function dGet(path) {
    for (var attempt = 0; ; attempt++) {
      var r = await fetch(path, { credentials: "include" });
      if (r.ok) return r.json();
      if (r.status === 401 || r.status === 403)
        throw new Error("Deacon says you're signed out. Sign in to Deacon and try again.");
      if (attempt >= 2) throw new Error("Deacon answered " + r.status + " for " + path.split("?")[0]);
      await sleep(1500 * (attempt + 1));
    }
  }
  async function dPost(path, body) {
    for (var attempt = 0; ; attempt++) {
      var r = await fetch(path, {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      var text = await r.text();
      if (r.ok) {
        try {
          return JSON.parse(text);
        } catch (e) {
          /* an HTML error page: retry */
        }
      }
      if (r.status === 401 || r.status === 403)
        throw new Error("Deacon says you're signed out. Sign in to Deacon and try again.");
      if (attempt >= 3) throw new Error("Deacon answered " + r.status + " for " + path);
      await sleep(2000 * (attempt + 1));
    }
  }

  // The selected course's API path (/api/orgs/.../courses/.../versions/...).
  // Deacon loads it whenever a course page opens.
  function findVersionPath() {
    var re = /\/api\/orgs\/[0-9a-f-]{36}\/facilities\/[0-9a-f-]{36}\/courses\/[0-9a-f-]{36}\/versions\/[0-9a-f-]{36}/;
    var entries = performance.getEntriesByType("resource");
    for (var i = entries.length - 1; i >= 0; i--) {
      var m = re.exec(entries[i].name);
      if (m) return m[0];
    }
    return null;
  }

  var DETAIL = {
    gs4SoilTest: { key: "soil", path: "/api/devices/gs4/soil/tests/" },
    rollTest: { key: "roll", path: "/api/devices/gs3/roll/tests/" },
    dropTest: { key: "drop", path: "/api/devices/gs3/drop/tests/" },
    metric: { key: "metrics", path: "/api/metrics/" },
  };
  var TARGET_TYPES = [
    "GreenSpeed", "Smoothness", "Trueness", "Firmness",
    "SoilMoisture", "SoilTemperature", "SoilSalinity",
  ];

  // One request per metric, so a metric Deacon doesn't know can't sink the rest.
  async function targetsFor(cv) {
    var out = [];
    for (var i = 0; i < TARGET_TYPES.length; i++) {
      try {
        var res = await dGet(
          "/api/seasonalTargets/batch?courseVersionId=" + cv + "&types=" + TARGET_TYPES[i],
        );
        Object.keys(res || {}).forEach(function (k) {
          (res[k] || []).forEach(function (t) {
            out.push(t);
          });
        });
      } catch (e) {
        /* skip this metric */
      }
    }
    return out;
  }

  // The course's mapped surfaces (greens, tees, bunkers...) with outlines.
  async function surfacesFor(versionPath) {
    var ver = await dGet(versionPath + "?include=surfaces");
    var inc = (ver.included || []).filter(function (x) {
      return x.type === "surfaces";
    });
    if (inc.length) return inc;
    var s = ver.data && ver.data.surfaces;
    return (s && (s.data || s)) || [];
  }

  // Reads everything from `from` to `to` (YYYY-MM-DD) and hands it to
  // sink(chunk) a week at a time. Returns totals.
  async function collect(opts) {
    var versionPath = opts.versionPath || findVersionPath();
    if (!versionPath)
      throw new Error("Open Deacon's Calendar for the course first, then run the bookmark again.");
    var cv = versionPath.split("/").pop();
    var log = opts.log || function () {};
    var totals = { soil: 0, roll: 0, drop: 0, metrics: 0, skipped: {} };

    log("Reading the course map and targets…");
    var surfaces = await surfacesFor(versionPath);
    var targets = await targetsFor(cv);
    await opts.sink({
      versionPath: versionPath,
      courseVersionId: cv,
      surfaces: surfaces,
      targets: targets,
      from: opts.from,
      to: opts.to,
    });

    var start = new Date(opts.from + "T12:00:00Z");
    var end = new Date(opts.to + "T12:00:00Z");
    var days = [];
    for (var d = start; d <= end; d = new Date(d.getTime() + DAY)) days.push(ymd(d));

    for (var w = 0; w < days.length; w += 7) {
      var week = days.slice(w, w + 7);
      log("Reading " + week[0] + " to " + week[week.length - 1] + "…");
      var chunk = { soil: [], roll: [], drop: [], metrics: [], from: opts.from, to: opts.to };
      for (var j = 0; j < week.length; j++) {
        var cal = await dPost("/api/calendar", {
          courseVersionId: cv,
          date: week[j],
          itemTypes: null,
          status: null,
          userId: null,
        });
        var keys = Object.keys(cal || {});
        for (var k = 0; k < keys.length; k++) {
          var items = cal[keys[k]];
          if (!Array.isArray(items) || !items.length) continue;
          var det = DETAIL[keys[k]];
          if (!det) {
            totals.skipped[keys[k]] = (totals.skipped[keys[k]] || 0) + items.length;
            continue;
          }
          for (var n = 0; n < items.length; n += 4) {
            var got = await Promise.all(
              items.slice(n, n + 4).map(function (it) {
                return dGet(det.path + it.id);
              }),
            );
            got.forEach(function (rec) {
              chunk[det.key].push(rec);
            });
          }
        }
        await sleep(100);
      }
      var count = chunk.soil.length + chunk.roll.length + chunk.drop.length + chunk.metrics.length;
      if (count) await opts.sink(chunk);
      totals.soil += chunk.soil.length;
      totals.roll += chunk.roll.length;
      totals.drop += chunk.drop.length;
      totals.metrics += chunk.metrics.length;
    }
    return totals;
  }

  window.SpectreDeacon = { collect: collect, findVersionPath: findVersionPath };
  if (!cfg.endpoint || !cfg.token || cfg.collectOnly) return;

  // ---- Bookmark mode: read Deacon, post to Spectre, show progress ----

  if (location.hostname !== "deacon.usga.org") {
    alert("Open deacon.usga.org, sign in, then click the Spectre bookmark.");
    return;
  }
  if (window.__spectreDeaconRunning) return;
  window.__spectreDeaconRunning = true;

  var box = document.createElement("div");
  box.style.cssText =
    "position:fixed;right:16px;bottom:16px;z-index:2147483647;width:340px;padding:14px 16px;" +
    "background:#0f172a;color:#fff;font:14px/1.4 system-ui,sans-serif;border-radius:12px;" +
    "box-shadow:0 8px 30px rgba(0,0,0,.35)";
  box.innerHTML =
    '<div style="font-weight:700;margin-bottom:6px">Spectre · Deacon pull</div>' +
    '<div id="spx-msg">Starting…</div>' +
    '<button id="spx-x" style="margin-top:10px;display:none;background:#38bdf8;border:0;color:#0f172a;' +
    'font-weight:700;padding:6px 12px;border-radius:8px;cursor:pointer">Close</button>';
  document.body.appendChild(box);
  var msg = box.querySelector("#spx-msg");
  var closeBtn = box.querySelector("#spx-x");
  closeBtn.onclick = function () {
    box.remove();
  };
  function say(t) {
    msg.textContent = t;
  }

  async function spectre(method, body) {
    var r = await fetch(cfg.endpoint, {
      method: method,
      headers: { Authorization: "Bearer " + cfg.token, "content-type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
    var data = await r.json().catch(function () {
      return {};
    });
    if (!r.ok) throw new Error(data.error || "Spectre answered " + r.status);
    return data;
  }

  (async function () {
    try {
      var info = await spectre("GET");
      var today = ymd(new Date());
      var runId = null;
      var totals = await collect({
        versionPath: info.versionPath,
        from: info.since,
        to: today,
        log: function (t) {
          say((info.course ? info.course + ": " : "") + t);
        },
        sink: async function (chunk) {
          chunk.runId = runId;
          var res = await spectre("POST", chunk);
          runId = res.runId;
        },
      });
      await spectre("POST", { runId: runId, from: info.since, to: today, done: true });
      var extra = Object.keys(totals.skipped).length
        ? " Not copied yet: " + JSON.stringify(totals.skipped) + "."
        : "";
      say(
        "Done. " + totals.soil + " soil, " + totals.roll + " roll and " + totals.drop +
          " drop tests, " + totals.metrics + " clipping entries since " + info.since + "." + extra,
      );
    } catch (e) {
      say("Stopped: " + (e && e.message ? e.message : e));
    } finally {
      closeBtn.style.display = "inline-block";
      window.__spectreDeaconRunning = false;
    }
  })();
})();
