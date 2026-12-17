import { copyToClipboard } from "@/lib/clipboard";
import { PropertyLinks } from "@/components/app/PropertyLinks";
import { SirvoyArchive } from "@/components/app/SirvoyArchive";
import { SirvoySourceRecords } from "@/components/app/SirvoySourceRecords";
import { BookingFormSettings } from "@/components/app/BookingFormSettings";
import { PartyPricing } from "@/components/app/PartyPricing";
import { UnitContentEditor } from "@/components/app/UnitContentEditor";
import { PropertyGuestInfoEditor } from "@/components/app/PropertyGuestInfoEditor";
import {
  cancellationPolicyIssue,
  propertySettingsPatch,
  receiptDetailsIssue,
} from "@/lib/property-guest-info-save";
import { CancellationTermsEditor } from "@/components/app/CancellationTermsEditor";
import { suggestedVatNumber } from "../../../supabase/functions/_shared/receipt";
import { projectUnitContent } from "../../../supabase/functions/_shared/unit-content";
import { SUPABASE_URL } from "@/lib/supabase-config";
import { BookingSettings } from "@/components/app/BookingSettings";
import { SubscriptionCard } from "@/components/app/SubscriptionCard";
import { StripeConnectCard } from "@/components/app/StripeConnectCard";
import { AdminHistory } from "@/components/app/AdminHistory";
import { sanitizedHttpsUrl } from "../../../supabase/functions/_shared/public-links";
import { createFileRoute } from "@tanstack/react-router";
import { Check, Copy, Eye, EyeOff, ImagePlus, MailOpen, MessageSquare, Plus } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  icalExportUrl,
  supabase,
  useProperty,
  useSession,
  type ChatMessage,
  type Property,
  type Unit,
} from "@/lib/supabase";

export const Route = createFileRoute("/app/installningar")({
  component: SettingsPage,
  head: () => ({ meta: [{ title: "Inställningar | StayBoost" }] }),
});

const SETTINGS_SECTIONS = [
  ["anlaggning", "Anläggning"],
  ["kvitton", "Kvitton och moms"],
  ["boenden", "Boenden"],
  ["bokningsinstallningar", "Bokningssida"],
  ["bokningsformular", "Bokningsformulär"],
  ["betalning", "Betalning"],
  ["abonnemang", "Abonnemang"],
  ["gastinfo", "Gästinfo"],
  ["hemsida", "Hemsida"],
  ["chatt", "Chatt"],
  ["import", "Import"],
] as const;

function SettingsPage() {
  const session = useSession();
  const { property, units, reload } = useProperty(session);
  const [form, setForm] = useState<Property | null>(null);
  const [saved, setSaved] = useState<"property" | "chat" | null>(null);
  const [webhookNotice, setWebhookNotice] = useState("");
  const goToSection = useCallback((id: string) => {
    const target = document.getElementById(id);
    if (!target) return;
    if (id === "import") target.querySelector("details")?.setAttribute("open", "");
    target.scrollIntoView({ block: "start" });
  }, []);
  const loadedProperty = form?.id;
  useEffect(() => {
    if (!loadedProperty) return;
    const jump = () => {
      const stripe = new URLSearchParams(window.location.search).get("stripe");
      const fromStripe = stripe === "return" || stripe === "refresh";
      goToSection(window.location.hash.slice(1) || (fromStripe ? "betalning" : ""));
    };
    const frame = window.requestAnimationFrame(jump);
    window.addEventListener("hashchange", jump);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("hashchange", jump);
    };
  }, [goToSection, loadedProperty]);
  const previous = useRef<Property | null>(null);
  const [newUnit, setNewUnit] = useState("");
  const [copiedFeed, setCopiedFeed] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);

  useEffect(() => {
    if (!property) return;
    const before = previous.current;
    previous.current = property;
    setForm((current) => {
      if (!current || before?.id !== property.id) return property;
      const edited = Object.entries(current).filter(
        ([k, v]) => JSON.stringify(v) !== JSON.stringify(before[k as keyof Property]),
      );
      return { ...property, ...Object.fromEntries(edited) };
    });
  }, [property]);

  const loadChat = useCallback(async () => {
    if (!supabase || !property) return;
    const { data } = await supabase
      .from("chat_messages")
      .select("*")
      .eq("property_id", property.id)
      .order("created_at", { ascending: false })
      .limit(20);
    setChatMessages((data as ChatMessage[]) ?? []);
  }, [property]);

  useEffect(() => {
    loadChat();
  }, [loadChat]);

  const markChatRead = async (id: string) => {
    if (!supabase) return;
    const read_at = new Date().toISOString();
    setChatMessages((ms) => ms.map((m) => (m.id === id ? { ...m, read_at } : m)));
    await supabase.from("chat_messages").update({ read_at }).eq("id", id);
  };

  if (!property || !form) return null;

  const set =
    (k: keyof Property) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setForm((f) => (f ? { ...f, [k]: e.target.value } : f));

  const save = async (section: "property" | "chat") => {
    if (!supabase) return;
    setActionError(null);
    if (
      section === "property" &&
      ![form.checkin_time, form.checkout_time].every((v) =>
        /^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(v),
      )
    ) {
      setActionError("Ange tider i 24-timmarsformat, till exempel 15:00.");
      return;
    }
    const id = form.id;
    const patch = propertySettingsPatch(form);
    const rawTermsUrl = (form.booking_terms_url ?? "").trim();
    const termsUrl = sanitizedHttpsUrl(rawTermsUrl);
    if (section === "property" && rawTermsUrl && !termsUrl) {
      setActionError(
        "Ange en giltig https-länk till boendets bokningsvillkor, utan inloggningsuppgifter i länken.",
      );
      return;
    }
    patch.booking_terms_url = termsUrl;
    const receiptIssue = receiptDetailsIssue(form) ?? cancellationPolicyIssue(form);
    if (section === "property" && receiptIssue) {
      setActionError(receiptIssue);
      return;
    }
    const { error } = await supabase
      .from("properties")
      .update(
        Object.fromEntries(
          Object.entries(patch).filter(([key]) => key.startsWith("chat_") === (section === "chat")),
        ),
      )
      .eq("id", id);
    if (error) {
      setActionError(`Kunde inte spara anläggningen: ${error.message}`);
      return;
    }
    setSaved(section);
    setTimeout(() => setSaved((current) => (current === section ? null : current)), 2000);
    reload();
  };

  const addUnit = async () => {
    if (!supabase || !newUnit.trim()) return;
    setActionError(null);
    const { error } = await supabase.from("units").insert({
      property_id: property.id,
      name: newUnit.trim(),
      sort_order: units.length,
      max_guests: 2,
    });
    if (error) {
      setActionError(`Kunde inte lägga till boendet: ${error.message}`);
      return;
    }
    setNewUnit("");
    reload();
  };

  const updateUnit = async (id: string, patch: Partial<Unit>) => {
    if (!supabase) return false;
    setActionError(null);
    const { error } = await supabase.from("units").update(patch).eq("id", id);
    if (error) {
      setActionError(`Kunde inte spara boendet: ${error.message}`);
      return false;
    }
    reload();
    return true;
  };

  const removeUnit = async (id: string, name: string) => {
    if (!supabase) return;
    if (
      window.prompt(
        `Boendet tas bort permanent. Skriv boendets namn (${name}) för att fortsätta.`,
      ) !== name
    )
      return;
    setActionError(null);
    const { error } = await supabase.from("units").delete().eq("id", id);
    if (error) {
      setActionError(
        error.message.includes("unit_has_bookings")
          ? "Boendet har bokningar och kan inte tas bort. Använd Dolt för att stoppa nya bokningar och behålla historiken."
          : "Boendet kunde inte tas bort.",
      );
      return;
    }
    reload();
  };

  const copyFeed = (id: string, url: string) => {
    navigator.clipboard.writeText(url);
    setCopiedFeed(id);
    setTimeout(() => setCopiedFeed(null), 1500);
  };

  return (
    <div className="workspace-settings mx-auto max-w-4xl">
      <div>
        <h1 className="mt-2 font-[Fraunces] text-3xl font-semibold">Inställningar</h1>
        <p className="mt-1 text-[14px] text-[color:var(--ink)]/60">
          All information här används i bokningsmotorn, gästsidan och automatiska utskick.
        </p>
      </div>

      <nav
        aria-label="Delar av inställningar"
        className="sticky top-[125px] z-20 border-y border-line bg-white py-1 lg:top-[61px]"
      >
        <select
          className="min-h-11 w-full rounded-lg px-3 text-base font-medium md:hidden"
          aria-label="Hoppa till en del av inställningarna"
          value=""
          onChange={(event) => {
            const id = event.target.value;
            if (window.location.hash === "#" + id) goToSection(id);
            else window.location.hash = id;
          }}
        >
          <option value="" disabled>
            Hoppa till en inställning
          </option>
          {SETTINGS_SECTIONS.map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
        <div className="hidden flex-wrap gap-1 md:flex">
          {SETTINGS_SECTIONS.map(([id, label]) => (
            <a
              key={id}
              href={"#" + id}
              onClick={() => goToSection(id)}
              className="inline-flex min-h-11 items-center rounded-[13px] border border-[#e8e5d9] bg-[#fffdf4] px-3 text-sm font-medium hover:bg-[#ffe36e] focus-visible:bg-[#ffe36e]"
            >
              {label}
            </a>
          ))}
        </div>
      </nav>
      <SubscriptionCard />
      <div id="betalning" className="pt-4">
        <h2 className="text-lg font-semibold">Betalning och utbetalningar</h2>
        <StripeConnectCard propertyId={property.id} />
      </div>

      {actionError && (
        <div className="mt-5 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-[14px] text-red-700">
          {actionError}
        </div>
      )}

      <BookingFormSettings key={property.id} property={property} onSaved={reload} />
      <BookingSettings
        key={`${property.id}-${property.booking_enabled}-${property.max_stay}-${property.contact_email}`}
        property={property}
        onSaved={reload}
      />
      <section id="anlaggning" className="card-surface mt-6 space-y-4 p-6">
        <h2 className="text-[16px] font-bold">Anläggning</h2>
        <Field label="Namn">
          <input value={form.name} onChange={set("name")} className="inp" />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Incheckning från">
            <input
              type="text"
              aria-label="Incheckning från, timmar och minuter"
              maxLength={5}
              placeholder="15:00"
              value={(form.checkin_time ?? "").slice(0, 5)}
              onChange={set("checkin_time")}
              className="inp"
            />
          </Field>
          <Field label="Utcheckning senast">
            <input
              type="text"
              aria-label="Utcheckning senast, timmar och minuter"
              maxLength={5}
              placeholder="11:00"
              value={(form.checkout_time ?? "").slice(0, 5)}
              onChange={set("checkout_time")}
              className="inp"
            />
          </Field>
        </div>
        <Field label="Adress till bokningssidan">
          <input
            value={form.slug ?? ""}
            onChange={(e) =>
              setForm((f) =>
                f ? { ...f, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-") } : f,
              )
            }
            className="inp"
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nätverksnamn (wifi)">
            <input value={form.wifi_name ?? ""} onChange={set("wifi_name")} className="inp" />
          </Field>
          <Field label="Lösenord (wifi)">
            <input
              value={form.wifi_password ?? ""}
              onChange={set("wifi_password")}
              className="inp"
            />
          </Field>
        </div>
        <Field label="Länk till boendets bokningsvillkor">
          <input
            type="url"
            value={form.booking_terms_url ?? ""}
            onChange={set("booking_terms_url")}
            placeholder="https://din-hemsida.se/bokningsvillkor"
            className="inp"
          />
          <p className="mt-1 text-xs text-ink/60">
            Villkoren visas för gästen innan bokningen slutförs. Använd boendets egna villkor för
            vistelse, betalning och avbokning.
          </p>
          {sanitizedHttpsUrl(form.booking_terms_url) && (
            <a
              href={sanitizedHttpsUrl(form.booking_terms_url)!}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 inline-block text-xs underline"
            >
              Öppna bokningsvillkoren →
            </a>
          )}
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Kontakttelefon">
            <input
              value={form.contact_phone ?? ""}
              onChange={set("contact_phone")}
              className="inp"
            />
          </Field>
          <Field label="Recensionslänk">
            <input value={form.review_url ?? ""} onChange={set("review_url")} className="inp" />
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Swish-nummer">
            <input
              value={form.swish_number ?? ""}
              onChange={set("swish_number")}
              placeholder="123 456 7890"
              className="inp"
            />
          </Field>
          <Field label="Reservera obetald Swish-bokning (minuter)">
            <input
              type="number"
              min={15}
              max={1440}
              value={form.swish_hold_minutes}
              onChange={(e) =>
                setForm((f) =>
                  f
                    ? {
                        ...f,
                        swish_hold_minutes: Math.min(
                          1440,
                          Math.max(15, Number(e.target.value) || 60),
                        ),
                      }
                    : f,
                )
              }
              className="inp"
            />
          </Field>
        </div>
        {Object.hasOwn(form, "accommodation_vat_rate") && (
          <div id="kvitton" className="space-y-4 border-t border-[color:var(--line)] pt-4">
            <div>
              <h3 className="text-[15px] font-bold">Kvitton och moms</h3>
              <p className="mt-1 text-xs text-ink/60">
                Gäster som betalat med kort eller Swish får ett kvitto på gästsidan när
                företagsnamn, organisationsnummer och momsregistreringsnummer är ifyllda. Samma
                uppgifter används i exporten till bokföringen.
              </p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Företagsnamn på kvittot">
                <input
                  value={form.legal_name ?? ""}
                  onChange={set("legal_name")}
                  placeholder="Aurora Media AB"
                  className="inp"
                />
              </Field>
              <Field label="Organisationsnummer">
                <input
                  value={form.org_number ?? ""}
                  onChange={set("org_number")}
                  placeholder="559272-0220"
                  className="inp"
                />
              </Field>
              <Field label="Momsregistreringsnummer">
                <input
                  value={form.vat_number ?? ""}
                  onChange={set("vat_number")}
                  placeholder={suggestedVatNumber(form.org_number) ?? "SE559272022001"}
                  className="inp"
                />
                {!form.vat_number && suggestedVatNumber(form.org_number) && (
                  <button
                    type="button"
                    className="mt-1 text-xs underline"
                    onClick={() =>
                      setForm((f) =>
                        f ? { ...f, vat_number: suggestedVatNumber(f.org_number) } : f,
                      )
                    }
                  >
                    Använd {suggestedVatNumber(form.org_number)}
                  </button>
                )}
              </Field>
              <Field label="Moms på logi">
                <select
                  value={form.accommodation_vat_rate ?? 12}
                  onChange={(e) =>
                    setForm((f) =>
                      f
                        ? {
                            ...f,
                            accommodation_vat_rate: Number(e.target.value) as 0 | 12 | 25,
                          }
                        : f,
                    )
                  }
                  className="inp"
                >
                  <option value={12}>12 % (logi)</option>
                  <option value={25}>25 %</option>
                  <option value={0}>0 % (ej momspliktig)</option>
                </select>
              </Field>
            </div>
            <Field label="Adress på kvittot">
              <textarea
                value={form.legal_address ?? ""}
                onChange={set("legal_address")}
                rows={2}
                placeholder="Gatuadress, postnummer och ort"
                className="inp"
              />
            </Field>
            <p className="text-xs text-ink/60">
              Tillval utan angiven moms redovisas med 25 %. Ange rätt momssats på varje tillval
              under Tillval.
            </p>
          </div>
        )}
        {Object.hasOwn(form, "cancellation_policy") && (
          <CancellationTermsEditor
            propertyId={form.id}
            policy={form.cancellation_policy ?? null}
            onChange={(cancellation_policy) =>
              setForm((f) => (f ? { ...f, cancellation_policy } : f))
            }
          />
        )}
        <button
          onClick={() => void save("property")}
          className="btn-primary !rounded-xl !px-5 !py-2.5 text-[14px]"
        >
          {saved === "property" ? "Sparat" : "Spara anläggningen"}
        </button>
      </section>

      <div id="gastinfo">
        <PropertyGuestInfoEditor
          key={`guest-info:${session?.user.id}:${property.id}`}
          property={property}
          onSaved={(snapshot) =>
            setForm((current) =>
              current?.id === property.id && current.owner_id === property.owner_id
                ? { ...current, ...snapshot }
                : current,
            )
          }
        />
      </div>
      <PropertyLinks
        key={property.id}
        name={property.name}
        slug={property.slug}
        enabled={Boolean(property.booking_enabled)}
      />

      {/* Chatt-widget */}
      <div id="chatt" className="card-surface mt-5 p-6">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-[15px] font-bold">Chatt på din hemsida</h2>
            <p className="mt-1 text-[13px] leading-relaxed text-[color:var(--ink)]/55">
              Besökare lämnar ett meddelande i en diskret widget — det landar i din inkorg här och
              mejlas till dig. Slå på, designa och klistra in snippeten på din hemsida.
            </p>
          </div>
          <button
            onClick={() => setForm((f) => (f ? { ...f, chat_enabled: !f.chat_enabled } : f))}
            role="switch"
            aria-checked={form.chat_enabled}
            aria-label="Visa chatt på hemsidan"
            title={form.chat_enabled ? "Aktiverad" : "Avstängd"}
            className={`relative h-6 w-11 shrink-0 rounded-full transition ${form.chat_enabled ? "bg-[color:var(--forest)]" : "bg-[color:var(--ink)]/20"}`}
          >
            <span
              className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${form.chat_enabled ? "left-[22px]" : "left-0.5"}`}
            />
          </button>
        </div>

        <button onClick={() => void save("chat")} className="btn-primary mt-3">
          {saved === "chat" ? "Sparat" : "Spara chattinställningar"}
        </button>
        {form.chat_enabled && (
          <div className="mt-5 grid gap-5 sm:grid-cols-[1fr_240px]">
            {/* Inställningar */}
            <div className="space-y-3.5">
              <Field label="Meddelanden mejlas till">
                <input
                  value={form.chat_email ?? ""}
                  onChange={set("chat_email")}
                  placeholder="info@auroramedia.se"
                  type="email"
                  className="inp"
                />
              </Field>
              <Field label="Rubrik">
                <input value={form.chat_title} onChange={set("chat_title")} className="inp" />
              </Field>
              <Field label="Hälsning">
                <textarea
                  value={form.chat_greeting}
                  onChange={set("chat_greeting")}
                  rows={2}
                  className="inp resize-none"
                />
              </Field>
              <div className="grid grid-cols-2 gap-4">
                <Field label="Knapp-text">
                  <input
                    value={form.chat_button_label}
                    onChange={set("chat_button_label")}
                    className="inp"
                  />
                </Field>
                <Field label="Placering">
                  <select
                    value={form.chat_position}
                    onChange={(e) =>
                      setForm((f) =>
                        f ? { ...f, chat_position: e.target.value as "right" | "left" } : f,
                      )
                    }
                    className="inp"
                  >
                    <option value="right">Nere till höger</option>
                    <option value="left">Nere till vänster</option>
                  </select>
                </Field>
              </div>
              <Field label="Färg">
                <div className="flex items-center gap-2.5">
                  <input
                    type="color"
                    value={form.chat_color}
                    onChange={set("chat_color")}
                    className="h-10 w-12 cursor-pointer rounded-lg border border-[color:var(--line)] bg-white p-1"
                  />
                  <input
                    value={form.chat_color}
                    onChange={(e) =>
                      setForm((f) =>
                        f && /^#[0-9a-fA-F]{0,6}$/.test(e.target.value)
                          ? { ...f, chat_color: e.target.value }
                          : f,
                      )
                    }
                    className="inp flex-1 font-mono"
                  />
                </div>
              </Field>
            </div>

            {/* Live-förhandsvisning */}
            <div>
              <p className="mb-1.5 text-[12px] font-semibold uppercase tracking-wide text-[color:var(--ink)]/55">
                Så ser det ut
              </p>
              <ChatPreview form={form} />
              <p className="mt-1.5 text-[11px] text-[color:var(--ink)]/45">
                Uppdateras direkt medan du ändrar.
              </p>
            </div>
          </div>
        )}

        {form.chat_enabled && (
          <div className="mt-5 border-t border-[color:var(--line)] pt-4">
            <label className="text-[12px] font-semibold uppercase tracking-wide text-[color:var(--ink)]/55">
              Klistra in på din hemsida (före &lt;/body&gt;)
            </label>
            <textarea
              readOnly
              rows={2}
              onFocus={(e) => e.target.select()}
              value={`<script src="${typeof window !== "undefined" ? window.location.origin : ""}/chat-widget.js" data-api="${SUPABASE_URL.replace(/\/$/, "")}/functions/v1/chat-message" data-slug="${form.slug}" async></script>`}
              className="inp mt-1.5 resize-none !bg-[color:var(--bg)] font-mono text-[11px]"
            />
          </div>
        )}

        {/* Inkorg */}
        {form.chat_enabled && chatMessages.length > 0 && (
          <div className="mt-5 border-t border-[color:var(--line)] pt-4">
            <p className="text-[12px] font-semibold uppercase tracking-wide text-[color:var(--ink)]/55">
              Inkorg ({chatMessages.filter((m) => !m.read_at).length} olästa)
            </p>
            <div className="mt-2 divide-y divide-[color:var(--line)]">
              {chatMessages.map((m) => (
                <div key={m.id} className={`py-3 ${m.read_at ? "opacity-55" : ""}`}>
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="text-[14px] font-semibold">
                      {m.visitor_name ?? m.visitor_email}
                      {!m.emailed && (
                        <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                          Ej mejlad
                        </span>
                      )}
                    </p>
                    <span className="shrink-0 text-[11px] text-[color:var(--ink)]/45">
                      {new Date(m.created_at).toLocaleString("sv-SE", {
                        day: "numeric",
                        month: "short",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[12px] text-[color:var(--ink)]/50">{m.visitor_email}</p>
                  <p className="mt-1 whitespace-pre-line text-[14px] leading-relaxed text-[color:var(--ink)]/75">
                    {m.message}
                  </p>
                  <div className="mt-1.5 flex gap-3">
                    <a
                      href={`mailto:${m.visitor_email}?subject=Sv: Chatt via hemsidan`}
                      className="text-[12px] font-semibold text-[color:var(--brass)] hover:underline"
                    >
                      Svara via mejl →
                    </a>
                    {!m.read_at && (
                      <button
                        onClick={() => markChatRead(m.id)}
                        className="flex items-center gap-1 text-[12px] font-medium text-[color:var(--ink)]/50 hover:text-[color:var(--ink)]"
                      >
                        <MailOpen size={12} /> Markera läst
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <section id="boenden" className="mt-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="eyebrow">Boenden</p>
            <h2 className="mt-2 font-[Fraunces] text-2xl font-semibold">Tält, stugor och rum</h2>
            <p className="mt-1 text-[13px] text-[color:var(--ink)]/55">
              Maxgäster styr exakt hur många som går att boka i respektive boende.
            </p>
          </div>
          <div className="flex w-full gap-2 sm:w-auto">
            <input
              value={newUnit}
              onChange={(e) => setNewUnit(e.target.value)}
              placeholder="Nytt boende"
              className="inp flex-1 sm:w-64"
            />
            <button
              onClick={addUnit}
              disabled={!newUnit.trim()}
              className="btn-primary !rounded-xl !px-4 !py-2.5 text-[13px] disabled:opacity-40"
            >
              <Plus size={15} /> Lägg till
            </button>
          </div>
        </div>

        <div className="mt-5 space-y-5">
          {units.map((u) => (
            <article
              key={u.id}
              className={`card-surface overflow-hidden ${u.active ? "" : "opacity-70"}`}
            >
              <div className="grid gap-0 md:grid-cols-[220px_1fr]">
                <div className="relative min-h-48 bg-[color:var(--bg)]">
                  {(projectUnitContent(u, property.id, SUPABASE_URL).gallery[0]?.url ??
                  u.image_url) ? (
                    <img
                      src={
                        projectUnitContent(u, property.id, SUPABASE_URL).gallery[0]?.url ??
                        u.image_url ??
                        undefined
                      }
                      alt={u.name}
                      className="h-full min-h-48 w-full object-cover"
                    />
                  ) : (
                    <div className="grid h-full min-h-48 place-items-center text-[color:var(--ink)]/30">
                      <ImagePlus size={30} />
                    </div>
                  )}
                </div>

                <div className="p-5">
                  <div className="flex items-start gap-3">
                    <div className="min-w-0 flex-1">
                      <h3 className="text-[16px] font-semibold">{u.name}</h3>
                    </div>
                    <button
                      onClick={() => updateUnit(u.id, { active: !u.active })}
                      className={`flex shrink-0 items-center gap-1.5 rounded-full px-3 py-2 text-[12px] font-semibold ${u.active ? "bg-emerald-100 text-emerald-800" : "bg-[color:var(--bg)] text-[color:var(--ink)]/55"}`}
                      title={u.active ? "Visas i bokningsmotorn" : "Dolt från bokningsmotorn"}
                    >
                      {u.active ? <Eye size={14} /> : <EyeOff size={14} />}
                      {u.active ? "Aktivt" : "Dolt"}
                    </button>
                    <button
                      onClick={() => removeUnit(u.id, u.name)}
                      className="inline-flex min-h-11 shrink-0 items-center px-2 text-sm text-[color:var(--ink)]/40 hover:bg-red-50 hover:text-red-600"
                      aria-label={`Ta bort ${u.name}`}
                    >
                      Ta bort
                    </button>
                  </div>

                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    <Field label="Egen incheckningsinstruktion">
                      <textarea
                        defaultValue={u.checkin_instructions ?? ""}
                        rows={3}
                        onBlur={(e) =>
                          e.target.value !== (u.checkin_instructions ?? "") &&
                          updateUnit(u.id, { checkin_instructions: e.target.value.trim() || null })
                        }
                        placeholder="Exempel: Tältet ligger längst till vänster."
                        className="inp resize-none"
                      />
                    </Field>
                  </div>

                  <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
                    <NumberField
                      label="Max gäster"
                      value={u.max_guests}
                      min={1}
                      max={20}
                      onSave={(n) => updateUnit(u.id, { max_guests: n })}
                    />
                    <NumberField
                      label="Storlek m²"
                      value={u.size_sqm ?? 0}
                      min={0}
                      max={999}
                      decimals
                      onSave={(n) => updateUnit(u.id, { size_sqm: n > 0 ? n : null })}
                    />
                    <NumberField
                      label="Baspris/natt"
                      value={u.base_price}
                      min={0}
                      max={100000}
                      onSave={(n) => updateUnit(u.id, { base_price: n })}
                    />
                    <NumberField
                      label="Städavgift"
                      value={u.cleaning_fee}
                      min={0}
                      max={100000}
                      onSave={(n) => updateUnit(u.id, { cleaning_fee: n })}
                    />
                    <NumberField
                      label="Helgpåslag %"
                      value={u.weekend_pct}
                      min={0}
                      max={500}
                      onSave={(n) => updateUnit(u.id, { weekend_pct: n })}
                    />
                    <NumberField
                      label="Min nätter"
                      value={u.min_stay}
                      min={1}
                      max={30}
                      onSave={(n) => updateUnit(u.id, { min_stay: n })}
                    />
                    <Field label="Portkod">
                      <input
                        defaultValue={u.door_code ?? ""}
                        onBlur={(e) =>
                          e.target.value !== (u.door_code ?? "") &&
                          updateUnit(u.id, { door_code: e.target.value.trim() || null })
                        }
                        className="inp"
                      />
                    </Field>
                    <Field label="Sirvoy rums-id/namn">
                      <input
                        defaultValue={u.external_ref ?? ""}
                        onBlur={(e) =>
                          e.target.value !== (u.external_ref ?? "") &&
                          updateUnit(u.id, { external_ref: e.target.value.trim() || null })
                        }
                        className="inp"
                      />
                    </Field>
                  </div>

                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <Field label="Bäddar">
                      <input
                        defaultValue={u.bed_description ?? ""}
                        onBlur={(e) =>
                          e.target.value !== (u.bed_description ?? "") &&
                          updateUnit(u.id, { bed_description: e.target.value.trim() || null })
                        }
                        placeholder="Dubbelsäng 180 cm + extrasäng"
                        className="inp"
                      />
                    </Field>
                    <Field label="Faciliteter, separera med kommatecken">
                      <input
                        defaultValue={(u.amenities ?? []).join(", ")}
                        onBlur={(e) => {
                          const amenities = e.target.value
                            .split(",")
                            .map((x) => x.trim())
                            .filter(Boolean);
                          if (amenities.join("|") !== (u.amenities ?? []).join("|"))
                            updateUnit(u.id, { amenities });
                        }}
                        placeholder="El, kylskåp, handdukar, grill"
                        className="inp"
                      />
                    </Field>
                  </div>

                  <div className="mt-4">
                    <PartyPricing key={`${u.id}-${u.max_guests}`} unit={u} onSaved={reload} />
                  </div>

                  <UnitContentEditor unit={u} onSaved={reload} />

                  <button
                    onClick={() => copyFeed(`${u.id}-booking`, icalExportUrl(u, "booking"))}
                    className="mt-3 flex items-center gap-1.5 text-[12px] font-medium text-[color:var(--brass)] hover:underline"
                  >
                    {copiedFeed === `${u.id}-booking` ? <Check size={13} /> : <Copy size={13} />}
                    {copiedFeed === `${u.id}-booking`
                      ? "Booking.com-länk kopierad"
                      : "Kopiera iCal-länk till Booking.com"}
                  </button>
                  <p className="mt-1 text-[12px] text-[color:var(--ink)]/60">
                    Booking.com-länken undantar bokningar med bekräftat ursprung i Booking.com, så
                    att de inte skickas tillbaka som nya spärrar. iCal överför upptagna datum och
                    uppdateras med fördröjning.
                  </p>
                  <button
                    onClick={() => copyFeed(`${u.id}-airbnb`, icalExportUrl(u, "airbnb"))}
                    className="mt-3 flex items-center gap-1.5 text-[12px] font-medium text-[color:var(--brass)] hover:underline"
                  >
                    {copiedFeed === `${u.id}-airbnb` ? <Check size={13} /> : <Copy size={13} />}
                    {copiedFeed === `${u.id}-airbnb`
                      ? "Airbnb-länk kopierad"
                      : "Kopiera iCal-länk till Airbnb"}
                  </button>
                  <p className="mt-1 text-[12px] text-[color:var(--ink)]/60">
                    Airbnb-länken undantar bokningar med bekräftat ursprung i Airbnb, så att de inte
                    skickas tillbaka som nya spärrar. iCal överför upptagna datum och uppdateras med
                    fördröjning.
                  </p>
                  <button
                    onClick={() => copyFeed(`${u.id}-all`, icalExportUrl(u))}
                    className="mt-2 flex items-center gap-1.5 text-[12px] font-medium text-[color:var(--brass)] hover:underline"
                  >
                    {copiedFeed === `${u.id}-all` ? <Check size={13} /> : <Copy size={13} />}
                    {copiedFeed === `${u.id}-all`
                      ? "Exportlänk kopierad"
                      : "Kopiera allmän iCal-länk (alla bokningar)"}
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>

      <AdminHistory propertyId={property.id} />
      <div id="import">
        <details className="card-surface mt-6 p-4">
          <summary className="cursor-pointer font-semibold">Importhistorik från Sirvoy</summary>{" "}
          <SirvoySourceRecords propertyId={property.id} />
          <SirvoyArchive propertyId={property.id} />
        </details>
      </div>
      <section className="card-surface mt-8 p-6">
        <h2 className="text-[16px] font-bold">Sirvoy-koppling</h2>
        <p className="mt-1 text-[13px] leading-relaxed text-[color:var(--ink)]/55">
          Kopiera bara länken om du fortfarande använder Sirvoy. Den innehåller en hemlig nyckel.
          Dela den inte med gäster.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <code className="break-all text-sm">sirvoy-webhook?token=••••••••</code>
          <button
            type="button"
            className="btn-ghost min-h-11"
            disabled={!property.sirvoy_webhook_token}
            onClick={async () => {
              const ok = await copyToClipboard(
                SUPABASE_URL.replace(/\/$/, "") +
                  "/functions/v1/sirvoy-webhook?token=" +
                  encodeURIComponent(property.sirvoy_webhook_token),
              );
              setWebhookNotice(
                ok
                  ? "Länken har kopierats."
                  : "Det gick inte att kopiera. Kontrollera webbläsarens behörigheter.",
              );
            }}
          >
            Kopiera hemlig länk
          </button>
        </div>
        <p role="status" className="text-sm">
          {webhookNotice}
        </p>
      </section>
    </div>
  );
}

function NumberField({
  label,
  value,
  min,
  max,
  decimals = false,
  onSave,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  decimals?: boolean;
  onSave: (value: number) => void;
}) {
  return (
    <Field label={label}>
      <input
        type="number"
        min={min}
        max={max}
        step={decimals ? 0.1 : 1}
        defaultValue={value}
        onBlur={(e) => {
          const parsed = decimals ? Number(e.target.value) : Math.round(Number(e.target.value));
          const next = Math.min(max, Math.max(min, Number.isFinite(parsed) ? parsed : min));
          if (next !== value) onSave(next);
        }}
        className="inp"
      />
    </Field>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="text-[11px] font-semibold uppercase tracking-wide text-[color:var(--ink)]/50">
        {label}
      </span>
      <span className="mt-1.5 block">{children}</span>
    </label>
  );
}

/** Mini-mock av widgeten — speglar inställningarna i realtid. */
function ChatPreview({ form }: { form: Property }) {
  const side = form.chat_position === "left" ? "left-3" : "right-3";
  return (
    <div className="relative h-[230px] overflow-hidden rounded-xl bg-[#FAFAF8] ring-1 ring-[color:var(--line)]">
      {/* Mini-panel */}
      <div
        className={`absolute bottom-16 ${side} w-[200px] overflow-hidden rounded border border-[#E7E7E1] bg-[#FAFAF8]`}
      >
        <div className="border-b border-[#E7E7E1] px-3.5 py-2.5">
          <p className="truncate text-[12px] font-semibold text-[#1B1B19]">
            {form.chat_title || "Chatta med oss"}
          </p>
          <p className="mt-0.5 line-clamp-2 text-[10px] leading-snug text-[#8B8B85]">
            {form.chat_greeting}
          </p>
        </div>
        <div className="px-3.5 py-3">
          <div className="border-b border-[#E7E7E1] pb-1.5 text-[10px] text-[#8B8B85]">
            Din e-post
          </div>
          <div className="mt-2 border-b border-[#E7E7E1] pb-1.5 text-[10px] text-[#8B8B85]">
            Ditt meddelande…
          </div>
          <div
            className="mt-2.5 rounded-full py-1.5 text-center text-[10px] font-semibold text-white"
            style={{ background: form.chat_color }}
          >
            {form.chat_button_label || "Skicka"}
          </div>
        </div>
      </div>
      {/* Bubbla */}
      <div
        className={`absolute bottom-3 ${side} grid h-10 w-10 place-items-center rounded-full text-white shadow-sm`}
        style={{ background: form.chat_color }}
      >
        <MessageSquare size={16} />
      </div>
    </div>
  );
}
