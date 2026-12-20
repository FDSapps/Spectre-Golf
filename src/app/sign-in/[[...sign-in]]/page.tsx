"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useSignIn } from "@clerk/nextjs";
import type { CountryCode } from "libphonenumber-js/min";
import { LANGUAGES, SIGN_IN_TEXT, type Lang } from "@/lib/i18n";
import { PhoneInput } from "@/components/PhoneInput";

type Mode = "phone" | "email";
type ClerkErr = { code?: string; message?: string; longMessage?: string } | null | undefined;

const LANG_KEY = "spectre.lang";
const COUNTRY_KEY = "spectre.phoneCountry";

export default function SignInPage() {
  const router = useRouter();
  const { signIn } = useSignIn();
  const [lang, setLang] = useState<Lang>("en");
  const [country, setCountry] = useState<CountryCode>("US");
  const [mode, setMode] = useState<Mode>("phone");
  const [value, setValue] = useState("");
  const [step, setStep] = useState<"identify" | "code">("identify");
  const [digits, setDigits] = useState<string[]>(Array(6).fill(""));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [canPasskey, setCanPasskey] = useState(false);
  const boxes = useRef<(HTMLInputElement | null)[]>([]);
  const t = SIGN_IN_TEXT[lang];

  useEffect(() => {
    try {
      const saved = localStorage.getItem(LANG_KEY) as Lang | null;
      if (saved && saved in SIGN_IN_TEXT) setLang(saved);
      const savedCountry = localStorage.getItem(COUNTRY_KEY) as CountryCode | null;
      if (savedCountry) setCountry(savedCountry);
    } catch {}
  }, []);

  useEffect(() => {
    setCanPasskey(typeof window !== "undefined" && "PublicKeyCredential" in window);
  }, []);

  useEffect(() => {
    if (step === "code") boxes.current[0]?.focus();
  }, [step]);

  // One-time sign-in link made by Spectre staff (a Clerk sign-in token), for
  // someone whose text or email code isn't arriving: /sign-in?__clerk_ticket=...
  const ticketTried = useRef(false);
  useEffect(() => {
    const ticket = new URLSearchParams(window.location.search).get("__clerk_ticket");
    if (!ticket || ticketTried.current) return;
    ticketTried.current = true;
    (async () => {
      setBusy(true);
      const { error: err } = await signIn.ticket({ ticket });
      if (err) {
        setBusy(false);
        return setError(explain(err));
      }
      const done = await signIn.finalize();
      setBusy(false);
      if (done.error) return setError(explain(done.error));
      router.replace("/");
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function pickLang(l: Lang) {
    setLang(l);
    try {
      localStorage.setItem(LANG_KEY, l);
    } catch {}
  }

  // Remembers the phone's country for next time (crew often share a phone).
  function pickCountry(c: CountryCode) {
    try {
      localStorage.setItem(COUNTRY_KEY, c);
    } catch {}
  }

  function explain(err: ClerkErr) {
    if (!err) return "";
    if (err.code === "form_identifier_not_found") return t.notFound;
    return err.longMessage || err.message || "Something went wrong";
  }

  async function sendCode(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const v = value.trim();
    if (mode === "phone" && !/^\+[1-9]\d{6,14}$/.test(v.replace(/[\s()-]/g, ""))) return setError(t.badPhone);
    if (mode === "email" && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) return setError(t.badEmail);
    setBusy(true);
    const { error: err } =
      mode === "phone"
        ? await signIn.phoneCode.sendCode({ phoneNumber: v.replace(/[\s()-]/g, "") })
        : await signIn.emailCode.sendCode({ emailAddress: v });
    setBusy(false);
    if (err) return setError(explain(err));
    setDigits(Array(6).fill(""));
    setStep("code");
  }

  async function verify(e?: React.FormEvent, code = digits.join("")) {
    e?.preventDefault();
    setError("");
    if (!/^\d{6}$/.test(code)) return setError(t.badCode);
    setBusy(true);
    const { error: err } =
      mode === "phone" ? await signIn.phoneCode.verifyCode({ code }) : await signIn.emailCode.verifyCode({ code });
    if (err) {
      setBusy(false);
      return setError(explain(err));
    }
    const done = await signIn.finalize();
    setBusy(false);
    if (done.error) return setError(explain(done.error));
    router.replace("/");
  }

  // Face ID / fingerprint, for people who saved a passkey after an earlier sign-in.
  async function signInWithPasskey() {
    setError("");
    setBusy(true);
    const { error: err } = await signIn.passkey({ flow: "discoverable" });
    if (err) {
      setBusy(false);
      if (err.code === "passkey_operation_aborted" || err.code === "passkey_retrieval_cancelled") return;
      return setError(explain(err));
    }
    const done = await signIn.finalize();
    setBusy(false);
    if (done.error) return setError(explain(done.error));
    router.replace("/");
  }

  function typeDigit(i: number, raw: string) {
    const d = raw.replace(/\D/g, "");
    if (d.length > 1) {
      const next = d.slice(0, 6).split("");
      const filled = Array.from({ length: 6 }, (_, j) => next[j] ?? "");
      setDigits(filled);
      if (filled.every(Boolean)) void verify(undefined, filled.join(""));
      return;
    }
    const next = [...digits];
    next[i] = d;
    setDigits(next);
    if (d && i < 5) boxes.current[i + 1]?.focus();
    if (next.every(Boolean)) void verify(undefined, next.join(""));
  }

  return (
    <main className="min-h-dvh flex flex-col md:flex-row bg-[var(--navy)]">
      <section className="relative h-[38dvh] md:h-auto md:flex-1 overflow-hidden">
        <CourseArt />
        <select
          aria-label="Language"
          value={lang}
          onChange={(e) => pickLang(e.target.value as Lang)}
          className="absolute right-4 top-4 rounded-full border border-white/30 bg-[var(--navy)]/70 px-3 py-1.5 text-base text-white"
        >
          {LANGUAGES.map((l) => (
            <option key={l.code} value={l.code}>
              {l.label}
            </option>
          ))}
        </select>
        <div className="absolute bottom-5 left-6">
          <div className="font-[family-name:var(--font-inter-tight)] text-3xl font-bold tracking-wide">SPECTRE</div>
          <div className="mt-1 text-sm text-sky-100">Golf course intelligence</div>
        </div>
      </section>

      <section className="flex flex-1 md:max-w-md flex-col px-6 py-6 md:justify-center">
        {step === "identify" ? (
          <form onSubmit={sendCode} className="flex flex-1 md:flex-none flex-col">
            <h1 className="font-[family-name:var(--font-inter-tight)] text-2xl font-semibold">{t.title}</h1>
            <p className="mb-5 mt-1 text-[15px] text-slate-300">{t.sub}</p>
            <div role="group" className="mb-3 grid grid-cols-2 rounded-xl bg-[var(--navy-deep)] p-1">
              {(["phone", "email"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  aria-pressed={mode === m}
                  onClick={() => {
                    setMode(m);
                    setValue("");
                    setError("");
                  }}
                  className={`min-h-10 rounded-lg ${mode === m ? "bg-[#1e3a60] text-white" : "text-slate-300"}`}
                >
                  {m === "phone" ? t.phone : t.email}
                </button>
              ))}
            </div>
            {mode === "phone" ? (
              <div className="[&>div]:min-h-[50px] [&>div]:rounded-xl">
                <PhoneInput
                  key={country}
                  dark
                  defaultCountry={country}
                  inputLabel={t.phone}
                  onChange={setValue}
                  onCountryChange={pickCountry}
                />
              </div>
            ) : (
              <input
                aria-label={t.email}
                type="email"
                autoComplete="email"
                placeholder="you@course.com"
                value={value}
                onChange={(e) => setValue(e.target.value)}
                className="min-h-[50px] w-full rounded-xl border border-[#2b4a72] bg-[var(--navy-deep)] px-4 text-base text-white placeholder:text-[#6f87a6]"
              />
            )}
            <p role="alert" className="mt-2 min-h-5 text-sm text-red-300">{error}</p>
            <button
              disabled={busy}
              className="mt-auto md:mt-4 min-h-[52px] w-full rounded-xl bg-[var(--sky)] text-[17px] font-semibold text-[#06213d] disabled:opacity-60"
            >
              {t.send}
            </button>
            {canPasskey && (
              <>
                <div className="my-3 text-center text-sm text-slate-400">{t.or}</div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={signInWithPasskey}
                  className="min-h-[52px] w-full rounded-xl border border-[#2b4a72] text-[16px] font-medium text-white disabled:opacity-60"
                >
                  {t.passkey}
                </button>
              </>
            )}
            {/* Clerk's bot protection mounts here */}
            <div id="clerk-captcha" className="mt-3" />
          </form>
        ) : (
          <form onSubmit={verify} className="flex flex-1 md:flex-none flex-col">
            <h1 className="font-[family-name:var(--font-inter-tight)] text-2xl font-semibold">{t.codeTitle}</h1>
            <p className="mb-5 mt-1 text-[15px] text-slate-300">
              {t.sentTo}
              {value}
            </p>
            <div className="flex justify-center gap-2">
              {digits.map((d, i) => (
                <input
                  key={i}
                  ref={(el) => {
                    boxes.current[i] = el;
                  }}
                  aria-label={`Digit ${i + 1}`}
                  inputMode="numeric"
                  autoComplete={i === 0 ? "one-time-code" : "off"}
                  value={d}
                  onChange={(e) => typeDigit(i, e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Backspace" && !digits[i] && i > 0) boxes.current[i - 1]?.focus();
                  }}
                  className="h-14 w-11 rounded-lg border border-[#2b4a72] bg-[var(--navy-deep)] text-center text-xl text-white"
                />
              ))}
            </div>
            <p role="alert" className="mt-3 min-h-5 text-center text-sm text-red-300">{error}</p>
            <button
              type="button"
              onClick={() => {
                setStep("identify");
                setError("");
              }}
              className="mt-2 text-sm text-sky-300"
            >
              {t.resend}
            </button>
            <button
              disabled={busy}
              className="mt-auto md:mt-4 min-h-[52px] w-full rounded-xl bg-[var(--sky)] text-[17px] font-semibold text-[#06213d] disabled:opacity-60"
            >
              {t.verify}
            </button>
          </form>
        )}
      </section>
    </main>
  );
}

function CourseArt() {
  return (
    <svg viewBox="0 0 360 270" preserveAspectRatio="xMidYMid slice" className="h-full w-full" aria-hidden="true">
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#7cc6ef" />
          <stop offset="1" stopColor="#d9f0fb" />
        </linearGradient>
      </defs>
      <rect width="360" height="270" fill="url(#sky)" />
      <path d="M0 150 Q90 120 180 140 T360 128 V270 H0z" fill="#3f8f5a" />
      <path d="M0 178 Q120 150 230 172 T360 160 V270 H0z" fill="#56a96d" />
      <ellipse cx="236" cy="190" rx="70" ry="16" fill="#7ccf8c" />
      <path d="M0 214 Q140 196 360 208 V270 H0z" fill="#2f7a49" />
      <ellipse cx="110" cy="206" rx="34" ry="8" fill="#efe1b8" />
      <line x1="250" y1="188" x2="250" y2="150" stroke="#fff" strokeWidth="2" />
      <path d="M250 150l18 7-18 7z" fill="#38a8e8" />
      <circle cx="62" cy="128" r="16" fill="#2d6b44" />
      <circle cx="80" cy="122" r="20" fill="#357a4e" />
      <circle cx="322" cy="118" r="22" fill="#2d6b44" />
      <path d="M0 230 H360 V270 H0z" fill="#0f2340" opacity=".55" />
    </svg>
  );
}
