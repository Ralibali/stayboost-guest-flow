import { Link, Outlet, createFileRoute, useLocation, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { OpsAlertPanel } from "@/components/OpsAlertPanel";
import { AppShell } from "@/components/app/AppShell";
import { TrialBanner } from "@/components/app/TrialBanner";
import { forgetBillingStatus } from "@/lib/billing-status";
import {
  ReloadOwnerProperty,
  supabase,
  supabaseConfigured,
  useProperty,
  useSession,
} from "@/lib/supabase";
import { safeReturnPath } from "@/lib/return-path";

export const Route = createFileRoute("/app")({
  head: () => ({
    meta: [{ title: "Din anläggning | StayBoost" }, { name: "robots", content: "noindex, follow" }],
  }),
  component: AppLayout,
});

function AppLayout() {
  const session = useSession();
  const { property, error, reload } = useProperty(session);
  const navigate = useNavigate();
  const location = useLocation();
  const onLoginPage = location.pathname === "/app/login";
  const onOnboardingPage = location.pathname === "/app/onboarding";

  // A link such as /app/bokningar?booking=… survives the login step.
  const returnPath = safeReturnPath(`${location.pathname}${location.searchStr ?? ""}`);
  useEffect(() => {
    if (!supabaseConfigured) return;
    if (session === null && !onLoginPage) {
      navigate(
        returnPath ? { to: "/app/login", search: { next: returnPath } } : { to: "/app/login" },
      );
    }
  }, [session, onLoginPage, navigate, returnPath]);

  useEffect(() => {
    if (!supabaseConfigured || !session) return;
    if (property === null && !onOnboardingPage && !onLoginPage) {
      navigate({ to: "/app/onboarding" });
    } else if (property && onOnboardingPage) {
      // A new place continues on the checklist for taking bookings.
      navigate({ to: "/app/startklart", replace: true });
    }
  }, [session, property, onOnboardingPage, onLoginPage, navigate]);

  if (!supabaseConfigured) {
    return (
      <div className="mx-auto max-w-lg px-5 py-24 text-center">
        <p className="eyebrow">Operatörsvy i StayBoost</p>
        <h1 className="mt-3 font-[Fraunces] text-3xl font-semibold">
          Supabase är inte kopplat ännu
        </h1>
        <p className="mt-4 text-[15px] leading-relaxed text-[color:var(--ink)]/65">
          Sätt <code className="rounded bg-[color:var(--bg)] px-1.5 py-0.5">VITE_SUPABASE_URL</code>{" "}
          och{" "}
          <code className="rounded bg-[color:var(--bg)] px-1.5 py-0.5">VITE_SUPABASE_ANON_KEY</code>{" "}
          i miljön, kör migrationen i{" "}
          <code className="rounded bg-[color:var(--bg)] px-1.5 py-0.5">supabase/migrations</code>{" "}
          och publicera edge-funktionerna – sedan fungerar allt här.
        </p>
        <Link to="/produkten" className="btn-primary mt-8 inline-flex !rounded-xl !px-6 !py-3">
          Under tiden: utforska produkten →
        </Link>
      </div>
    );
  }

  if (onLoginPage) return <Outlet />;

  if (error && session)
    return (
      <div className="mx-auto max-w-lg px-5 py-24 text-center">
        <h1 className="font-[Fraunces] text-2xl font-semibold">Kunde inte ladda anläggningen</h1>
        <p role="alert" className="mt-4 text-sm text-ink/65">
          {error}
        </p>
        <button type="button" className="btn-primary mt-6" onClick={reload}>
          Försök igen
        </button>
      </div>
    );

  if (
    session === undefined ||
    (session && property === undefined) ||
    (property && onOnboardingPage)
  ) {
    return (
      <div className="grid min-h-[60vh] place-items-center">
        <div className="h-10 w-10 animate-spin rounded-full border-2 border-[color:var(--line)] border-t-[color:var(--forest)]" />
      </div>
    );
  }

  if (!session) return null;

  return (
    <AppShell
      onLogout={async () => {
        await supabase!.auth.signOut();
        forgetBillingStatus();
        navigate({ to: "/app/login" });
      }}
      email={session.user.email}
      propertyName={property?.name ?? null}
      propertySlug={property?.slug ?? null}
    >
      <div className="space-y-6">
        {property ? <TrialBanner /> : null}
        {property ? <OpsAlertPanel propertyId={property.id} /> : null}
        <ReloadOwnerProperty.Provider value={reload}>
          <Outlet />
        </ReloadOwnerProperty.Provider>
      </div>
    </AppShell>
  );
}
