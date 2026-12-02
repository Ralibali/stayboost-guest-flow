import { Link, createFileRoute, useNavigate, useSearch } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { safeReturnPath } from "@/lib/return-path";
import { supabase, useSession } from "@/lib/supabase";

type LoginSearch = {
  mode?: "up";
  email?: string;
  /** Where to continue after logging in, e.g. a booking opened from a link. */
  next?: string;
};

/** Bump when the terms or the DPA change in substance; stored with each new account. */
const TERMS_VERSION = "2026-12-01";

export const Route = createFileRoute("/app/login")({
  component: LoginPage,
  validateSearch: (search: Record<string, unknown>): LoginSearch => ({
    mode: search.mode === "up" ? "up" : undefined,
    email: typeof search.email === "string" ? search.email.slice(0, 255) : undefined,
    next: safeReturnPath(search.next),
  }),
});

function LoginPage() {
  const session = useSession();
  const navigate = useNavigate();
  const search = useSearch({ from: "/app/login" });
  const [mode, setMode] = useState<"in" | "up">(search.mode === "up" ? "up" : "in");
  const [email, setEmail] = useState(search.email ?? "");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [acceptedTerms, setAcceptedTerms] = useState(false);

  const next = safeReturnPath(search.next);
  useEffect(() => {
    if (!session) return;
    if (next) navigate({ href: next, replace: true });
    else navigate({ to: "/app" });
  }, [session, navigate, next]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    if (mode === "in") {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) setError(error.message);
    } else {
      if (!acceptedTerms) {
        setError("Godkänn villkoren och personuppgiftsbiträdesavtalet för att skapa konto.");
        setBusy(false);
        return;
      }
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          // The confirmation link leads straight into the setup guide.
          emailRedirectTo: `${window.location.origin}/app/onboarding`,
          data: {
            terms_accepted_at: new Date().toISOString(),
            terms_version: TERMS_VERSION,
          },
        },
      });
      if (error) setError(error.message);
      else if (!data.session)
        setNotice(
          `Nästan klart! Vi har skickat ett mejl till ${email}. Klicka på länken i det, så fortsätter du med din anläggning.`,
        );
    }
    setBusy(false);
  };

  return (
    <div className="grid min-h-screen place-items-center bg-[color:var(--forest)] px-5">
      <div className="w-full max-w-sm">
        <div className="text-center">
          <Link to="/" className="font-[Fraunces] text-3xl font-semibold text-white">
            StayBoost
          </Link>
          <p className="mt-2 text-[14px] text-white/65">
            {mode === "in"
              ? "Logga in till din anläggning"
              : "Prova gratis i 30 dagar – inget kort behövs"}
          </p>
        </div>
        <form onSubmit={submit} className="card-surface mt-8 space-y-4 p-6">
          <label className="block">
            <span className="text-[12px] font-semibold uppercase tracking-wide text-[color:var(--ink)]/55">
              E-post
            </span>
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="inp mt-1.5"
            />
          </label>
          <label className="block">
            <span className="text-[12px] font-semibold uppercase tracking-wide text-[color:var(--ink)]/55">
              Lösenord
            </span>
            <input
              type="password"
              required
              minLength={8}
              autoComplete={mode === "in" ? "current-password" : "new-password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="inp mt-1.5"
            />
          </label>
          {mode === "up" && (
            <label className="flex items-start gap-2.5 text-[13px] leading-snug text-[color:var(--ink)]/75">
              <input
                type="checkbox"
                required
                checked={acceptedTerms}
                onChange={(e) => setAcceptedTerms(e.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 accent-[color:var(--forest)]"
              />
              <span>
                Jag godkänner{" "}
                <a href="/villkor" target="_blank" rel="noreferrer" className="underline">
                  villkoren
                </a>{" "}
                och{" "}
                <a href="/dpa" target="_blank" rel="noreferrer" className="underline">
                  personuppgiftsbiträdesavtalet
                </a>{" "}
                för min anläggning.
              </span>
            </label>
          )}
          {error && (
            <p className="rounded-xl bg-red-50 px-3.5 py-2.5 text-[13px] text-red-700">{error}</p>
          )}
          {notice && (
            <p className="rounded-xl bg-emerald-50 px-3.5 py-2.5 text-[13px] text-emerald-800">
              {notice}
            </p>
          )}
          <button
            type="submit"
            disabled={busy}
            className="btn-primary w-full justify-center !rounded-xl !py-3 text-[15px] disabled:opacity-50"
          >
            {busy ? "Vänta…" : mode === "in" ? "Logga in" : "Skapa konto och börja"}
          </button>
          <button
            type="button"
            onClick={() => setMode(mode === "in" ? "up" : "in")}
            className="w-full text-center text-[13px] font-medium text-[color:var(--ink)]/55 hover:text-[color:var(--forest)]"
          >
            {mode === "in" ? "Ny anläggning? Skapa konto" : "Har redan konto? Logga in"}
          </button>
        </form>
      </div>
    </div>
  );
}
