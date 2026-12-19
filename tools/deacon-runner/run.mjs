#!/usr/bin/env node
// Spectre Deacon runner: pulls each course's green tests from USGA Deacon
// into Spectre at the time that course picked in Spectre.
//
// Runs on your own Mac (launchd starts it every 15 minutes). Each course's
// Deacon login comes from courses.env next to this file, or from the macOS
// Keychain, and never leaves this Mac: the script signs in to Deacon in a
// local Chrome, then runs the same pull as the "Pull from Deacon" bookmark.
//
//   node run.mjs            pull every course that is due now
//   node run.mjs --now      pull every course now, due or not
//   node run.mjs --now tt   pull one course (its key in courses.env) now
//   node run.mjs --show tt  open a visible window (to watch or sign in by hand)

import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const HOME = path.join(os.homedir(), ".spectre-deacon");
const LOG = path.join(HOME, "runner.log");
const LOCK = path.join(HOME, "runner.lock");
const STATE = path.join(HOME, "state.json");
const DEACON = "https://deacon.usga.org/";
// Tries per course per day: a wrong password must not be retried every 15
// minutes (that could lock the course's Deacon account).
const MAX_TRIES = 2;

fs.mkdirSync(HOME, { recursive: true, mode: 0o700 });

function log(...a) {
  const line = `${new Date().toISOString()} ${a.join(" ")}`;
  console.log(line);
  fs.appendFileSync(LOG, line + "\n");
}

// ---- Settings ----

function readEnv(file) {
  const out = {};
  if (!fs.existsSync(file)) return out;
  const mode = fs.statSync(file).mode & 0o077;
  if (mode) log(`Warning: ${file} can be read by other users. Run: chmod 600 "${file}"`);
  for (const raw of fs.readFileSync(file, "utf8").split("\n")) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq < 0) continue;
    let v = line.slice(eq + 1).trim();
    if (/^(["']).*\1$/.test(v)) v = v.slice(1, -1);
    out[line.slice(0, eq).trim()] = v;
  }
  return out;
}

const env = { ...readEnv(path.join(HERE, "courses.env")), ...process.env };
const SPECTRE = (env.SPECTRE_URL || "https://app.spectre-golf.com").replace(/\/+$/, "");
const keys = (env.COURSES || "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

function course(key) {
  const p = key.toUpperCase().replace(/[^A-Z0-9]/g, "_") + "_";
  const c = {
    key,
    email: env[p + "EMAIL"],
    password: env[p + "PASSWORD"],
    token: env[p + "TOKEN"],
    page: env[p + "DEACON_PAGE"] || DEACON,
  };
  // No password in the file: look in the Keychain (service "spectre-deacon",
  // account = the Deacon email).
  if (!c.password && c.email && process.platform === "darwin") {
    try {
      c.password = execFileSync(
        "security",
        ["find-generic-password", "-s", "spectre-deacon", "-a", c.email, "-w"],
        { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
      ).trim();
    } catch {
      /* not in the Keychain */
    }
  }
  return c;
}

// ---- Spectre ----

async function spectre(c, body) {
  const r = await fetch(`${SPECTRE}/api/integrations/deacon`, {
    method: body ? "POST" : "GET",
    headers: { Authorization: `Bearer ${c.token}`, "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || `Spectre answered ${r.status}`);
  return data;
}

const report = (c, problem) => spectre(c, { problem }).catch(() => {});

// ---- Deacon ----

async function signIn(page, c, show) {
  await page.goto(c.page, { waitUntil: "domcontentloaded", timeout: 60_000 });
  await page.waitForLoadState("networkidle", { timeout: 30_000 }).catch(() => {});
  if (new URL(page.url()).hostname === "deacon.usga.org") return; // still signed in
  if (c.email && c.password) {
    const email = page.locator('input[type="email"]');
    await email.waitFor({ timeout: 30_000 });
    await email.fill(c.email);
    await page.locator('input[type="password"]').fill(c.password);
    await page.locator('button[type="submit"]').click();
  } else if (!show) {
    throw new Error("Deacon asked to sign in, but there is no email and password for this course.");
  } else {
    log(`${c.key}: sign in to Deacon in the window (5 minutes).`);
  }
  try {
    // In a visible window, leave time to finish an extra step by hand.
    await page.waitForURL((u) => u.hostname === "deacon.usga.org", {
      timeout: show ? 5 * 60_000 : 60_000,
    });
  } catch {
    throw new Error(
      "Deacon sign-in didn't finish: check the email and password, or Deacon asked for an extra step. Run with --show to see it.",
    );
  }
  if (c.page !== DEACON) await page.goto(c.page, { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle", { timeout: 30_000 }).catch(() => {});
}

async function pull(c, show) {
  const info = await spectre(c);
  log(`${c.key}: ${info.course ?? "course"} from ${info.since}`);
  const ctx = await chromium.launchPersistentContext(path.join(HOME, "profiles", c.key), {
    headless: !show,
    // Your installed Chrome; BROWSER_CHANNEL=bundled uses Playwright's own.
    channel: env.BROWSER_CHANNEL === "bundled" ? undefined : env.BROWSER_CHANNEL || "chrome",
    viewport: { width: 1400, height: 900 },
  });
  try {
    const page = ctx.pages()[0] ?? (await ctx.newPage());
    await signIn(page, c, show);
    // A course that has never been pulled needs its Deacon course page open
    // first, so the pull can see which course it is.
    if (!info.versionPath) {
      const ok = await page
        .waitForFunction(
          () =>
            performance
              .getEntriesByType("resource")
              .some((e) => /\/api\/orgs\/[^/]+\/facilities\/[^/]+\/courses\/[^/]+\/versions\//.test(e.name)),
          null,
          { timeout: 45_000 },
        )
        .then(() => true)
        .catch(() => false);
      if (!ok)
        throw new Error(
          "Couldn't tell which Deacon course to read. Set this course's DEACON_PAGE in courses.env to its Deacon Calendar address.",
        );
    }
    await page.evaluate(
      (cfg) => {
        window.__SPECTRE_DEACON = cfg;
      },
      { endpoint: `${SPECTRE}/api/integrations/deacon`, token: c.token },
    );
    await page.addScriptTag({ url: `${SPECTRE}/deacon-pull.js?v=${Date.now()}` });
    const handle = await page.waitForFunction(
      () => {
        const t = document.querySelector("#spx-msg")?.textContent ?? "";
        return /^(Done\.|Stopped:)/.test(t) ? t : null;
      },
      null,
      { timeout: 30 * 60_000, polling: 2000 },
    );
    const result = await handle.jsonValue();
    log(`${c.key}: ${result}`);
    if (result.startsWith("Stopped:")) throw new Error(result.replace(/^Stopped:\s*/, ""));
  } finally {
    await ctx.close();
  }
}

// ---- Main ----

async function main() {
  const args = process.argv.slice(2);
  const show = args.includes("--show");
  const force = args.includes("--now") || show;
  const only = args.filter((a) => !a.startsWith("--"));
  if (!keys.length) {
    log("No courses: add COURSES=... to courses.env (see courses.env.example).");
    return;
  }

  // One runner at a time (a long first pull can outlast the 15 minutes).
  try {
    const fd = fs.openSync(LOCK, "wx");
    fs.writeSync(fd, String(process.pid));
    fs.closeSync(fd);
  } catch {
    const pid = Number(fs.readFileSync(LOCK, "utf8"));
    let alive = false;
    try {
      process.kill(pid, 0);
      alive = true;
    } catch {
      /* stale lock */
    }
    if (alive) return;
    fs.writeFileSync(LOCK, String(process.pid));
  }

  const state = fs.existsSync(STATE) ? JSON.parse(fs.readFileSync(STATE, "utf8")) : {};
  const today = new Date().toISOString().slice(0, 10);
  try {
    for (const key of keys) {
      if (only.length && !only.includes(key)) continue;
      const c = course(key);
      if (!c.token) {
        log(`${key}: no ${key.toUpperCase()}_TOKEN in courses.env; skipped.`);
        continue;
      }
      const tries = state[key]?.day === today ? state[key].tries : 0;
      try {
        if (!force) {
          if (tries >= MAX_TRIES) continue;
          const info = await spectre(c);
          if (!info.due) continue;
        }
        state[key] = { day: today, tries: tries + 1 };
        fs.writeFileSync(STATE, JSON.stringify(state));
        await pull(c, show);
      } catch (e) {
        const msg = (e instanceof Error ? e.message : String(e)).split("\n")[0];
        log(`${key}: ${msg}`);
        // Spectre's own errors (paused, bad token) are already known there.
        if (!/Spectre answered|isn't valid|paused/.test(msg)) await report(c, `Mac runner: ${msg}`);
      }
    }
  } finally {
    fs.rmSync(LOCK, { force: true });
  }
}

main().catch((e) => {
  log(`Runner failed: ${e?.stack || e}`);
  process.exitCode = 1;
});
