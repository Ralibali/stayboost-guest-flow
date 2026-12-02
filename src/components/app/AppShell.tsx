import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { ExternalLink, Menu, X } from "lucide-react";
import { createContext, useState, type ReactNode } from "react";
import { BillingPanel } from "@/components/app/BillingPanel";
import { PlatformOwnerPanel } from "@/components/app/PlatformOwnerPanel";
import { Button } from "@/components/ui/button";

const NAV = [
  { to: "/app", label: "Översikt", group: "Drift" },
  { to: "/app/idag", label: "Idag", group: "Drift" },
  { to: "/app/bokningar", label: "Bokningar", group: "Drift" },
  { to: "/app/kalender", label: "Kalender", group: "Drift" },
  { to: "/app/arbete", label: "Städning & leveranser", group: "Drift" },
  { to: "/app/intakter", label: "Intäkter", group: "Försäljning" },
  { to: "/app/prisregler", label: "Priser & datum", group: "Försäljning" },
  { to: "/app/tillval", label: "Tillval", group: "Försäljning" },
  { to: "/app/mallar", label: "Gästkommunikation", group: "Gästresa" },
  { to: "/app/telefon", label: "Telefonagent", group: "Gästresa" },
  { to: "/app/inkorg", label: "Inkorg", group: "Gästresa" },
  { to: "/app/startklart", label: "Kom igång", group: "System" },
  { to: "/app/kallor", label: "Kalenderkopplingar", group: "System" },
  { to: "/app/kanaler", label: "Bokningskanaler", group: "System" },
  { to: "/app/installningar", label: "Inställningar", group: "System" },
] as const;

const GROUPS = ["Drift", "Försäljning", "Gästresa", "System"] as const;
const MOBILE_NAV = NAV.filter((item) =>
  ["/app", "/app/idag", "/app/bokningar", "/app/kalender"].includes(item.to),
);

export const BookingLookup = createContext<{ query: string; clear: () => void }>({
  query: "",
  clear: () => {},
});

export function AppShell({
  children,
  email,
  propertyName,
  propertySlug,
  onLogout,
}: {
  children: ReactNode;
  email?: string;
  propertyName: string | null;
  propertySlug: string | null;
  onLogout: () => void;
}) {
  const navigate = useNavigate();
  const [lookup, setLookup] = useState("");
  const { pathname } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);

  const isActive = (to: (typeof NAV)[number]["to"]) =>
    to === "/app" ? pathname === "/app" || pathname === "/app/" : pathname.startsWith(to);

  return (
    <div className="stayboost-admin min-h-screen bg-[#f8f7f3] text-[color:var(--ink)] lg:grid lg:grid-cols-[258px_minmax(0,1fr)]">
      <aside className="hidden min-h-screen border-r border-black/[0.07] bg-[#10251b] text-white lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col">
        <div className="px-5 pb-5 pt-6">
          <Link to="/app" className="flex items-center gap-2.5">
            <span className="font-display text-[28px] tracking-tight">StayBoost</span>
          </Link>
        </div>

        {propertyName && (
          <div className="mx-4 mb-4 rounded-2xl border border-white/10 bg-white/[0.06] p-3.5">
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-white/70">
              Anläggning
            </p>
            <p className="mt-1.5 truncate text-[13px] font-semibold text-white/90">
              {propertyName}
            </p>
            {propertySlug && (
              <a
                href={`/boka/${propertySlug}`}
                target="_blank"
                rel="noreferrer"
                className="mt-3 flex items-center justify-between rounded-xl bg-white/10 px-3 py-2 text-[11px] font-semibold text-white/75 transition hover:bg-white/15 hover:text-white"
              >
                Öppna bokningssidan <ExternalLink size={13} />
              </a>
            )}
          </div>
        )}

        <nav className="flex-1 overflow-y-auto px-3 pb-4">
          {GROUPS.map((group) => (
            <div key={group} className="mb-5">
              <p className="mb-1.5 px-3 text-[11px] font-semibold tracking-wide text-white/70">
                {group}
              </p>
              <div className="space-y-1">
                {NAV.filter((item) => item.group === group).map((item) => {
                  const active = isActive(item.to);
                  return (
                    <Link
                      key={item.to}
                      to={item.to}
                      activeOptions={{ exact: item.to === "/app" }}
                      className={`group flex min-h-11 items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] font-medium transition ${active ? "bg-white text-[#173c2b] shadow-sm" : "text-white/65 hover:bg-white/[0.07] hover:text-white"}`}
                    >
                      <span className="flex-1">{item.label}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="border-t border-white/10 p-3">
          <BillingPanel />
          {email && <p className="truncate px-3 text-xs text-white/75">{email}</p>}
          <button
            onClick={onLogout}
            className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[12px] font-medium text-white/75 transition hover:bg-white/[0.07] hover:text-white"
          >
            Logga ut
          </button>
        </div>
      </aside>

      <div className="min-w-0">
        <header className="sticky top-0 z-40 border-b border-line bg-card/95 backdrop-blur-xl lg:hidden">
          <div className="flex h-16 items-center gap-3 px-4">
            <Link to="/app" className="flex min-w-0 items-center gap-2.5">
              <span className="min-w-0">
                <span className="block font-display text-[18px] font-semibold leading-none text-forest">
                  StayBoost
                </span>
                {propertyName ? (
                  <span className="mt-1 block max-w-[220px] truncate text-[10px] font-medium text-ink/70">
                    {propertyName}
                  </span>
                ) : null}
              </span>
            </Link>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={menuOpen ? "Stäng meny" : "Öppna meny"}
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((open) => !open)}
              className="ml-auto h-11 w-11 text-forest"
            >
              {menuOpen ? <X size={20} /> : <Menu size={20} />}
            </Button>
          </div>
        </header>

        {menuOpen ? (
          <div
            className="fixed inset-0 z-50 bg-forest/35 backdrop-blur-sm lg:hidden"
            role="presentation"
          >
            <div className="absolute inset-x-0 top-0 max-h-[calc(100dvh-72px)] overflow-y-auto rounded-b-lg bg-card shadow-2xl">
              <div className="flex h-16 items-center border-b border-line px-4">
                <p className="font-display text-xl font-semibold text-forest">Meny</p>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Stäng meny"
                  onClick={() => setMenuOpen(false)}
                  className="ml-auto h-11 w-11 text-forest"
                >
                  <X size={20} />
                </Button>
              </div>

              {propertyName ? (
                <div className="border-b border-line bg-bg/55 px-4 py-3">
                  <p className="text-[10px] font-semibold uppercase text-ink/40">Anläggning</p>
                  <div className="mt-1 flex items-center justify-between gap-3">
                    <p className="truncate text-sm font-semibold text-ink">{propertyName}</p>
                    {propertySlug ? (
                      <a
                        href={`/boka/${propertySlug}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex shrink-0 items-center gap-1.5 text-xs font-semibold text-forest"
                      >
                        Bokningssida <ExternalLink size={13} />
                      </a>
                    ) : null}
                  </div>
                </div>
              ) : null}

              <nav className="grid grid-cols-2 gap-px bg-line p-px" aria-label="Alla sidor">
                {NAV.map((item) => {
                  const active = isActive(item.to);
                  return (
                    <Link
                      key={item.to}
                      to={item.to}
                      activeOptions={{ exact: item.to === "/app" }}
                      onClick={() => setMenuOpen(false)}
                      className={`flex min-h-11 items-center gap-3 bg-card px-4 py-3 text-xs font-semibold ${active ? "text-forest" : "text-ink/60"}`}
                    >
                      <span>{item.label}</span>
                    </Link>
                  );
                })}
              </nav>
              <div className="border-t border-line p-3">
                {email && <p className="truncate px-3 text-xs text-ink/70">{email}</p>}
                <Button
                  type="button"
                  variant="ghost"
                  onClick={onLogout}
                  className="h-11 w-full justify-start text-ink/55"
                >
                  Logga ut
                </Button>
              </div>
            </div>
          </div>
        ) : null}

        <nav
          className="demo-safe-bottom fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-line bg-card/95 px-1 pt-1.5 backdrop-blur-xl lg:hidden"
          aria-label="Huvudnavigation"
        >
          {MOBILE_NAV.map((item) => {
            const active = isActive(item.to);
            return (
              <Link
                key={item.to}
                to={item.to}
                activeOptions={{ exact: item.to === "/app" }}
                className={`flex min-h-12 flex-col items-center justify-center gap-1 rounded-md text-[12px] font-semibold ${active ? "bg-forest/8 text-forest" : "text-ink/70"}`}
              >
                <span>{item.label}</span>
              </Link>
            );
          })}
          <Button
            type="button"
            variant="ghost"
            aria-label="Öppna alla sidor"
            onClick={() => setMenuOpen(true)}
            className="flex h-auto min-h-12 flex-col items-center justify-center gap-1 rounded-md px-1 text-[12px] font-semibold text-ink/70"
          >
            <Menu size={18} />
            <span>Mer</span>
          </Button>
        </nav>

        {propertyName && (
          <div className="sticky top-16 z-30 flex flex-wrap items-center justify-between gap-2 border-b border-line bg-white px-4 py-2 sm:px-8 lg:top-0">
            <form
              role="search"
              className="flex min-w-0 flex-1 items-center gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                const query = String(
                  new FormData(event.currentTarget).get("bookingQuery") ?? "",
                ).trim();
                if (!query) return;
                setLookup(query);
                void navigate({ to: "/app/bokningar", search: {} });
              }}
            >
              <input
                name="bookingQuery"
                type="search"
                required
                aria-label="Sök på gäst, bokningsnummer eller boende"
                placeholder="Gäst, bokningsnr eller boende"
                className="h-11 min-w-0 w-60 rounded-md border border-line px-3 text-sm"
              />
              <button type="submit" className="h-11 text-sm font-semibold">
                Sök
              </button>
            </form>
            <Link
              to="/app/bokningar"
              search={{ create: true }}
              className="inline-flex min-h-11 items-center rounded-md bg-forest px-3 text-sm font-semibold text-white"
            >
              Ny bokning
            </Link>
          </div>
        )}
        <main className="mx-auto w-full max-w-[1500px] px-4 pb-24 pt-5 sm:px-6 sm:py-8 lg:px-8 xl:px-10">
          {pathname.startsWith("/app/installningar") ? <PlatformOwnerPanel /> : null}
          <BookingLookup.Provider value={{ query: lookup, clear: () => setLookup("") }}>
            {children}
          </BookingLookup.Provider>
        </main>
      </div>
    </div>
  );
}
