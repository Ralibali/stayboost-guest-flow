import { Link, createFileRoute, useNavigate, useSearch } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { safeReturnPath } from "@/lib/return-path";
import { supabase, useSession } from "@/lib/supabase";
import { trackOwnerSignupSucceeded } from "@/lib/owner-funnel";
import { captchaOptions } from "@/lib/authCaptcha";
import { useAuthCaptcha } from "@/lib/useAuthCaptcha";

type LoginSearch = {
  mode?: "up";
  email?: string;
  /** Where to continue after logging in, e.g. a booking opened from a link. */
  next?: string;
};

/** Bump when the terms or the DPA change in substance; stored with each new account. */
const TERMS_VERSION = "2026-12-14";

export const Route = createFileRoute("/app/login")({
  component: LoginPage,
  head: () => ({ meta: [{ title: "Ditt konto | StayBoost" }] }),
  validateSearch: (search: Record<string, unknown>): LoginSearch => ({
    mode: search.mode === "up" ? "up" : undefined,
    email: typeof search.email === "string" ? search.email.slice(0, 255) : undefined,
    next: safeReturnPath(search.next),
  }),
});

function authErrorMessage(error: { code?: string }, mode: "in" | "up") {
  switch (error.code) {
    case "invalid_credentials":
      return "E-postadressen eller lösenordet stämmer inte. Kontrollera uppgifterna och försök igen.";
    case "email_not_confirmed":
      return "Bekräfta först din e-postadress via länken i mejlet från StayBoost.";
    case "user_already_exists":
    case "email_exists":
      return "Det finns redan ett konto med den e-postadressen. Välj Logga in nedan.";
    case "weak_password":
      return "Välj ett starkare lösenord med minst åtta tecken.";
    case "email_address_invalid":
      return "Kontrollera att e-postadressen är rätt skriven.";
    case "over_email_send_rate_limit":
    case "over_request_rate_limit":
      return "För många försök på kort tid. Vänta en stund och försök igen.";
    default:
      return mode === "in"
        ? "Det gick inte att logga in just nu. Kontrollera uppgifterna och försök igen."
        : "Kontot kunde inte skapas just nu. Kontrollera uppgifterna och försök igen.";
  }
}

function LoginPage() {
  const session = useSession();
  const navigate = useNavigate();
  const search = useSearch({ from: "/app/login" });
  const submitting = useRef(false);
  const [mode, setMode] = useState<"in" | "up">(search.mode === "up" ? "up" : "in");
  const [email, setEmail] = useState(search.email ?? "");
  const [propertyName, setPropertyName] = useState("");
  const [password, setPassword] = useState("");
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const captcha = useAuthCaptcha();

  const next = safeReturnPath(search.next);
  useEffect(() => {
    if (!session) return;
    if (next) navigate({ href: next, replace: true });
    else navigate({ to: "/app" });
  }, [session, navigate, next]);

  const changeMode = () => {
    setMode(mode === "in" ? "up" : "in");
    setPasswordVisible(false);
    setError(null);
    setNotice(null);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting.current || captcha.missing) return;
    if (!supabase) {
      setError("Inloggningen är inte tillgänglig just nu. Försök igen om en stund.");
      return;
    }
    if (mode === "up" && !acceptedTerms) {
      setError("Godkänn villkoren och bekräfta att du har läst avtalsunderlaget.");
      return;
    }
    submitting.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const address = email.trim();
      if (mode === "in") {
        const { error } = await supabase.auth.signInWithPassword(
          captcha.token
            ? { email: address, password, options: { captchaToken: captcha.token } }
            : { email: address, password },
        );
        if (error) setError(authErrorMessage(error, mode));
      } else {
        const { data, error } = await supabase.auth.signUp({
          email: address,
          password,
          options: {
            // The confirmation link leads straight into the setup guide.
            emailRedirectTo: `${window.location.origin}/app/onboarding`,
            ...captchaOptions(captcha.token),
            data: {
              terms_accepted_at: new Date().toISOString(),
              terms_version: TERMS_VERSION,
              property_name: propertyName.trim().slice(0, 120),
            },
          },
        });
        if (error) setError(authErrorMessage(error, mode));
        else {
          // Auth can return an obfuscated existing user with no identities.
          // Count a created account, not an accepted retry or email confirmation.
          if (data.user && data.user.identities?.length !== 0) trackOwnerSignupSucceeded();
          if (!data.session) {
            setNotice(address);
            setPassword("");
            setPasswordVisible(false);
          }
        }
      }
    } catch {
      setError("Anslutningen avbröts. Dina uppgifter finns kvar – försök igen.");
    } finally {
      captcha.reset();
      submitting.current = false;
      setBusy(false);
    }
  };

  return (
    <main className="public-brand min-h-screen bg-white">
      <header className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-5 py-6 sm:px-8">
        <Link to="/" className="public-wordmark">
          StayBoost<span aria-hidden="true">.</span>
        </Link>
        <Link
          to="/produkten"
          className="text-sm font-medium text-[color:var(--forest)] underline-offset-4 hover:underline"
        >
          Utforska demon
        </Link>
      </header>
      <div className="mx-auto grid max-w-5xl items-start gap-8 px-5 pb-12 pt-5 sm:px-8 md:grid-cols-[1fr_1.05fr] md:gap-16 md:pt-12">
        <section className="md:pt-6">
          <p className="text-sm font-semibold text-[color:var(--brass)]">
            {mode === "in" ? "Din anläggning" : "30 dagar gratis"}
          </p>
          <h1 className="mt-3 font-[Fraunces] text-3xl font-semibold leading-tight sm:text-4xl">
            {mode === "in" ? "Välkommen tillbaka." : "Börja med ditt boende."}
          </h1>
          <p className="mt-4 max-w-md text-[15px] leading-relaxed text-[color:var(--ink)]/65">
            {mode === "in"
              ? "Dina bokningar, gäster och tillval finns samlade här."
              : "Skapa ditt konto, lägg in dina boenden och gör bokningssidan redo i din egen takt. Inget kort behövs för att prova."}
          </p>
          {mode === "up" && (
            <ol className="mt-7 hidden max-w-sm space-y-5 md:block" aria-label="Så kommer du igång">
              {[
                ["Skapa konto", "Bekräfta din e-postadress."],
                ["Lägg in ditt boende", "Ange namn och hur många gäster som får plats."],
                ["Gör klart och öppna", "Kontrollera priser, betalning och tillgänglighet."],
              ].map(([title, description], index) => (
                <li key={title} className="flex gap-4">
                  <span
                    className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-[color:var(--line)] text-xs font-semibold text-[color:var(--forest)]"
                    aria-hidden="true"
                  >
                    {index + 1}
                  </span>
                  <div>
                    <p className="text-sm font-semibold">{title}</p>
                    <p className="mt-1 text-sm text-[color:var(--ink)]/60">{description}</p>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </section>
        <section
          className="rounded-3xl bg-[color:var(--card)] p-5 sm:p-8"
          aria-label={mode === "in" ? "Logga in" : "Skapa konto"}
        >
          {notice ? (
            <div role="status" className="space-y-4">
              <h2 className="font-[Fraunces] text-2xl font-semibold">Kolla din inkorg</h2>
              <p className="text-sm leading-relaxed text-[color:var(--ink)]/70">
                Följ bekräftelselänken i mejlet till{" "}
                <strong className="break-all text-[color:var(--ink)]">{notice}</strong> för att
                fortsätta med din anläggning.
              </p>
              <p className="text-sm leading-relaxed text-[color:var(--ink)]/60">
                Saknas mejlet? Titta i skräpposten. Om du redan har bekräftat ditt konto kan du
                logga in.
              </p>
              <button
                type="button"
                className="btn-primary w-full justify-center"
                onClick={changeMode}
              >
                Logga in
              </button>
              <button
                type="button"
                className="min-h-11 w-full text-sm font-medium underline underline-offset-4"
                onClick={() => setNotice(null)}
              >
                Ändra e-postadress
              </button>
            </div>
          ) : (
            <form onSubmit={submit} className="space-y-5" aria-busy={busy}>
              <h2 className="text-lg font-semibold">
                {mode === "in" ? "Logga in" : "Skapa ditt konto"}
              </h2>
              <fieldset disabled={busy} className="min-w-0 space-y-5">
                {mode === "up" && (
                  <label className="block text-sm font-medium">
                    Anläggningens namn (valfritt)
                    <input
                      autoComplete="organization"
                      value={propertyName}
                      maxLength={120}
                      onChange={(e) => setPropertyName(e.target.value)}
                      className="inp mt-1.5 w-full"
                    />
                  </label>
                )}
                <label className="block">
                  <span className="text-sm font-medium">E-post</span>
                  <input
                    type="email"
                    name="email"
                    required
                    maxLength={255}
                    autoComplete="email"
                    autoCapitalize="none"
                    spellCheck={false}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="inp mt-2"
                  />
                </label>
                <div>
                  <label htmlFor="account-password" className="text-sm font-medium">
                    Lösenord
                  </label>
                  <div className="relative mt-2">
                    <input
                      id="account-password"
                      name="password"
                      type={passwordVisible ? "text" : "password"}
                      required
                      minLength={mode === "up" ? 8 : undefined}
                      autoComplete={mode === "in" ? "current-password" : "new-password"}
                      aria-describedby={mode === "up" ? "password-hint" : undefined}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="inp !pr-20"
                    />
                    <button
                      type="button"
                      aria-label={passwordVisible ? "Dölj lösenord" : "Visa lösenord"}
                      aria-pressed={passwordVisible}
                      onClick={() => setPasswordVisible((visible) => !visible)}
                      className="absolute inset-y-0 right-1 min-w-16 px-3 text-xs font-semibold text-[color:var(--forest)]"
                    >
                      {passwordVisible ? "Dölj" : "Visa"}
                    </button>
                  </div>
                  {mode === "up" && (
                    <p id="password-hint" className="mt-2 text-xs text-[color:var(--ink)]/60">
                      Minst 8 tecken.{" "}
                      {password && (
                        <span role="status">
                          {password.length < 8
                            ? "För kort"
                            : password.length < 14
                              ? "Välj gärna en längre lösenfras."
                              : "Bra längd. Använd ett unikt lösenord."}
                        </span>
                      )}
                    </p>
                  )}
                </div>
                {mode === "up" && (
                  <label className="flex items-start gap-3 text-[13px] leading-relaxed text-[color:var(--ink)]/75">
                    <input
                      type="checkbox"
                      required
                      checked={acceptedTerms}
                      onChange={(e) => setAcceptedTerms(e.target.checked)}
                      className="mt-1 h-4 w-4 shrink-0 accent-[color:var(--forest)]"
                    />
                    <span>
                      Jag godkänner{" "}
                      <a
                        href="/villkor"
                        target="_blank"
                        rel="noreferrer"
                        className="underline underline-offset-2"
                      >
                        villkoren
                      </a>{" "}
                      och har läst{" "}
                      <a
                        href="/dpa"
                        target="_blank"
                        rel="noreferrer"
                        className="underline underline-offset-2"
                      >
                        underlaget till personuppgiftsbiträdesavtal
                      </a>{" "}
                      för min anläggning. Biträdesavtalet tecknas separat innan gästuppgifter
                      behandlas.
                    </span>
                  </label>
                )}
              </fieldset>
              {mode === "up" && (
                <p className="text-xs text-ink/70">
                  Aurora Media AB · Org.nr 559272-0220 · Stjärnorp skolan 1, 585 78 Vreta Kloster
                </p>
              )}
              {error && (
                <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-3 text-sm text-red-700">
                  {error}
                </p>
              )}
              {captcha.field}
              <button
                type="submit"
                disabled={busy || captcha.missing}
                className="btn-primary w-full justify-center !rounded-xl !py-3 text-[15px] disabled:opacity-50"
              >
                {busy ? "Vänta…" : mode === "in" ? "Logga in" : "Skapa konto och börja"}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={changeMode}
                className="min-h-11 w-full text-center text-sm font-medium text-[color:var(--forest)] underline-offset-4 hover:underline disabled:opacity-50"
              >
                {mode === "in" ? "Ny anläggning? Skapa konto" : "Har redan konto? Logga in"}
              </button>
            </form>
          )}
          <p className="mt-5 border-t border-[color:var(--line)] pt-4 text-xs leading-relaxed text-[color:var(--ink)]/60">
            Läs hur vi hanterar dina uppgifter i vår{" "}
            <a href="/integritetspolicy" className="underline underline-offset-2">
              integritetspolicy
            </a>
            .
          </p>
        </section>
      </div>
    </main>
  );
}
