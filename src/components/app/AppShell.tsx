import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { ExternalLink, Menu, Search, X } from "lucide-react";
import * as Dialog from "@radix-ui/react-dialog";
import { createContext, useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { BillingPanel } from "@/components/app/BillingPanel";
import { PlatformOwnerPanel } from "@/components/app/PlatformOwnerPanel";
import "./customer-workspace.css";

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
  const menuOpener = useRef<HTMLButtonElement | null>(null);
  const searchInput = useRef<HTMLInputElement | null>(null);
  const openMenu = (event: MouseEvent<HTMLButtonElement>) => {
    menuOpener.current = event.currentTarget;
    setMenuOpen(true);
  };
  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);
  useEffect(() => {
    setLookup("");
    if (searchInput.current) searchInput.current.value = "";
  }, [propertySlug]);
  const isActive = (to: (typeof NAV)[number]["to"]) =>
    to === "/app" ? pathname === "/app" || pathname === "/app/" : pathname.startsWith(to);
  const navigation = (mobile = false) =>
    GROUPS.map((group) => (
      <div key={group} className="workspace-nav-group">
        <p className="workspace-nav-label">{group}</p>
        <div className="space-y-0.5">
          {NAV.filter((item) => item.group === group).map((item) => (
            <Link
              key={item.to}
              to={item.to}
              activeOptions={{ exact: item.to === "/app" }}
              aria-current={isActive(item.to) ? "page" : undefined}
              onClick={mobile ? () => setMenuOpen(false) : undefined}
              className="workspace-nav-link"
            >
              {item.label}
            </Link>
          ))}
        </div>
      </div>
    ));

  return (
    <Dialog.Root open={menuOpen} onOpenChange={setMenuOpen}>
      <div className="stayboost-admin workspace-layout min-h-screen lg:grid lg:grid-cols-[240px_minmax(0,1fr)]">
        <a href="#customer-content" className="workspace-skip-link">
          Till sidans innehåll
        </a>
        <aside className="workspace-sidebar hidden lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col">
          <Link to="/app" className="workspace-wordmark">
            StayBoost<span aria-hidden="true">.</span>
          </Link>
          {propertyName && (
            <div className="workspace-property">
              <p className="break-words text-sm font-semibold">{propertyName}</p>
              {propertySlug && (
                <a
                  href={`/boka/${propertySlug}`}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-2 inline-flex min-h-9 items-center gap-2 text-xs font-medium text-ink/70 hover:text-ink"
                >
                  Öppna bokningssidan <ExternalLink size={13} aria-hidden="true" />
                </a>
              )}
            </div>
          )}
          <nav className="workspace-navigation flex-1 overflow-y-auto" aria-label="Sidnavigation">
            {navigation()}
          </nav>
          <div className="workspace-account">
            {propertyName && (
              <Link
                to="/app/installningar"
                hash="bokningsformular"
                className="workspace-secondary mb-3 w-full !px-2 !text-xs"
              >
                Redigera bokningsformulär
              </Link>
            )}
            <BillingPanel />
            {email && <p className="truncate px-2 text-xs text-ink/65">{email}</p>}
            <button
              type="button"
              onClick={onLogout}
              className="mt-1 min-h-11 w-full rounded-md px-2 text-left text-sm text-ink/70 hover:bg-black/5 hover:text-ink"
            >
              Logga ut
            </button>
          </div>
        </aside>

        <div className="min-w-0">
          <header className="workspace-mobile-header sticky top-0 z-40 lg:hidden">
            <div className="flex h-16 items-center gap-3 px-4">
              <Link to="/app" className="min-w-0">
                <span className="block text-xl font-bold tracking-tight">
                  StayBoost<span className="text-[#657800]">.</span>
                </span>
                {propertyName && (
                  <span className="block max-w-[240px] truncate text-xs text-ink/65">
                    {propertyName}
                  </span>
                )}
              </Link>
              <button
                type="button"
                aria-label="Öppna meny"
                aria-expanded={menuOpen}
                aria-haspopup="dialog"
                aria-controls="customer-navigation"
                onClick={openMenu}
                className="ml-auto grid h-11 w-11 shrink-0 place-items-center rounded-lg border border-line bg-white"
              >
                <Menu size={21} aria-hidden="true" />
              </button>
            </div>
          </header>

          <Dialog.Portal>
            <Dialog.Overlay className="fixed inset-0 z-50 bg-black/35 backdrop-blur-sm" />
            <Dialog.Content
              id="customer-navigation"
              aria-describedby={undefined}
              onCloseAutoFocus={(event) => {
                event.preventDefault();
                menuOpener.current?.focus();
              }}
              className="stayboost-admin workspace-menu fixed inset-x-0 top-0 z-50 max-h-[calc(100dvh-20px)] overflow-y-auto rounded-b-xl bg-white"
            >
              <div className="flex min-h-16 items-center justify-between border-b border-line px-5">
                <Dialog.Title className="!font-sans !text-lg !font-semibold">Meny</Dialog.Title>
                <Dialog.Close asChild>
                  <button
                    type="button"
                    aria-label="Stäng meny"
                    className="grid h-11 w-11 place-items-center rounded-lg hover:bg-black/5"
                  >
                    <X size={21} aria-hidden="true" />
                  </button>
                </Dialog.Close>
              </div>
              {propertyName && (
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
                  <p className="min-w-0 break-words text-sm font-semibold">{propertyName}</p>
                  {propertySlug && (
                    <a
                      href={`/boka/${propertySlug}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex min-h-11 items-center gap-2 text-sm underline underline-offset-4"
                    >
                      Bokningssida <ExternalLink size={14} aria-hidden="true" />
                    </a>
                  )}
                </div>
              )}
              <nav
                className="workspace-navigation grid grid-cols-2 gap-x-3 px-3 py-5"
                aria-label="Alla sidor"
              >
                {navigation(true)}
              </nav>
              <div className="border-t border-line px-5 py-3">
                {email && <p className="break-all text-xs text-ink/65">{email}</p>}
                <button
                  type="button"
                  onClick={onLogout}
                  className="min-h-11 w-full text-left text-sm font-medium"
                >
                  Logga ut
                </button>
              </div>
            </Dialog.Content>
          </Dialog.Portal>

          <nav
            className="demo-safe-bottom workspace-bottom-nav fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-line bg-white px-1 pt-1.5 lg:hidden"
            aria-label="Huvudnavigation"
          >
            {MOBILE_NAV.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                activeOptions={{ exact: item.to === "/app" }}
                aria-current={isActive(item.to) ? "page" : undefined}
                className="workspace-bottom-link"
              >
                {item.label}
              </Link>
            ))}
            <button
              type="button"
              aria-label="Öppna alla sidor"
              aria-expanded={menuOpen}
              aria-controls="customer-navigation"
              aria-haspopup="dialog"
              onClick={openMenu}
              className="workspace-bottom-link"
            >
              Mer
            </button>
          </nav>

          {propertyName && (
            <div className="workspace-toolbar sticky top-16 z-30 flex items-center justify-between gap-3 border-b border-line px-4 py-3 sm:px-7 lg:top-0">
              <form
                role="search"
                aria-label="Sök bokningar"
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
                <div className="relative min-w-0 max-w-lg flex-1">
                  <Search
                    size={16}
                    aria-hidden="true"
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink/55"
                  />
                  <input
                    ref={searchInput}
                    name="bookingQuery"
                    maxLength={200}
                    type="search"
                    required
                    aria-label="Sök på gäst, bokningsnummer eller boende"
                    placeholder="Gäst, bokningsnr eller boende"
                    className="h-11 w-full min-w-0 rounded-md border border-line bg-white pl-9 pr-3 text-sm"
                  />
                </div>
                <button type="submit" className="min-h-11 px-1 text-sm font-medium sm:px-3">
                  Sök
                </button>
              </form>
              <div className="hidden xl:block">
                <Link to="/app/installningar" hash="boenden" className="workspace-secondary">
                  Boenden & priser
                </Link>
              </div>
              <Link
                to="/app/bokningar"
                search={{ create: true }}
                className="workspace-primary shrink-0 !px-3 sm:!px-5"
              >
                Ny bokning
              </Link>
            </div>
          )}
          <main
            id="customer-content"
            tabIndex={-1}
            className="mx-auto w-full max-w-[1440px] px-4 pb-24 pt-6 sm:px-7 sm:py-8 lg:px-8 xl:px-10"
          >
            {pathname.startsWith("/app/installningar") ? <PlatformOwnerPanel /> : null}
            <BookingLookup.Provider value={{ query: lookup, clear: () => setLookup("") }}>
              {children}
            </BookingLookup.Provider>
          </main>
        </div>
      </div>
    </Dialog.Root>
  );
}
