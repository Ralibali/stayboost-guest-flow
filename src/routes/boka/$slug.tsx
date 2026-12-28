import { readSharedStay } from "@/lib/booking-gaps";
import { PropertyShowcase } from "@/components/booking/PropertyShowcase";
import { wantsPropertyPage } from "@/lib/property-page";
import {
  bookingForm,
  readGuestFields,
  type BookingForm,
} from "../../../supabase/functions/_shared/booking-form";
import { SUPABASE_URL } from "@/lib/supabase-config";
import { ResumePayment } from "@/components/guest/ResumePayment";
import { BookingContact } from "@/components/BookingContact";
import { BookingBar, type BookingBarState } from "@/components/booking/BookingBar";
import { BookingProgress } from "@/components/booking/BookingProgress";
import "@/components/booking/guest-booking.css";
import { ExtrasList } from "@/components/booking/ExtrasList";
import { glampingAmenities } from "@/lib/glamping-amenities";
import { CountryPicker } from "@/components/booking/CountryPicker";
import { GuestPicker } from "@/components/booking/GuestPicker";
import { StayCalendar } from "@/components/booking/StayCalendar";
import { StayOptions } from "@/components/booking/StayOptions";
import { PriceLines, StaySummary, type ChosenAddon } from "@/components/booking/StaySummary";
import { StepCard } from "@/components/booking/StepCard";
import {
  localizedUnitText,
  unitDisplayImages,
} from "../../../supabase/functions/_shared/unit-content";
import { partyLabels } from "@/lib/party-i18n";
import {
  BookingOfferError,
  bookingDatesAvailable,
  bookingOfferNeedsRefresh,
  fetchBookingOffer,
  reconcileBookingAddonQuantities,
  bookingAddonAvailable,
  bookingAddonAvailableForUnit,
  type BookingContactInfo,
  type EngineData,
  type EngineUnit,
} from "@/lib/booking-offer";
import { normalizeGuestPhone } from "../../../supabase/functions/_shared/guest-contact";
import { localizedAddonText } from "../../../supabase/functions/_shared/addon-content";
import {
  effectiveCheckinTime,
  protectionDeadline,
  stockholmDay,
} from "../../../supabase/functions/_shared/guest-stay";
import { guestAgreementLinks } from "../../../supabase/functions/_shared/guest-agreement";
import { parseCancellationPolicy } from "../../../supabase/functions/_shared/cancellation";
import { policyTermLines } from "@/lib/cancellation-text";
import { getGuestStrings } from "@/lib/guest-i18n";
import {
  discountAmount,
  isDiscountRule,
  normalizeDiscountCode,
  type DiscountRule,
} from "../../../supabase/functions/_shared/discount";
import { Link, createFileRoute } from "@tanstack/react-router";
import { AnimatePresence, motion } from "framer-motion";
import { Check, ChevronDown, Copy, CreditCard, Loader2, LockKeyhole } from "lucide-react";
import { useCallback, useEffect, useId, useMemo, useRef, useState, type Ref } from "react";
import { LOCALES, LANGS, detectLang, getStrings, persistLang, type Lang } from "@/lib/boka-i18n";
import { bookingExtraStrings, type ExtraStrings } from "@/lib/booking-extra-i18n";
import { flowStrings } from "@/lib/booking-flow-i18n";
import { addIsoDays, type StaySuggestion } from "@/lib/booking-search";
import {
  BOOKING_COLORS as C,
  bookingAccent,
  formatDay,
  formatKr,
  formatRange,
} from "@/lib/booking-theme";
import {
  createStayPlanner,
  daysBetween,
  lowestTotal,
  monthsBetween,
  partyComplete,
  planCalendar,
  stayAvailable,
  stayOffers,
} from "@/lib/stay-planner";
import {
  partySize,
  type BookingParty,
  type StayQuote,
} from "../../../supabase/functions/_shared/pricing";
import {
  checkoutReturnKind,
  siteTakesCancelledReturn,
  bookingLanguage,
  extraAddedEvent,
  GOGLAMPING_PROPERTY_SLUG,
  glampingEmbedTarget,
  isGlampingProperty,
  isHostedStripeCheckout,
  siteTakesPaidReturn,
  type EmbedEvent,
} from "@/lib/glamping-embed";
import {
  type ClosedPaymentStatus,
  canStoreCheckoutReturn,
  followPaidReturn,
  frameStorage,
  guestPaymentStatus,
  saveCheckoutReturn,
} from "@/lib/checkout-return";
import { useEmbedBar, useEmbedViewport, useGlampingEmbedFrame } from "@/lib/use-glamping-embed";
import { useStepHistory } from "@/lib/use-step-history";
import { openConsentSettings } from "@/lib/statisticsConsent";
import { copyToClipboard } from "@/lib/clipboard";

export const Route = createFileRoute("/boka/$slug")({
  component: PublicBookingPage,
  head: () => ({
    meta: [
      { title: "Boka din vistelse | StayBoost" },
      { name: "robots", content: "noindex, follow" },
    ],
  }),
});

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const FUNCTIONS_BASE = SUPABASE_URL.replace(/\/$/, "");
const isoToday = () => stockholmDay();

const STEPS = ["dates", "stay", "extras", "details"] as const;
type Step = (typeof STEPS)[number];

/** Keeps a party within what the largest accommodation sleeps. */
function fitParty(party: BookingParty, maxGuests: number, withChildren: boolean): BookingParty {
  const adults = Math.max(1, Math.min(party.adults, maxGuests));
  const childrenAges = withChildren
    ? party.childrenAges.slice(0, Math.max(0, maxGuests - adults))
    : [];
  return { adults, childrenAges };
}

function PublicBookingPage() {
  const { slug } = Route.useParams();
  const glampingProperty = isGlampingProperty(slug, GOGLAMPING_PROPERTY_SLUG);
  const embedTarget =
    typeof document === "undefined"
      ? null
      : glampingEmbedTarget(
          slug,
          GOGLAMPING_PROPERTY_SLUG,
          window.location.search,
          document.referrer,
        );
  const scrollParent = useGlampingEmbedFrame(embedTarget);
  const viewport = useEmbedViewport();
  // Layout switches after hydration so server and client markup stay identical.
  const [embedded, setEmbedded] = useState(false);
  useEffect(() => setEmbedded(Boolean(embedTarget)), [embedTarget]);
  // A framed page is sized to its content by the parent; viewport units would
  // otherwise keep the frame from ever shrinking.
  const screenHeight = embedded ? "min-h-[560px]" : "min-h-screen";
  const [lang, setLangState] = useState<Lang>("sv");

  useEffect(() => {
    const requested = bookingLanguage(window.location.search);
    setLangState(requested ?? detectLang());
  }, []);
  const t = getStrings(lang);
  const g = getGuestStrings(lang);
  const x = bookingExtraStrings(lang);
  const f = flowStrings(lang);
  const locale = LOCALES[lang];
  const setLang = (next: Lang) => {
    setLangState(next);
    persistLang(next);
  };

  const dateLong = (value: string) => formatDay(value, locale);
  const fmtKr = (value: number) => formatKr(value, locale);

  const [sourceData, setData] = useState<EngineData | null>(null);
  const data = useMemo(
    () =>
      sourceData
        ? {
            ...sourceData,
            units: sourceData.units.map((candidate) => ({
              ...candidate,
              ...localizedUnitText(candidate, lang),
              amenities: glampingProperty
                ? glampingAmenities(candidate, sourceData.addons, lang)
                : candidate.amenities,
            })),
            addons: sourceData.addons.map((addon) => ({
              ...addon,
              ...localizedAddonText(addon, lang),
            })),
          }
        : null,
    [sourceData, lang, glampingProperty],
  );
  const config = useMemo(
    () => bookingForm(data?.property.bookingForm),
    [data?.property.bookingForm],
  );
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [showValidation, setShowValidation] = useState(false);
  const [loadError, setLoadError] = useState<"notfound" | "temporary" | "channel" | null>(null);
  const [loadRetries, setLoadRetries] = useState(0);
  const [loadContact, setLoadContact] = useState<BookingContactInfo | null>(null);
  const [step, setStep] = useState<Step>("dates");
  const [monthOffset, setMonthOffset] = useState(0);
  const [checkin, setCheckin] = useState<string | null>(null);
  const [checkout, setCheckout] = useState<string | null>(null);
  const [party, setParty] = useState<BookingParty>({ adults: 2, childrenAges: [] });
  const [propertyPage, setPropertyPage] = useState(false);
  const [preferredId, setPreferredId] = useState<string | null>(null);
  const [unitId, setUnitId] = useState<string | null>(null);
  const unitIdRef = useRef<string | null>(null);
  useEffect(() => {
    unitIdRef.current = unitId;
  }, [unitId]);
  const [addonQty, setAddonQty] = useState<Record<string, number>>({});
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [address, setAddress] = useState({ street: "", postal: "", city: "", country: "" });
  const [phone, setPhone] = useState("");
  const { termsUrl, privacyUrl } = guestAgreementLinks(
    slug,
    lang,
    data?.property.bookingTermsUrl,
    GOGLAMPING_PROPERTY_SLUG,
  );
  const [termsAccepted, setTermsAccepted] = useState(false);
  useEffect(() => {
    setTermsAccepted(false);
  }, [slug, lang, termsUrl, data?.property.cancellationPolicy]);
  const [website, setWebsite] = useState("");
  const [sending, setSending] = useState(false);
  const submitting = useRef(false);
  const [editingContact, setEditingContact] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [flowNotice, setFlowNotice] = useState<string | null>(null);
  const [discountInput, setDiscountInput] = useState("");
  const [discountRule, setDiscountRule] = useState<DiscountRule | null>(null);
  const [discountError, setDiscountError] = useState<string | null>(null);
  const [checkingDiscount, setCheckingDiscount] = useState(false);
  const [done, setDone] = useState<{
    /** Missing when the guest came back from Stripe to a frame without the booking. */
    token?: string;
    total?: number;
    stay?: { unitName: string; checkin: string; checkout: string };
    /** Set for a guest back from Stripe: whether the guest page has the payment yet. */
    payment?: "unknown" | "processing" | "paid" | "unpaid" | ClosedPaymentStatus;
    swishNumber?: string;
    paymentRef?: string;
    paymentExpiresAt?: string;
  } | null>(null);
  const [checkingPayment, setCheckingPayment] = useState(false);
  const [paymentChecks, setPaymentChecks] = useState(0);
  // Focus moves to the confirmation once, as it does to each step.
  const doneHeading = useRef<HTMLHeadingElement>(null);
  const doneShown = Boolean(done);
  useEffect(() => {
    if (doneShown) doneHeading.current?.focus({ preventScroll: true });
  }, [doneShown]);
  const [copied, setCopied] = useState<string | null>(null);
  // Opens the calendar on the first month a stay can start, once per property.
  const openedMonth = useRef(false);
  const sharedStayApplied = useRef(false);

  useEffect(() => {
    setPropertyPage(wantsPropertyPage(window.location.search, window.parent !== window));
    setPreferredId(new URLSearchParams(window.location.search).get("unit"));
    setAddress({ street: "", postal: "", city: "", country: glampingProperty ? "SE" : "" });
    setShowValidation(false);
    setStep("dates");
    setUnitId(null);
    setCheckin(null);
    setCheckout(null);
    setAddonQty({});
    setDone(null);
    openedMonth.current = false;
    sharedStayApplied.current = false;
    setFlowNotice(null);
  }, [slug, glampingProperty]);

  // A new choice on the host page must not reset the party or its dates.
  useEffect(() => {
    if (!embedTarget || window.parent === window || done || sending) return;
    const receive = (event: MessageEvent) => {
      if (
        event.source !== window.parent ||
        event.origin !== embedTarget ||
        event.data?.type !== "stayboost:prefer-unit"
      )
        return;
      const next = event.data.unit;
      if (!sourceData?.units.some((candidate) => candidate.id === next)) return;
      setPreferredId(next);
      setUnitId(null);
      setFlowNotice(null);
      setStep("dates");
    };
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, [embedTarget, sourceData, done, sending]);

  // Steps the goglampingsweden.se page counts; nothing is sent outside that frame.
  const report = useCallback(
    (event: EmbedEvent) => {
      if (embedTarget && window.parent !== window) {
        window.parent.postMessage({ type: "stayboost:event", ...event }, embedTarget);
      }
    },
    [embedTarget],
  );

  useEffect(() => {
    if (!embedTarget || window.parent === window || checkingPayment) return;
    // A confirmation needs no offer, so a failed offer must not hide it.
    if (done) {
      window.parent.postMessage({ type: "stayboost:ready" }, embedTarget);
    } else if (loadError || (data && (!data.property.bookingEnabled || data.units.length === 0))) {
      window.parent.postMessage({ type: "stayboost:error" }, embedTarget);
    } else if (data && data.units.length > 0) {
      window.parent.postMessage({ type: "stayboost:ready" }, embedTarget);
    }
  }, [embedTarget, loadError, data, done, checkingPayment]);

  // Stripe sends a guest from this frame back to goglampingsweden.se, and the
  // frame checks the saved booking on both return paths. Only a payment
  // confirmed by the guest endpoint may count as a sale.
  useEffect(() => {
    const kind = checkoutReturnKind(window.location.search);
    if (!embedTarget || window.parent === window || !kind) return;
    const leftCheckout = kind === "cancelled";
    const controller = new AbortController();
    setCheckingPayment(true);
    void followPaidReturn({
      store: frameStorage(),
      slug,
      leftCheckout,
      status: (token, signal) =>
        guestPaymentStatus(
          `${FUNCTIONS_BASE}/functions/v1/guest-page`,
          token,
          signal,
          leftCheckout,
        ),
      signal: controller.signal,
      onState: (state) => {
        setCheckingPayment(false);
        if (state.status === "unknown") setDone({ payment: "unknown" });
        else if (state.status === "gone")
          setDone({ token: state.booking.token, payment: state.reason });
        else
          setDone({
            token: state.booking.token,
            total: state.booking.total,
            stay: {
              unitName: state.booking.unitName,
              checkin: state.booking.checkin,
              checkout: state.booking.checkout,
            },
            payment: state.status,
          });
      },
      onPaid: (booking) =>
        report({ name: "booking_paid", extras: booking.extras, total: booking.total }),
    });
    return () => {
      controller.abort();
      setCheckingPayment(false);
    };
  }, [embedTarget, slug, report, paymentChecks]);

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    setLoadError(null);
    setLoadContact(null);
    setData(null);
    if (!FUNCTIONS_BASE) {
      setLoadError("temporary");
      return;
    }
    fetchBookingOffer(FUNCTIONS_BASE, slug, controller.signal)
      .then((payload: EngineData) => {
        if (cancelled) return;
        setData(payload);
        if (payload.units.length === 0) return;
        // Keep what the guest chose when it still exists in the fresh offer.
        const kept = payload.units.find((candidate) => candidate.id === unitIdRef.current) ?? null;
        if (!kept) setUnitId(null);
        setAddonQty((current) =>
          Object.fromEntries(
            Object.entries(current).filter(([id]) => {
              const addon = payload.addons.find((candidate) => candidate.id === id);
              return (
                addon &&
                kept &&
                bookingAddonAvailableForUnit(addon, kept.id, kept.partyPricingEnabled)
              );
            }),
          ),
        );
        if (!sharedStayApplied.current) {
          sharedStayApplied.current = true;
          const shared = readSharedStay(window.location.search, payload, isoToday());
          if (shared) {
            setPreferredId(shared.unitId);
            setCheckin(shared.checkin);
            setCheckout(shared.checkout);
            setParty(shared.party);
            openedMonth.current = true;
            setMonthOffset(monthsBetween(isoToday(), shared.checkin));
            return;
          }
          const query = new URLSearchParams(window.location.search);
          if (query.get("stay") === "1" && !query.has("payment")) {
            setFlowNotice(
              flowStrings(bookingLanguage(window.location.search) ?? detectLang())
                .sharedStayInvalid,
            );
          }
        }
        setParty((current) =>
          fitParty(
            current,
            Math.max(...payload.units.map((candidate) => candidate.maxGuests)),
            payload.units.some((candidate) => candidate.partyPricingEnabled),
          ),
        );
      })
      .catch((error) => {
        if (!cancelled) {
          setLoadError(error instanceof BookingOfferError ? error.kind : "temporary");
          setLoadContact(error instanceof BookingOfferError ? error : null);
        }
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [slug, loadRetries]);

  const today = isoToday();
  const through = data?.property.availableThrough ?? addIsoDays(today, 364);
  const maxNights = Math.min(30, data?.property.maxStay ?? 30);
  const planner = useMemo(
    () => (data ? createStayPlanner(data.units, { today, through, maxNights }) : null),
    [data, today, through, maxNights],
  );
  const withChildren = Boolean(data?.units.some((candidate) => candidate.partyPricingEnabled));
  const maxGuests = data ? Math.max(1, ...data.units.map((candidate) => candidate.maxGuests)) : 1;
  const childAges = (data?.units ?? [])
    .filter((candidate) => candidate.partyPricingEnabled)
    .map((candidate) => candidate.childMaxAge ?? 12);
  const maxChildAge = childAges.length ? Math.max(...childAges) : 12;
  const guestsText = withChildren
    ? f.party(party.adults, party.childrenAges.length)
    : t.guests(partySize(party));
  const maxOffset = Math.max(0, monthsBetween(today, through));

  const pricesKnown = partyComplete(party);
  const calendar = useMemo(
    () => (planner ? planCalendar(planner, party, checkout ? null : checkin) : null),
    [planner, party, checkin, checkout],
  );

  useEffect(() => {
    if (!planner || openedMonth.current) return;
    openedMonth.current = true;
    const start = planCalendar(planner, party, null);
    for (let day = 0; day < planner.nights; day++) {
      const iso = addIsoDays(today, day);
      if (start.day(iso).selectable) {
        setMonthOffset(
          Math.min(monthsBetween(today, iso), Math.max(0, monthsBetween(today, through))),
        );
        return;
      }
    }
  }, [planner, party, today, through]);

  const nights = checkin && checkout ? daysBetween(checkin, checkout) : 0;
  const rangeChosen = Boolean(checkin && checkout);
  const rangeOk = Boolean(
    planner && checkin && checkout && stayAvailable(planner, party, checkin, checkout),
  );
  const datesReady = rangeOk && pricesKnown;
  const offers = useMemo(
    () =>
      planner && checkin && checkout && pricesKnown
        ? stayOffers(planner, party, checkin, checkout)
        : [],
    [planner, party, checkin, checkout, pricesKnown],
  );
  const fromTotal = lowestTotal(offers);
  const preferredUnit = data?.units.find((candidate) => candidate.id === preferredId);
  const preferredCover = preferredUnit && unitDisplayImages(preferredUnit)[0];
  const preferredOffer = offers.find((offer) => offer.unit.id === preferredId);
  const preferredAvailable = preferredOffer?.available ? preferredOffer : null;
  const datesAction = preferredAvailable
    ? f.continueWith(preferredAvailable.unit.name)
    : preferredOffer
      ? f.otherStays
      : config.searchButton || f.showStays;
  const datesPrice = preferredAvailable
    ? fmtKr(preferredAvailable.quote.total)
    : fromTotal !== null
      ? f.stayFrom(fmtKr(fromTotal))
      : null;

  const unit = data?.units.find((candidate) => candidate.id === unitId) ?? null;
  const chosenOffer = offers.find((offer) => offer.unit.id === unitId);
  const quote: StayQuote | null = chosenOffer?.available ? chosenOffer.quote : null;

  const availableAddons =
    data && unit && checkin && checkout
      ? data.addons.filter((addon) =>
          bookingAddonAvailable(addon, checkin, checkout, unit.id, unit.partyPricingEnabled),
        )
      : [];
  const checkoutExtra =
    availableAddons.find((a) => a.fulfillmentType === "each_morning" && a.price > 0) ??
    availableAddons.find((a) => a.fulfillmentType === "departure" && a.price > 0) ??
    availableAddons.find((a) => a.price > 0);
  const checkoutExtras =
    config.extrasAtCheckout || (glampingProperty && config.recommendExtra)
      ? availableAddons
      : config.recommendExtra && checkoutExtra
        ? [checkoutExtra]
        : [];
  const hasExtras =
    !config.extrasAtCheckout &&
    (unit ? availableAddons.length > 0 : (data?.addons.length ?? 0) > 0);
  const steps: Step[] = ["dates", "stay", ...(hasExtras ? (["extras"] as const) : []), "details"];
  const activeStep: Step = !datesReady
    ? "dates"
    : step !== "dates" && step !== "stay" && !quote
      ? "stay"
      : step === "extras" && !hasExtras
        ? "details"
        : step;

  const chosenAddons: ChosenAddon[] = quote
    ? availableAddons
        .filter((addon) => (addonQty[addon.id] ?? 0) > 0)
        .map((addon) => {
          const qty = Math.min(addonQty[addon.id] ?? 0, addon.maxQuantity ?? 20);
          const lineTotal =
            addon.priceType === "per_night" ? addon.price * qty * quote.nights : addon.price * qty;
          return { ...addon, qty, lineTotal };
        })
    : [];

  const selectedAddonIds = chosenAddons.map(({ id }) => id);
  const offerSlug = data?.property.slug ?? slug;
  const standardCheckinTime = data?.property.checkinTime ?? null;
  const bookedCheckinTime = effectiveCheckinTime(offerSlug, standardCheckinTime, selectedAddonIds);
  const { protectionUntilStockholm } = protectionDeadline(
    offerSlug,
    standardCheckinTime,
    selectedAddonIds,
  );

  const cancellationPolicy = useMemo(
    () => parseCancellationPolicy(data?.property.cancellationPolicy),
    [data],
  );
  const cancellationTerms = cancellationPolicy
    ? policyTermLines(
        cancellationPolicy,
        lang,
        availableAddons.some((addon) => addon.id === cancellationPolicy.protection?.addonId),
        protectionUntilStockholm,
      )
    : [];

  // Berg also handles protection by email for bookings without an automated policy.
  if (
    glampingProperty &&
    !cancellationPolicy?.protection &&
    sourceData?.addons.some(
      (addon) =>
        addon.name.trim().toLowerCase() === "avbokningsskydd" &&
        chosenAddons.some((item) => item.id === addon.id),
    )
  )
    cancellationTerms.push(g.manualProtection);

  const addonsTotal = chosenAddons.reduce((sum, addon) => sum + addon.lineTotal, 0);
  // Same rule as the booking engine: the code lowers the accommodation price only.
  const discountApplies =
    discountRule !== null &&
    quote !== null &&
    (discountRule.minNights === null || quote.nights >= discountRule.minNights);
  const discountOff = discountApplies && quote ? discountAmount(discountRule!, quote.subtotal) : 0;
  const grandTotal = (quote?.total ?? 0) - discountOff + addonsTotal;
  const discountLine = discountOff > 0 ? { code: discountRule!.code, amount: discountOff } : null;

  // Stripe Checkout offers the payment methods; Swish by hand only without Stripe.
  const payMethod: "stripe" | "swish" | null =
    grandTotal === 0
      ? null
      : data?.property.stripeAvailable
        ? "stripe"
        : data?.property.swishNumber
          ? "swish"
          : null;

  const canSubmit = Boolean(
    unit &&
    quote &&
    checkin &&
    checkout &&
    checkin >= today &&
    bookingDatesAvailable(unit, checkin, checkout) &&
    data?.property.bookingEnabled !== false &&
    !sending,
  );

  const discountMessage = (error: string, minNights?: number) =>
    error === "discount_used_up"
      ? x.discountUsedUp
      : error === "discount_min_nights" && minNights
        ? x.discountMinNights(minNights)
        : error === "discount_invalid"
          ? x.discountInvalid
          : x.discountUnavailable;

  const applyDiscount = async () => {
    const code = normalizeDiscountCode(discountInput);
    if (checkingDiscount) return;
    if (!code) {
      setDiscountError(x.discountInvalid);
      return;
    }
    setCheckingDiscount(true);
    setDiscountError(null);
    try {
      const response = await fetch(`${FUNCTIONS_BASE}/functions/v1/booking-engine`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "discount",
          slug,
          code,
          ...(checkin && checkout ? { checkin, checkout } : {}),
        }),
        signal: AbortSignal.timeout(20_000),
      });
      const payload = await response.json().catch(() => null);
      if (response.ok && isDiscountRule(payload?.discount)) {
        setDiscountRule(payload.discount);
        setDiscountInput(payload.discount.code);
      } else {
        setDiscountRule(null);
        setDiscountError(discountMessage(payload?.error ?? "", payload?.minNights));
      }
    } catch {
      setDiscountError(x.discountUnavailable);
    } finally {
      setCheckingDiscount(false);
    }
  };

  const discountField = data?.property.discountCodes ? (
    <DiscountField
      value={discountInput}
      applied={discountRule}
      off={discountOff}
      applies={discountApplies}
      error={
        discountError ??
        (discountRule && quote && !discountApplies && discountRule.minNights
          ? x.discountMinNights(discountRule.minNights)
          : null)
      }
      checking={checkingDiscount}
      x={x}
      fmtKr={fmtKr}
      onChange={(value) => {
        setDiscountInput(value);
        setDiscountError(null);
      }}
      onApply={applyDiscount}
      onRemove={() => {
        setDiscountRule(null);
        setDiscountInput("");
        setDiscountError(null);
      }}
    />
  ) : null;

  // ---- Moving between the steps ----

  const pendingFocus = useRef<Step | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const viewportRef = useRef(viewport);
  useEffect(() => {
    viewportRef.current = viewport;
  }, [viewport]);

  const openStep = (target: Step) => {
    if (submitting.current) return;
    setFormError(null);
    setShowValidation(false);
    setStep(target);
    pendingFocus.current = target;
  };
  // The back button and the phone's back gesture return to the step before.
  const recordStep = useStepHistory(STEPS, openStep);
  const goTo = (target: Step) => {
    if (submitting.current) return;
    openStep(target);
    recordStep(target);
  };

  // Brings the step that just opened into view and moves focus to its heading.
  useEffect(() => {
    const target = pendingFocus.current;
    pendingFocus.current = null;
    if (target !== activeStep) return;
    const frame = window.requestAnimationFrame(() => {
      const section = document.getElementById(`step-${activeStep}`);
      if (!section) return;
      // Keep the step before in view too, with what the guest just chose.
      const previous = section.previousElementSibling;
      const rect = (previous instanceof HTMLElement ? previous : section).getBoundingClientRect();
      const top = rect.top + window.scrollY;
      const framed = viewportRef.current;
      if (framed) {
        if (top < framed.top || top > framed.top + framed.height * 0.5)
          scrollParent(Math.max(0, top - 12));
      } else if (rect.top < 0 || rect.top > window.innerHeight * 0.5) {
        window.scrollTo({ top: Math.max(0, top - 12), behavior: "auto" });
      }
      headingRef.current?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [activeStep, scrollParent]);

  // A guest with a preselected stay can continue straight from dates to extras or details.
  const shownSearch = useRef<string | null>(null);
  useEffect(() => {
    if (activeStep === "dates" || offers.length === 0) return;
    const search = [checkin, checkout, party.adults, ...party.childrenAges].join("|");
    if (shownSearch.current === search) return;
    shownSearch.current = search;
    report({ name: "tents_shown", available: offers.filter((offer) => offer.available).length });
  }, [activeStep, offers, checkin, checkout, party, report]);

  // Counts each extra once per visit, even if the guest removes it and adds it again.
  const reportedExtras = useRef(new Set<string>());
  const changeExtra = (id: string, quantity: number) => {
    if (submitting.current) return;
    const addon = data?.addons.find((candidate) => candidate.id === id);
    const added = addon ? extraAddedEvent(addon.name, addonQty[id] ?? 0, quantity) : null;
    setAddonQty((current) => ({ ...current, [id]: quantity }));
    if (added && !reportedExtras.current.has(id)) {
      reportedExtras.current.add(id);
      report(added);
    }
  };

  const pickDate = (iso: string) => {
    setFormError(null);
    setFlowNotice(null);
    if (checkin && !checkout) {
      if (iso === checkin) {
        setCheckin(null);
        return;
      }
      if (iso > checkin) {
        setCheckout(iso);
        setUnitId(null);
        return;
      }
    }
    setCheckin(iso);
    setCheckout(null);
    setUnitId(null);
  };

  const clearDates = () => {
    setCheckin(null);
    setCheckout(null);
    setUnitId(null);
    setFlowNotice(null);
  };

  const changeParty = (next: BookingParty) => {
    setParty(next);
    setUnitId(null);
    setFlowNotice(null);
  };

  const showStays = () => {
    if (!datesReady) return;
    setFlowNotice(null);
    if (preferredAvailable && checkin && checkout) {
      chooseUnit(preferredAvailable.unit.id, checkin, checkout);
    } else {
      goTo("stay");
    }
  };

  const chooseUnit = (id: string, from: string, to: string) => {
    const next = data?.units.find((candidate) => candidate.id === id);
    if (!data || !next) return;
    setUnitId(id);
    if (preferredId) setPreferredId(id);
    setFlowNotice(null);
    setAddonQty((current) =>
      reconcileBookingAddonQuantities(data.addons, current, from, to, id, next.partyPricingEnabled),
    );
    const extras = data.addons.some((addon) =>
      bookingAddonAvailable(addon, from, to, id, next.partyPricingEnabled),
    );
    goTo(extras && !config.extrasAtCheckout ? "extras" : "details");
  };

  const chooseAlternative = (stay: StaySuggestion) => {
    setCheckin(stay.checkin);
    setCheckout(stay.checkout);
    setMonthOffset(Math.max(0, Math.min(maxOffset, monthsBetween(today, stay.checkin))));
    chooseUnit(stay.unitId, stay.checkin, stay.checkout);
  };

  // Show all issues after the first submit, then clear each one as it is corrected.
  // Question IDs may coincide with built-in fields, so they have a separate namespace.
  const errors: Record<string, string> = {};
  const details = readGuestFields(
    config,
    { name, email, phone, ...address },
    answers,
    payMethod === "swish",
  );
  for (const issue of details.issues ?? []) {
    const field = issue.question ? `question-${issue.id}` : issue.id;
    errors[field] =
      field === "phone" && payMethod === "swish" ? x.errSwishPhone : requiredLabels[lang];
  }
  if (config.fields.name !== "hidden" && name.trim() && (name.trim().length < 2 || errors.name))
    errors.name = x.errName;
  if (
    config.fields.email !== "hidden" &&
    email.trim() &&
    (!EMAIL.test(email.trim()) || errors.email)
  )
    errors.email = x.errEmail;
  if (
    (config.fields.phone !== "hidden" || payMethod === "swish") &&
    phone.trim() &&
    !normalizeGuestPhone(phone.trim())
  )
    errors.phone = x.errPhone;
  if (!termsAccepted) errors.terms = x.errTerms;
  const fieldErrors = showValidation ? errors : {};
  const validateBeforeSubmit = () => {
    if (!unit || !quote || !canSubmit) return false;
    if (!Object.keys(errors).length) return true;
    setFormError(null);
    setShowValidation(true);
    // Let React render the messages before moving focus and measuring the frame.
    window.requestAnimationFrame(() => {
      const input = document.querySelector<HTMLElement>(
        'form [data-booking-field][aria-invalid="true"]',
      );
      if (!input) return;
      input.focus({ preventScroll: true });
      const top = input.getBoundingClientRect().top + window.scrollY;
      if (!scrollParent(Math.max(0, top - 90))) input.scrollIntoView({ block: "center" });
    });
    return false;
  };

  const submit = async () => {
    if (!unit || !checkin || !checkout || !quote || submitting.current || !validateBeforeSubmit())
      return;
    submitting.current = true;
    setSending(true);
    setFormError(null);
    try {
      // Store a printable country name in the same address format as the old text field.
      const guestAddress =
        glampingProperty && address.country
          ? {
              ...address,
              country:
                new Intl.DisplayNames(locale, { type: "region" }).of(address.country) ??
                address.country,
            }
          : address;
      const returnStore =
        embedTarget && window.parent !== window && siteTakesPaidReturn(window.location.search)
          ? frameStorage()
          : null;
      const returnToSite = canStoreCheckoutReturn(returnStore, slug);
      const response = await fetch(`${FUNCTIONS_BASE}/functions/v1/booking-engine`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          slug,
          unitId: unit.id,
          checkin,
          checkout,
          guest_name: config.fields.name === "hidden" ? undefined : name.trim(),
          guest_email: config.fields.email === "hidden" ? undefined : email.trim(),
          guest_phone:
            config.fields.phone === "hidden" && payMethod !== "swish" ? undefined : phone.trim(),
          ...(!data?.property.bookingForm && {
            guest_address: [
              address.street.trim(),
              [address.postal.trim(), address.city.trim()].filter(Boolean).join(" "),
              guestAddress.country.trim(),
            ]
              .filter(Boolean)
              .join("\n"),
          }),
          address: Object.fromEntries(
            addressFields
              .filter(([, key]) => config.fields[key] !== "hidden")
              .map(([, key]) => [key, guestAddress[key]]),
          ),
          answers: Object.fromEntries(config.questions.map((q) => [q.id, answers[q.id] ?? ""])),
          guests: partySize(party),
          ...(unit.partyPricingEnabled
            ? { adults: party.adults, childrenAges: party.childrenAges }
            : {}),
          addons: chosenAddons.map((addon) => ({ id: addon.id, quantity: addon.qty })),
          termsAccepted,
          displayedTermsUrl: termsUrl,
          language: lang,
          expectedTotal: grandTotal,
          ...(discountApplies ? { discountCode: discountRule!.code } : {}),
          website,
          ...(payMethod ? { paymentMethod: payMethod } : {}),
          ...(returnToSite ? { returnTo: "goglamping" } : {}),
          ...(returnToSite && siteTakesCancelledReturn(window.location.search)
            ? { returnOnCancel: true }
            : {}),
        }),
      });
      const payload = await response.json();
      if (!response.ok) {
        const message =
          payload.error === "unavailable"
            ? t.errUnavailable
            : payload.error === "min_stay"
              ? t.errMinStay(payload.minStay)
              : payload.error === "name_required"
                ? x.errName
                : payload.error === "email_required"
                  ? x.errEmail
                  : payload.error === "invalid_phone"
                    ? x.errPhone
                    : payload.error === "terms_required"
                      ? x.errTerms
                      : payload.error === "phone_required_for_swish"
                        ? x.errSwishPhone
                        : payload.error === "capacity_exceeded"
                          ? x.errCapacity(payload.maxGuests ?? unit.maxGuests)
                          : payload.error === "rate_limited"
                            ? x.errRateLimit
                            : payload.error === "closed"
                              ? x.errClosed
                              : payload.error === "no_arrival"
                                ? x.errArrival
                                : payload.error === "no_departure"
                                  ? x.errDeparture
                                  : payload.error === "invalid_party"
                                    ? partyLabels[lang].invalid
                                    : payload.error === "pricing_unavailable"
                                      ? partyLabels[lang].unavailable
                                      : payload.error === "stripe_failed"
                                        ? t.errStripe
                                        : t.errGeneric;
        if (payload.error === "terms_changed") {
          setTermsAccepted(false);
          setFormError(termsChanged[lang]);
          setLoadRetries((n) => n + 1);
          return;
        }
        if (payload.error === "guest_field_required") {
          setFormError(changedLabels[lang]);
          setLoadRetries((n) => n + 1);
          return;
        }
        setFormError(message);
        setFlowNotice(message);
        if (payload.error === "invalid_addons") setFormError(t.errAddons);
        if (payload.error === "payment_method_unavailable") setFormError(t.errPaymentMethod);
        if (
          ["invalid_dates", "past_checkin", "outside_booking_window", "too_long"].includes(
            payload.error,
          )
        )
          setFormError(t.errDates);
        if (payload.error === "booking_paused") setFormError(t.errPaused);
        if (["channel_sync_required", "ical_sync_required"].includes(payload.error))
          setFormError(t.channelSyncBody);
        if (payload.error === "channel_sync_in_progress") setFormError(t.channelSyncRetry);
        if (payload.error === "price_changed")
          setFormError(t.errPriceChanged(fmtKr(payload.grandTotal)));
        if (
          ["discount_invalid", "discount_used_up", "discount_min_nights"].includes(payload.error)
        ) {
          // The code no longer applies; show why and the price without it.
          setDiscountRule(null);
          setDiscountError(discountMessage(payload.error, payload.minNights));
          setFormError(discountMessage(payload.error, payload.minNights));
        }
        if (bookingOfferNeedsRefresh(payload.error)) {
          // Keep contact details and dates while replacing all price/inventory inputs.
          // The guest reviews the fresh total before submitting another request.
          setTermsAccepted(false);
          try {
            const fresh = await fetchBookingOffer(FUNCTIONS_BASE, slug);
            setData(fresh);
            const refreshedUnit = fresh.units.find((candidate) => candidate.id === unit.id) ?? null;
            setAddonQty((current) =>
              reconcileBookingAddonQuantities(
                fresh.addons,
                current,
                checkin,
                checkout,
                refreshedUnit?.id ?? null,
                refreshedUnit?.partyPricingEnabled,
              ),
            );
            // A stay that no longer fits sends the guest back to the step that
            // decides it; the notice there says why.
            if (!refreshedUnit) setUnitId(null);
          } catch (error) {
            setLoadError(error instanceof BookingOfferError ? error.kind : "temporary");
            setLoadContact(error instanceof BookingOfferError ? error : null);
          }
        }
      } else if (payload.checkoutUrl) {
        if (!isHostedStripeCheckout(payload.checkoutUrl)) {
          setFormError(t.errGeneric);
          return;
        }
        if (embedTarget && window.parent !== window) {
          if (returnToSite)
            saveCheckoutReturn(returnStore, {
              slug,
              token: payload.guestToken,
              total: payload.grandTotal,
              unitName: unit.name,
              checkin,
              checkout,
              extras: chosenAddons.length,
            });
          report({ name: "checkout_started", extras: chosenAddons.length });
          window.parent.postMessage(
            { type: "stayboost:checkout", url: payload.checkoutUrl },
            embedTarget,
          );
        } else {
          window.location.href = payload.checkoutUrl;
        }
        return;
      } else {
        setDone({
          token: payload.guestToken,
          total: payload.grandTotal ?? payload.price.total,
          stay: { unitName: unit.name, checkin, checkout },
          swishNumber: payload.swishNumber,
          paymentRef: payload.paymentRef,
          paymentExpiresAt: payload.paymentExpiresAt,
        });
        if (!scrollParent(0)) window.scrollTo({ top: 0, behavior: "auto" });
      }
    } catch {
      setFormError(t.errGeneric);
    } finally {
      submitting.current = false;
      setSending(false);
    }
  };

  // ---- The total and next step at the bottom of a phone screen ----

  const [cta, setCta] = useState<HTMLDivElement | null>(null);
  const ctaRef = (owner: Step): Ref<HTMLDivElement> | undefined =>
    owner === activeStep ? setCta : undefined;
  const [ctaInView, setCtaInView] = useState(false);
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(min-width: 1024px)");
    const update = () => setWide(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  useEffect(() => {
    if (!cta) {
      setCtaInView(false);
      return;
    }
    if (viewport) {
      // In a frame sized to its content, the parent says what the guest sees.
      const rect = cta.getBoundingClientRect();
      const top = rect.top + window.scrollY;
      setCtaInView(top >= viewport.top && top + rect.height <= viewport.top + viewport.height - 96);
      return;
    }
    if (typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => setCtaInView(entry.isIntersecting), {
      rootMargin: "0px 0px -96px 0px",
      threshold: 0.6,
    });
    observer.observe(cta);
    return () => observer.disconnect();
  }, [cta, viewport, activeStep]);

  const bar: BookingBarState | null =
    activeStep === "dates" && datesReady && checkin && checkout && datesPrice !== null
      ? {
          label: `${formatRange(checkin, checkout, locale)} · ${x.nights(nights)}`,
          total: datesPrice,
          action: datesAction,
        }
      : activeStep === "extras" && unit && quote
        ? {
            label: `${unit.name} · ${x.nights(nights)}`,
            total: fmtKr(grandTotal),
            action: chosenAddons.length ? f.continue : f.skipExtras,
          }
        : activeStep === "details" && unit && quote
          ? {
              label: f.toPay,
              total: fmtKr(grandTotal),
              action: payMethod === "stripe" ? t.toPayment : t.bookFor(fmtKr(grandTotal)),
            }
          : null;
  const barVisible =
    Boolean(bar) && !(activeStep === "details" && editingContact) && !ctaInView && !wide && !done;

  const barAction = () => {
    if (activeStep === "dates") showStays();
    else if (activeStep === "extras") goTo("details");
    else if (activeStep === "details") {
      void submit();
    }
  };
  useEmbedBar(embedTarget, embedded && barVisible ? bar : null, barAction);

  const bookingStyle = {
    "--booking-accent": bookingAccent(config.color),
    background: C.page,
    color: C.ink,
  } as React.CSSProperties;

  const guestUrl = done?.token ? `${window.location.origin}/g/${done.token}?lang=${lang}` : null;

  if (done) {
    const paymentMessages = {
      unknown: [g.unverifiedPayment, g.unverifiedPaymentBody],
      processing: [g.processing, g.processingBody],
      unpaid: [g.unpaid, g.cardPendingBody],
      paid: [t.thankYou, g.paidBody],
      cancelled: [g.cancelled, g.closedPaymentBody],
      expired: [g.expired, g.expiredBody],
      refunded: [g.refundIssued, g.closedPaymentBody],
      refund_pending: [g.refundPending, g.refundPendingBody],
    };
    const [heading, message] = done.payment
      ? paymentMessages[done.payment]
      : done.swishNumber
        ? [t.reservationSaved, t.confirmationAfterPayment]
        : [
            t.thankYou,
            email.trim() && config.fields.email !== "hidden" ? t.confirmationOnWay : t.thankYou,
          ];
    return (
      <div
        className={`sb-booking ${screenHeight} px-5 py-10 sm:py-16`}
        lang={lang}
        style={bookingStyle}
      >
        <div
          className="mx-auto max-w-2xl overflow-hidden rounded-[34px] border bg-white shadow-[0_24px_80px_rgba(23,35,29,0.08)]"
          style={{ borderColor: C.line }}
        >
          <div className="p-7 sm:p-10">
            {(!done.payment || done.payment === "paid") && (
              <span
                className="grid h-14 w-14 place-items-center rounded-full text-white"
                style={{ background: C.forest }}
              >
                <Check size={24} />
              </span>
            )}
            <p
              className="mt-8 text-[11px] font-bold uppercase tracking-[0.2em]"
              style={{ color: C.brass }}
            >
              {t.bookDirect}
            </p>
            {/* Read out when a pending payment turns into a paid one. */}
            <div aria-live="polite">
              <h1
                ref={doneHeading}
                tabIndex={-1}
                className="mt-2 font-[Fraunces] text-4xl font-semibold outline-none sm:text-5xl"
              >
                {heading}
              </h1>
              <p className="mt-4 text-[15px] leading-relaxed" style={{ color: C.muted }}>
                {done.stay && done.total !== undefined && (
                  <>
                    {done.stay.unitName} · {dateLong(done.stay.checkin)} –{" "}
                    {formatDay(done.stay.checkout, locale, false)} · {fmtKr(done.total)}
                    <br />
                  </>
                )}
                {message}
              </p>
            </div>

            {done.payment === "unknown" && data?.property && (
              <BookingContact contact={data.property} slug={slug} lang={lang} />
            )}

            {done.swishNumber ? (
              <div
                className="mt-8 rounded-[24px] border p-5 sm:p-6"
                style={{ borderColor: C.line, background: C.page }}
              >
                <div className="flex items-start gap-3">
                  <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white">
                    <CreditCard size={18} />
                  </div>
                  <div>
                    <h2 className="font-sans text-[15px] font-bold">{t.payWithSwish}</h2>
                    <p className="mt-1 text-[13px]" style={{ color: C.muted }}>
                      {t.swishInstructions(
                        fmtKr(done.total ?? 0),
                        done.paymentExpiresAt
                          ? new Date(done.paymentExpiresAt).toLocaleString(locale, {
                              day: "numeric",
                              month: "long",
                              hour: "2-digit",
                              minute: "2-digit",
                              timeZone: "Europe/Stockholm",
                            })
                          : undefined,
                      )}
                    </p>
                  </div>
                </div>
                <div className="mt-5 divide-y" style={{ borderColor: C.line }}>
                  {[
                    { label: t.swishNumber, value: done.swishNumber, key: "nr" },
                    { label: t.messageLabel, value: done.paymentRef ?? "", key: "ref" },
                  ].map((row) => (
                    <button
                      key={row.key}
                      onClick={() => {
                        void copyToClipboard(row.value).then((ok) => {
                          if (!ok) return;
                          setCopied(row.key);
                          setTimeout(() => setCopied(null), 1500);
                        });
                      }}
                      className="flex w-full items-center justify-between gap-4 py-3.5 text-left"
                    >
                      <span>
                        <span
                          className="block text-[11px] font-semibold uppercase tracking-[0.12em]"
                          style={{ color: C.muted }}
                        >
                          {row.label}
                        </span>
                        <span className="mt-0.5 block font-mono text-[16px]">{row.value}</span>
                      </span>
                      {copied === row.key ? (
                        <Check size={17} />
                      ) : (
                        <Copy size={17} style={{ color: C.muted }} />
                      )}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            {done.payment === "unpaid" && done.token && embedTarget && (
              <ResumePayment
                key={done.token}
                token={done.token}
                endpoint={`${FUNCTIONS_BASE}/functions/v1/guest-page`}
                lang={lang}
                onCheckout={(url) =>
                  window.parent.postMessage({ type: "stayboost:checkout", url }, embedTarget)
                }
                onUnavailable={() => setPaymentChecks((value) => value + 1)}
              />
            )}
            {(done.payment === "expired" || done.payment === "unpaid") && (
              <button className="mt-4 min-h-11 underline" onClick={() => setDone(null)}>
                {g.rebook}
              </button>
            )}
            {guestUrl && (
              <>
                <button
                  onClick={() => {
                    void copyToClipboard(guestUrl).then((ok) => {
                      if (!ok) return;
                      setCopied("link");
                      setTimeout(() => setCopied(null), 1500);
                    });
                  }}
                  className="mt-8 flex w-full items-center justify-center gap-2 rounded-2xl px-5 py-4 text-[14px] font-bold text-white transition hover:opacity-90"
                  style={{ background: C.forest }}
                >
                  {copied === "link" ? <Check size={17} /> : <Copy size={17} />}
                  {copied === "link" ? t.linkCopied : t.copyGuestLink}
                </button>
                <a
                  href={guestUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-4 block text-center text-[13px] font-semibold underline underline-offset-4"
                  style={{ color: C.muted }}
                >
                  {t.openGuestPage}
                </a>
              </>
            )}
          </div>
        </div>
      </div>
    );
  }

  const spinner = (
    <div
      className={`sb-booking grid ${screenHeight} place-items-center`}
      lang={lang}
      style={bookingStyle}
    >
      <Loader2 className="animate-spin" style={{ color: C.forest }} size={30} />
    </div>
  );
  if (checkingPayment) return spinner;

  if (loadError) {
    return (
      <div
        className={`sb-booking grid ${screenHeight} place-items-center px-6 text-center`}
        lang={lang}
        style={bookingStyle}
      >
        <div
          className="max-w-md rounded-[32px] border bg-white p-10"
          style={{ borderColor: C.line }}
        >
          <h1 className="font-[Fraunces] text-3xl">
            {loadError === "notfound"
              ? t.notFoundTitle
              : loadError === "channel"
                ? t.channelSyncTitle
                : t.loadErrorTitle}
          </h1>
          <p className="mt-3 text-[15px] leading-relaxed" style={{ color: C.muted }}>
            {loadError === "notfound"
              ? t.notFoundBody
              : loadError === "channel"
                ? t.channelSyncBody
                : t.loadErrorBody}
          </p>
          {loadError !== "notfound" && (
            <button
              className="mt-5 min-h-11 rounded-xl border px-5"
              onClick={() => setLoadRetries((value) => value + 1)}
            >
              {t.retry}
            </button>
          )}
          {loadContact && (
            <BookingContact key={slug} contact={loadContact} slug={slug} lang={lang} />
          )}
        </div>
      </div>
    );
  }

  if (!data) return spinner;

  if (data.property.bookingEnabled === false)
    return (
      <main
        className={`sb-booking grid ${screenHeight} place-items-center p-6`}
        lang={lang}
        style={bookingStyle}
      >
        <div className="max-w-md rounded-3xl border bg-white p-8 text-center">
          <h1 className="font-[Fraunces] text-3xl">{data.property.name}</h1>
          <p className="mt-4">{t.errPaused}</p>
          <BookingContact key={slug} contact={data.property} slug={slug} lang={lang} />
        </div>
      </main>
    );

  const stepNumber = (id: Step) => steps.indexOf(id) + 1;
  const stepState = (id: Step): "active" | "done" | "upcoming" => {
    const order = steps.indexOf(id);
    const current = steps.indexOf(activeStep);
    return order === current ? "active" : order < current ? "done" : "upcoming";
  };
  const stepProps = (id: Step, title: string) => ({
    id: `step-${id}`,
    number: stepNumber(id),
    title: config.titles[id] || title,
    progress: f.stepProgress(stepNumber(id), steps.length),
    state: stepState(id),
    editLabel: f.edit,
    editAria: f.editStep(config.titles[id] || title),
    onEdit: () => goTo(id),
    headingRef: id === activeStep ? headingRef : undefined,
  });
  const shortest = calendar?.shortestFromCheckin ?? null;
  const selectionStatus = !checkin
    ? f.pickCheckin
    : !checkout
      ? `${f.pickCheckout}${shortest && shortest > 1 ? ` · ${f.shortestStay(shortest)}` : ""}`
      : `${x.nights(nights)}${datesPrice ? ` · ${datesPrice}` : ""}`;
  const notice = (text: string) => (
    <p
      role="status"
      className="rounded-2xl px-4 py-3 text-[13px] font-medium"
      style={{ background: "#FFF4E8", color: "#7A4A22" }}
    >
      {text}
    </p>
  );

  // Five buttons where there is room; a compact list on phones.
  const languageSwitch = (
    <>
      <label className="relative shrink-0 sm:hidden">
        <span className="sr-only">{f.language}</span>
        <select
          value={lang}
          onChange={(event) => setLang(event.target.value as Lang)}
          className="min-h-11 appearance-none rounded-full border bg-white py-2 pl-4 pr-9 text-[14px] font-bold"
          style={{ borderColor: C.line, color: C.ink }}
        >
          {LANGS.map((language) => (
            <option key={language.id} lang={language.id} value={language.id}>
              {language.name}
            </option>
          ))}
        </select>
        <ChevronDown
          size={16}
          aria-hidden="true"
          className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2"
          style={{ color: C.muted }}
        />
      </label>
      <div
        className="hidden shrink-0 items-center rounded-full border bg-white p-1 sm:flex"
        style={{ borderColor: C.line }}
      >
        {LANGS.map((language) => (
          <button
            key={language.id}
            type="button"
            onClick={() => setLang(language.id)}
            aria-pressed={lang === language.id}
            lang={language.id}
            aria-label={language.name}
            className="min-h-9 rounded-full px-3 text-[11px] font-bold transition"
            style={{
              background: lang === language.id ? C.forest : "transparent",
              color: lang === language.id ? "white" : C.muted,
            }}
          >
            {language.label}
          </button>
        ))}
      </div>
    </>
  );
  const trust = (
    <div
      className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[12px] font-semibold"
      style={{ color: C.muted }}
    >
      <span className="inline-flex items-center gap-1.5">{x.securePayment}</span>
      <span className="inline-flex items-center gap-1.5">{x.directHost}</span>
      <span className="inline-flex items-center gap-1.5">{x.instantConfirmation}</span>
    </div>
  );

  return (
    <div
      className={`sb-booking ${screenHeight} ${embedded ? "pb-6" : "pb-28 lg:pb-16"}`}
      lang={lang}
      style={bookingStyle}
    >
      {embedded ? (
        <div className="mx-auto flex max-w-6xl items-center justify-end gap-3 px-3 pt-3 sm:justify-between sm:px-6 sm:pt-4">
          {/* On the property's own site its heading already names the place. */}
          {config.logo && (
            <img
              className="h-10 max-w-36 object-contain"
              src={config.logo}
              alt=""
              referrerPolicy="no-referrer"
            />
          )}
          <h1 className={config.heading ? "font-semibold" : "sr-only"}>
            {config.heading || data.property.name}
          </h1>
          {/* Phones show the same assurances by the payment button instead. */}
          <div className="hidden sm:block">{trust}</div>
        </div>
      ) : (
        <header className="sb-booking-header border-b" style={{ borderColor: C.line }}>
          <div className="mx-auto flex max-w-6xl items-center gap-4 px-4 py-3.5 sm:px-6">
            {config.logo && (
              <img
                className="h-10 max-w-32 object-contain"
                src={config.logo}
                alt=""
                referrerPolicy="no-referrer"
              />
            )}
            <div className="min-w-0 flex-1">
              <h1 className="sb-booking-heading break-words font-[Fraunces] leading-tight">
                {config.heading || data.property.name}
              </h1>
              <p
                className="hidden text-[11px] font-semibold uppercase tracking-[0.16em] sm:block"
                style={{ color: C.muted }}
              >
                {t.bookDirect}
              </p>
            </div>
            {languageSwitch}
          </div>
        </header>
      )}

      <main className={`mx-auto max-w-6xl px-2 sm:px-6 ${embedded ? "py-4" : "py-5 sm:py-8"}`}>
        {propertyPage && !embedded && activeStep === "dates" && (
          <PropertyShowcase
            key={slug}
            units={data.units}
            lang={lang}
            preference={preferredId}
            onSearch={(preference, jump) => {
              setPreferredId(preference);
              setUnitId(null);
              setFlowNotice(null);
              if (!jump) return;
              window.requestAnimationFrame(() => {
                headingRef.current?.focus({ preventScroll: true });
                document.getElementById("step-dates")?.scrollIntoView?.({ block: "start" });
              });
            }}
          />
        )}
        {!embedded ? <div className="mb-5 px-2 sm:px-0">{trust}</div> : null}
        <BookingProgress
          steps={steps.map((id) => ({
            id,
            title:
              config.titles[id] ||
              {
                dates: f.stepDates,
                stay: f.stepStay,
                extras: f.stepExtras,
                details: f.stepDetails,
              }[id],
          }))}
          current={activeStep}
          label={t.yourBooking}
          busy={sending}
          onChange={goTo}
        />
        <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_360px] xl:gap-8">
          <div className="space-y-3">
            <StepCard
              {...stepProps("dates", f.stepDates)}
              summary={
                checkin && checkout
                  ? `${formatRange(checkin, checkout, locale)} · ${x.nights(nights)} · ${guestsText}`
                  : guestsText
              }
            >
              {preferredUnit && (
                <div className="mb-4 flex items-center gap-3">
                  {preferredCover && (
                    <img
                      src={preferredCover.url}
                      alt=""
                      className="h-16 w-20 shrink-0 rounded-xl object-cover"
                    />
                  )}
                  <div className="min-w-0">
                    <p className="break-words font-semibold">{preferredUnit.name}</p>
                    <p className="text-[13px]" style={{ color: C.muted }}>
                      {f.calendarAll}
                    </p>
                  </div>
                </div>
              )}
              <div className="sb-guest-picker rounded-2xl border px-4 py-1">
                <GuestPicker
                  party={party}
                  withChildren={withChildren}
                  maxGuests={maxGuests}
                  maxChildAge={maxChildAge}
                  units={data.units}
                  lang={lang}
                  onChange={changeParty}
                />
              </div>
              {!pricesKnown ? (
                <p className="mt-3 text-[13px] font-medium" style={{ color: "#7A4A22" }}>
                  {f.agesForPrices}
                </p>
              ) : null}
              {calendar ? (
                <div className="sb-calendar mt-4">
                  <StayCalendar
                    today={today}
                    monthOffset={monthOffset}
                    maxOffset={maxOffset}
                    onMonthOffset={setMonthOffset}
                    day={calendar.day}
                    checkin={checkin}
                    checkout={checkout}
                    shortest={shortest}
                    onPick={pickDate}
                    lang={lang}
                    locale={locale}
                  />
                </div>
              ) : null}
              <div className="mt-5 rounded-[20px] p-4" style={{ background: C.forestSoft }}>
                <div className="grid grid-cols-2 gap-3">
                  <DateField label={x.checkin} value={checkin ? dateLong(checkin) : "—"} />
                  <DateField label={x.checkout} value={checkout ? dateLong(checkout) : "—"} />
                </div>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4">
                  <p className="py-1 text-[14px] font-bold" aria-live="polite">
                    {selectionStatus}
                  </p>
                  {checkin ? (
                    <button
                      type="button"
                      onClick={clearDates}
                      className="min-h-10 text-[13px] font-bold underline underline-offset-4"
                      style={{ color: C.forest }}
                    >
                      {f.clearDates}
                    </button>
                  ) : null}
                </div>
                <p className="text-[12px]" style={{ color: C.muted }}>
                  {t.checkinFrom(data.property.checkinTime)} ·{" "}
                  {t.checkoutAt(data.property.checkoutTime)}
                </p>
              </div>
              {rangeChosen && !rangeOk ? (
                <div className="mt-3">{notice(f.noStayForParty(guestsText))}</div>
              ) : rangeChosen && !pricesKnown ? (
                <div className="mt-3">{notice(f.agesNeeded)}</div>
              ) : flowNotice ? (
                <div className="mt-3">{notice(flowNotice)}</div>
              ) : null}
              {preferredOffer && !preferredOffer.available && (
                <div className="mt-3">
                  {notice(f.unavailableForSelection(preferredOffer.unit.name))}
                </div>
              )}
              <div ref={ctaRef("dates")} className="mt-5">
                <button
                  type="button"
                  onClick={showStays}
                  disabled={!datesReady}
                  className="sb-primary-action flex min-h-[54px] w-full items-center justify-center rounded-2xl px-5 text-[15px] font-bold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-35"
                  style={{ background: C.forest }}
                >
                  {datesAction}
                </button>
                {preferredAvailable && offers.length > 1 && (
                  <button
                    type="button"
                    onClick={() => goTo("stay")}
                    className="mt-1 min-h-11 w-full text-sm font-semibold underline"
                  >
                    {f.otherStays}
                  </button>
                )}
              </div>
            </StepCard>

            <StepCard
              {...stepProps("stay", f.stepStay)}
              summary={unit && quote ? `${unit.name} · ${fmtKr(quote.total)}` : undefined}
            >
              {flowNotice ? <div className="mb-4">{notice(flowNotice)}</div> : null}
              {checkin && checkout ? (
                <StayOptions
                  offers={offers}
                  nights={nights}
                  guestsText={guestsText}
                  chosenId={unitId}
                  lang={lang}
                  locale={locale}
                  onChoose={(id) => chooseUnit(id, checkin, checkout)}
                  onAlternative={chooseAlternative}
                />
              ) : null}
            </StepCard>

            {steps.includes("extras") ? (
              <StepCard
                {...stepProps("extras", f.stepExtras)}
                summary={
                  chosenAddons.length
                    ? chosenAddons
                        .map((addon) =>
                          addon.qty > 1 ? `${addon.name} ×${addon.qty}` : addon.name,
                        )
                        .join(", ")
                    : f.noExtras
                }
              >
                <p className="-mt-1 mb-5 text-[14px]" style={{ color: C.muted }}>
                  {t.addonsTitle}
                </p>
                <ExtrasList
                  addons={availableAddons}
                  quantities={addonQty}
                  nights={nights}
                  lang={lang}
                  locale={locale}
                  onChange={changeExtra}
                />
                <div
                  ref={ctaRef("extras")}
                  className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t pt-5"
                  style={{ borderColor: C.line }}
                >
                  <div>
                    <p className="text-[12px] font-semibold" style={{ color: C.muted }}>
                      {t.total}
                    </p>
                    <p className="font-[Fraunces] text-[24px] font-semibold leading-tight">
                      {fmtKr(grandTotal)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => goTo("details")}
                    className="sb-primary-action min-h-12 rounded-full px-6 text-[15px] font-bold text-white transition hover:opacity-90"
                    style={{ background: C.forest }}
                  >
                    {chosenAddons.length ? f.continue : f.skipExtras}
                  </button>
                </div>
              </StepCard>
            ) : null}

            <StepCard {...stepProps("details", f.stepDetails)}>
              {unit && quote && checkin && checkout ? (
                <div className="mb-4 text-sm">
                  <strong className="break-words">{data.property.name}</strong>
                  {(!termsUrl || !privacyUrl) && (
                    <BookingContact key={slug} contact={data.property} slug={slug} lang={lang} />
                  )}
                </div>
              ) : null}
              {unit && quote && checkin && checkout ? (
                <CheckoutForm
                  unit={unit}
                  quote={quote}
                  grandTotal={grandTotal}
                  discount={discountLine}
                  guestFields={
                    <>
                      {addressFields.some(([, k]) => config.fields[k] !== "hidden") && (
                        <fieldset className="mt-5">
                          <legend className="mb-2 text-sm font-bold">
                            {guestLabels[lang].address}
                          </legend>
                          <div className="grid gap-3 sm:grid-cols-2">
                            {addressFields
                              .filter(([, k]) => config.fields[k] !== "hidden")
                              .map(([autocomplete, key]) => {
                                const field = {
                                  value: address[key],
                                  label:
                                    guestLabels[lang][key] +
                                    (config.fields[key] === "optional"
                                      ? " (" + f.optional + ")"
                                      : ""),
                                  required: config.fields[key] === "required",
                                  error: fieldErrors[key],
                                  onChange: (v: string) =>
                                    setAddress((previous) => ({
                                      ...previous,
                                      [key]: v.slice(0, 120),
                                    })),
                                };
                                return glampingProperty && key === "country" ? (
                                  <CountryPicker key={key} {...field} locale={locale} />
                                ) : (
                                  <Input key={key} {...field} autoComplete={autocomplete} />
                                );
                              })}
                          </div>
                        </fieldset>
                      )}
                      {config.questions.map((q) => (
                        <div key={q.id} className="mt-3">
                          <Input
                            label={q.label + (q.required ? "" : " (" + f.optional + ")")}
                            value={answers[q.id] ?? ""}
                            required={q.required}
                            fieldId={`question-${q.id}`}
                            autoComplete="off"
                            error={fieldErrors[`question-${q.id}`]}
                            onChange={(v) => {
                              setAnswers((old) => ({ ...old, [q.id]: v.slice(0, 500) }));
                            }}
                          />
                        </div>
                      ))}
                    </>
                  }
                  config={config}
                  fieldErrors={fieldErrors}
                  extraOffer={
                    checkoutExtras.length > 0 && (
                      <section
                        className="mt-5 rounded-2xl border p-4"
                        style={{ borderColor: C.line }}
                      >
                        <h3 className="mb-3 text-sm font-bold">{f.stepExtras}</h3>
                        <ExtrasList
                          addons={checkoutExtras}
                          quantities={addonQty}
                          nights={nights}
                          lang={lang}
                          locale={locale}
                          onChange={changeExtra}
                        />
                      </section>
                    )
                  }
                  onEditingContact={setEditingContact}
                  discountField={discountField}
                  addons={chosenAddons}
                  onRemoveAddon={(id) => changeExtra(id, 0)}
                  name={name}
                  email={email}
                  phone={phone}
                  guests={partySize(party)}
                  party={withChildren ? party : undefined}
                  payMethod={payMethod}
                  termsAccepted={termsAccepted}
                  privacyUrl={privacyUrl ?? undefined}
                  termsUrl={termsUrl ?? undefined}
                  cancellationTerms={cancellationTerms}
                  formError={formError}
                  sending={sending}
                  canSubmit={canSubmit}
                  checkin={checkin}
                  checkout={checkout}
                  t={t}
                  locale={locale}
                  lang={lang}
                  onName={(value) => {
                    setName(value);
                    if (formError === x.errName && value.trim().length >= 2) setFormError(null);
                  }}
                  onEmail={(value) => {
                    setEmail(value);
                    if (formError === x.errEmail && EMAIL.test(value.trim())) setFormError(null);
                  }}
                  onPhone={(value) => {
                    setPhone(value);
                    if (
                      (formError === x.errPhone || formError === x.errSwishPhone) &&
                      (normalizeGuestPhone(value.trim()) ||
                        (!value.trim() && payMethod !== "swish"))
                    )
                      setFormError(null);
                  }}
                  onTerms={(value) => {
                    setTermsAccepted(value);
                    if (formError === x.errTerms && value) setFormError(null);
                  }}
                  onSubmit={submit}
                  submitRef={ctaRef("details")}
                />
              ) : null}
            </StepCard>
          </div>

          <aside className="hidden lg:block">
            <div
              className={`sb-stay-summary ${embedded ? "" : "sticky top-6"} rounded-[28px] border bg-white p-6 shadow-[0_24px_70px_rgba(23,35,29,0.07)]`}
              style={{ borderColor: C.line }}
            >
              <StaySummary
                unit={activeStep === "dates" || activeStep === "stay" ? null : unit}
                checkin={checkin}
                checkout={checkout}
                guestsText={guestsText}
                quote={activeStep === "dates" || activeStep === "stay" ? null : quote}
                addons={chosenAddons}
                discount={discountLine}
                grandTotal={grandTotal}
                fromTotal={datesReady ? fromTotal : null}
                party={unit?.partyPricingEnabled ? party : undefined}
                checkinTime={bookedCheckinTime ?? data.property.checkinTime}
                checkoutTime={data.property.checkoutTime}
                lang={lang}
                locale={locale}
                onRemoveAddon={(id) => changeExtra(id, 0)}
                busy={sending}
              />
            </div>
          </aside>
        </div>

        <input
          value={website}
          onChange={(event) => setWebsite(event.target.value)}
          tabIndex={-1}
          autoComplete="off"
          aria-hidden="true"
          className="pointer-events-none fixed -left-[9999px] h-px w-px opacity-0"
        />

        <p
          className="mt-10 flex flex-wrap items-center justify-center gap-x-4 text-center text-[12px] font-medium"
          style={{ color: C.muted }}
        >
          <Link to="/" className="hover:underline">
            {t.poweredBy}
          </Link>
          {!embedded ? (
            <button
              type="button"
              onClick={openConsentSettings}
              className="min-h-10 underline-offset-4 hover:underline"
            >
              Cookieinställningar
            </button>
          ) : null}
        </p>
      </main>
      {!embedded ? (
        <BookingBar bar={bar} visible={barVisible} busy={sending} onAction={barAction} />
      ) : null}
    </div>
  );
}

function DateField({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <p className="text-[11px] font-bold uppercase tracking-[0.12em]" style={{ color: C.muted }}>
        {label}
      </p>
      <p className="mt-0.5 truncate text-[15px] font-bold">{value}</p>
    </div>
  );
}

const requiredLabels = {
  sv: "Obligatoriskt fält",
  en: "Required field",
  de: "Pflichtfeld",
  da: "Obligatorisk felt",
  no: "Obligatorisk felt",
};
const acceptDisplayed: Record<Lang, string> = {
  sv: "Jag godkänner bokningen enligt de uppgifter och villkor som visas här.",
  en: "I agree to the booking based on the details and conditions shown here.",
  de: "Ich bestätige die Buchung zu den hier angezeigten Angaben und Bedingungen.",
  da: "Jeg accepterer bookingen på grundlag af de viste oplysninger og vilkår.",
  no: "Jeg godtar bestillingen på grunnlag av opplysningene og vilkårene som vises her.",
};
const termsChanged: Record<Lang, string> = {
  sv: "Boendet har ändrat villkoren. Läs dem igen innan du bokar.",
  en: "The property has changed its terms. Please review them before booking.",
  de: "Die Unterkunft hat die Bedingungen geändert. Bitte prüfen Sie diese vor der Buchung.",
  da: "Overnatningsstedet har ændret vilkårene. Læs dem igen, før du booker.",
  no: "Overnattingsstedet har endret vilkårene. Les dem på nytt før du bestiller.",
};
const changedLabels = {
  sv: "Kontrollera gästuppgifterna. Formuläret har uppdaterats.",
  en: "Please check your details. The form has been updated.",
  de: "Bitte prüfen Sie Ihre Angaben. Das Formular wurde aktualisiert.",
  da: "Kontrollér oplysningerne. Formularen er opdateret.",
  no: "Kontroller opplysningene. Skjemaet er oppdatert.",
};
const addressFields = [
  ["address-line1", "street"],
  ["postal-code", "postal"],
  ["address-level2", "city"],
  ["country-name", "country"],
] as const;
const guestLabels = {
  sv: {
    street: "Gatuadress",
    postal: "Postnummer",
    city: "Ort",
    country: "Land",
    address: "Postadress",
  },
  en: {
    street: "Street address",
    postal: "Postal code",
    city: "City or town",
    country: "Country",
    address: "Postal address",
  },
  de: {
    street: "Straße und Hausnummer",
    postal: "Postleitzahl",
    city: "Ort",
    country: "Land",
    address: "Postanschrift",
  },
  da: {
    street: "Vej og husnummer",
    postal: "Postnummer",
    city: "By",
    country: "Land",
    address: "Postadresse",
  },
  no: {
    street: "Gateadresse",
    postal: "Postnummer",
    city: "Poststed",
    country: "Land",
    address: "Postadresse",
  },
};

export function CheckoutForm({
  config = bookingForm(null),
  fieldErrors = {},
  unit,
  quote,
  grandTotal,
  discount = null,
  discountField = null,
  guestFields,
  onEditingContact,
  extraOffer,
  addons,
  onRemoveAddon,
  name,
  email,
  phone,
  guests,
  party,
  payMethod,
  termsAccepted,
  termsUrl,
  privacyUrl,
  cancellationTerms = [],
  formError,
  sending,
  canSubmit,
  checkin,
  checkout,
  t,
  locale,
  lang,
  onName,
  onEmail,
  onPhone,
  onTerms,
  onSubmit,
  submitRef,
}: {
  config?: BookingForm;
  fieldErrors?: Record<string, string>;
  unit: EngineUnit;
  quote: StayQuote;
  grandTotal: number;
  /** A discount code in use and the whole SEK it takes off. */
  discount?: { code: string; amount: number } | null;
  discountField?: React.ReactNode;
  guestFields?: React.ReactNode;
  onEditingContact?: (editing: boolean) => void;
  extraOffer?: React.ReactNode;
  addons: ChosenAddon[];
  onRemoveAddon?: (addonId: string) => void;
  name: string;
  email: string;
  phone: string;
  guests: number;
  party?: BookingParty;
  /** How the guest pays: Stripe Checkout, Swish by hand, or as agreed with the host. */
  payMethod: "stripe" | "swish" | null;
  termsAccepted: boolean;
  termsUrl?: string;
  privacyUrl?: string;
  /** The property's cancellation terms as short lines, shown before the guest agrees. */
  cancellationTerms?: string[];
  formError: string | null;
  sending: boolean;
  canSubmit: boolean;
  checkin: string;
  checkout: string;
  t: ReturnType<typeof getStrings>;
  locale: string;
  lang: Lang;
  onName: (value: string) => void;
  onEmail: (value: string) => void;
  onPhone: (value: string) => void;
  onTerms: (value: boolean) => void;
  onSubmit: () => void;
  submitRef?: Ref<HTMLDivElement>;
}) {
  const fmtKr = (value: number) => formatKr(value, locale);
  const x = bookingExtraStrings(lang);
  const f = flowStrings(lang);
  const partyPriced = Boolean(unit.partyPricingEnabled && party);
  const formErrorId = useId();
  const validationMessage = fieldErrors.terms ?? formError;

  return (
    <form
      noValidate
      aria-busy={sending || undefined}
      onFocusCapture={(event) =>
        onEditingContact?.(event.target.matches("input:not([type=checkbox])"))
      }
      onBlurCapture={() => onEditingContact?.(false)}
      onSubmit={(event) => {
        event.preventDefault();
        if (!sending) onSubmit();
      }}
    >
      <fieldset disabled={sending} className="min-w-0">
        {/* Wide screens show the same summary beside the steps. */}
        <div className="sb-checkout-review mb-6 rounded-[22px] border p-4 lg:hidden">
          <p className="font-[Fraunces] text-[19px] font-semibold leading-snug">{unit.name}</p>
          <p className="mt-0.5 text-[12px] font-semibold" style={{ color: C.muted }}>
            {formatRange(checkin, checkout, locale)} · {x.nights(quote.nights)} ·{" "}
            {party ? f.party(party.adults, party.childrenAges.length) : t.guests(guests)}
          </p>
          <details open className="mt-2 border-t" style={{ borderColor: C.line }}>
            <summary className="min-h-11 cursor-pointer py-3 text-sm font-bold">
              {t.total} · {fmtKr(grandTotal)}
            </summary>
            <PriceLines
              unitName={unit.name}
              quote={quote}
              addons={addons}
              discount={discount}
              grandTotal={grandTotal}
              party={partyPriced ? party : undefined}
              lang={lang}
              locale={locale}
              onRemoveAddon={onRemoveAddon}
              busy={sending}
            />
          </details>
        </div>

        <div className="sb-checkout-contact">
          <p className="text-[13px] leading-relaxed" style={{ color: C.muted }}>
            {x.detailsBody}
          </p>
          <div className="sb-contact-fields mt-4">
            {config.fields.name !== "hidden" && (
              <Input
                value={name}
                required={config.fields.name === "required"}
                onChange={onName}
                label={
                  config.fields.name === "optional"
                    ? x.fullName + " (" + f.optional + ")"
                    : x.fullName
                }
                error={fieldErrors.name ?? (formError === x.errName ? formError : null)}
                autoComplete="name"
              />
            )}
            {config.fields.email !== "hidden" && (
              <Input
                value={email}
                required={config.fields.email === "required"}
                onChange={onEmail}
                label={
                  config.fields.email === "optional" ? x.email + " (" + f.optional + ")" : x.email
                }
                error={fieldErrors.email ?? (formError === x.errEmail ? formError : null)}
                type="email"
                inputMode="email"
                autoComplete="email"
              />
            )}
            {(config.fields.phone !== "hidden" || payMethod === "swish") && (
              <Input
                value={phone}
                required={config.fields.phone === "required" || payMethod === "swish"}
                onChange={onPhone}
                label={
                  payMethod === "swish" || config.fields.phone === "required"
                    ? x.phone
                    : `${x.phone} (${f.optional})`
                }
                type="tel"
                inputMode="tel"
                error={
                  fieldErrors.phone ??
                  (formError === x.errPhone || formError === x.errSwishPhone ? formError : null)
                }
                autoComplete="tel"
              />
            )}
          </div>
          {guestFields}
        </div>
        {extraOffer}
        {discountField}

        {cancellationTerms.length > 0 ? (
          <div className="mt-5 rounded-2xl px-4 py-3.5" style={{ background: C.page }}>
            <p className="text-[13px] font-bold">{getGuestStrings(lang).termsTitle}</p>
            <ul className="mt-1.5 space-y-1 text-[13px] leading-relaxed" style={{ color: C.muted }}>
              {cancellationTerms.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </div>
        ) : null}

        <label
          className="mt-5 flex cursor-pointer items-start gap-3 text-[13px] leading-relaxed"
          style={{ color: C.muted }}
        >
          <input
            type="checkbox"
            data-booking-field="terms"
            aria-invalid={validationMessage === x.errTerms || undefined}
            aria-describedby={validationMessage === x.errTerms ? formErrorId : undefined}
            checked={termsAccepted}
            onChange={(event) => onTerms(event.target.checked)}
            className="mt-0.5 h-5 w-5 shrink-0 accent-[#173D2E]"
          />
          {termsUrl ? (
            <span>
              {x.termsStart}{" "}
              <a
                href={termsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="font-bold underline underline-offset-2"
                style={{ color: C.ink }}
              >
                {x.terms}
              </a>
              .
            </span>
          ) : (
            <span>{acceptDisplayed[lang]}</span>
          )}
        </label>
        {privacyUrl && (
          <a
            href={privacyUrl}
            rel="noopener noreferrer"
            target="_blank"
            className="mt-2 inline-flex min-h-11 items-center text-[13px] font-bold underline underline-offset-2"
            style={{ color: C.ink }}
          >
            {x.privacy}
          </a>
        )}

        <AnimatePresence initial={false}>
          {validationMessage ? (
            <motion.p
              id={formErrorId}
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="mt-4 rounded-2xl px-4 py-3 text-[13px] font-semibold"
              role="alert"
              style={{ background: "#FFF0ED", color: C.danger }}
            >
              {validationMessage}
            </motion.p>
          ) : null}
        </AnimatePresence>

        <div ref={submitRef} className="mt-5">
          <div className="flex items-baseline justify-between gap-4">
            <span className="text-[13px] font-bold">{f.toPay}</span>
            <span className="font-[Fraunces] text-[26px] font-semibold tabular-nums">
              {fmtKr(grandTotal)}
            </span>
          </div>
          <button
            type="submit"
            disabled={!canSubmit || sending}
            className="sb-primary-action mt-3 flex min-h-[54px] w-full items-center justify-center gap-2 rounded-2xl px-5 text-[15px] font-bold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-35"
            style={{ background: C.forest }}
          >
            {sending ? <Loader2 size={16} className="animate-spin" /> : <LockKeyhole size={15} />}
            {sending
              ? t.booking
              : payMethod === "stripe"
                ? t.toPayment
                : t.bookFor(fmtKr(grandTotal))}
          </button>
        </div>
        <p className="mt-3 text-center text-[12px] leading-relaxed" style={{ color: C.muted }}>
          {payMethod === "stripe"
            ? t.paymentFineprint
            : payMethod === "swish"
              ? t.swishFineprint
              : t.noPaymentFineprint}
        </p>
        <div
          className="mt-4 flex flex-wrap justify-center gap-x-4 gap-y-1.5 text-[12px] font-semibold lg:hidden"
          style={{ color: C.muted }}
        >
          <span className="inline-flex items-center gap-1.5">{x.securePayment}</span>
          <span className="inline-flex items-center gap-1.5">{x.directHost}</span>
          <span className="inline-flex items-center gap-1.5">{x.instantConfirmation}</span>
        </div>
      </fieldset>
    </form>
  );
}

function Input({
  value,
  onChange,
  label,
  type = "text",
  inputMode,
  autoComplete,
  fieldId = autoComplete,
  required = false,
  error,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
  type?: string;
  inputMode?: "email" | "tel" | "text";
  autoComplete?: string;
  fieldId?: string;
  required?: boolean;
  error?: string | null;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[13px] font-bold" style={{ color: C.muted }}>
        {label}
      </span>
      <input
        value={value}
        onChange={(event) => onChange(event.target.value)}
        type={type}
        inputMode={inputMode}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `booking-error-${fieldId}` : undefined}
        required={required}
        data-booking-field={fieldId}
        autoComplete={autoComplete}
        className="sb-checkout-input min-h-12 w-full rounded-xl border bg-white px-3.5 text-[16px] outline-none transition"
        style={{ borderColor: error ? C.danger : C.line }}
      />
      {error && (
        <span
          id={`booking-error-${fieldId}`}
          className="mt-1 block text-sm"
          style={{ color: C.danger }}
        >
          {error}
        </span>
      )}
    </label>
  );
}

/** "Rabattkod" field under the price summary; shown only when codes exist. */
export function DiscountField({
  value,
  applied,
  off,
  applies,
  error,
  checking,
  x,
  fmtKr,
  onChange,
  onApply,
  onRemove,
}: {
  value: string;
  applied: DiscountRule | null;
  off: number;
  applies: boolean;
  error: string | null;
  checking: boolean;
  x: ExtraStrings;
  fmtKr: (value: number) => string;
  onChange: (value: string) => void;
  onApply: () => void;
  onRemove: () => void;
}) {
  // The form is rendered twice (phone and desktop layouts); ids must stay unique.
  const inputId = useId();
  return (
    <div className="mt-4">
      {applied ? (
        <div className="flex items-center justify-between gap-3 text-[13px]">
          <span>
            <span className="font-semibold">{x.discountRow(applied.code)}</span>
            {applies && off > 0 && <span style={{ color: C.muted }}> · −{fmtKr(off)}</span>}
          </span>
          <button type="button" className="min-h-11 text-[13px] underline" onClick={onRemove}>
            {x.discountRemove}
          </button>
        </div>
      ) : (
        <div className="flex gap-2">
          <label className="sr-only" htmlFor={inputId}>
            {x.discountCode}
          </label>
          <input
            id={inputId}
            value={value}
            onChange={(event) => onChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                onApply();
              }
            }}
            placeholder={x.discountCode}
            autoComplete="off"
            autoCapitalize="characters"
            maxLength={40}
            className="min-h-11 w-0 min-w-0 flex-1 rounded-xl border px-3 text-[16px] uppercase"
            style={{ borderColor: C.line }}
          />
          <button
            type="button"
            disabled={checking || !value.trim()}
            onClick={onApply}
            className="min-h-11 rounded-xl border px-4 text-[13px] font-semibold disabled:opacity-50"
            style={{ borderColor: C.line }}
          >
            {checking ? x.discountChecking : x.discountApply}
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className="mt-2 text-[12px] text-red-800">
          {error}
        </p>
      )}
    </div>
  );
}
